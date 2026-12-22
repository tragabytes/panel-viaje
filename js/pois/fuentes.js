// js/pois/fuentes.js — DT-10 (sesión 33)
//
// Consultas a fuentes externas para el POIModule. Expone POIFuentes con:
//   construirQueryPueblos(lat, lon) → string QL Overpass
//   construirQueryPOIs(lat, lon) → string QL Overpass
//   parsearPOIs(datos, centroLat, centroLon) → array de POIs
//   obtenerPueblosWikipedia(lat, lon) → Promise<array>
//   obtenerPOIsWikipedia(nombre, lat, lon) → Promise<array>
//   obtenerPOIsPhoton(nombre, lat, lon) → Promise<array>
//   consultarWikipedia(nombre) → Promise<{texto, foto}>
//   consultarWikidataProximidad(poi) → Promise<{foto, texto, sim}|null>
//   buscarMunicipioEnWikidata(nombre, lat, lon, filtroQ, umbral) → Promise<obj|null>
//
// Constantes de radios/timeouts y endpoints viven aquí para que el core
// no tenga que conocerlas. Todas las funciones asumen que Overpass, Geo
// y POIMatch están cargados globalmente.

(function () {
  'use strict';

  const __global__ = (typeof window !== 'undefined') ? window : globalThis;

  // --- Constantes de esta capa ---
  const RADIO_PUEBLOS_M = 15000;
  const RADIO_POIS_M = 1500;
  const RADIO_WIKIDATA_KM = 0.1;       // 100 m para enriquecimiento de POI
  const RADIO_MUNICIPIO_KM = 10;
  const MAX_PUEBLOS = 5;
  const MAX_POIS_POR_PUEBLO = 2;
  const TIMEOUT_WIKIPEDIA_MS = 8000;
  const TIMEOUT_WIKIDATA_MS = 12000;
  const TIMEOUT_PHOTON_MS = 8000;
  const PHOTON_RADIO_M = 3000;

  const WIKIDATA_ENDPOINT = 'https://query.wikidata.org/sparql';
  const WIKIPEDIA_ENDPOINT = 'https://es.wikipedia.org/api/rest_v1/page/summary';
  const PHOTON_ENDPOINT = 'https://photon.komoot.io/api';

  // --- Helpers ---

  // Wikidata P18 devuelve URLs tipo http://commons.wikimedia.org/wiki/Special:FilePath/<archivo>.
  // Apuntan al archivo ORIGINAL (a veces 5-15 MB) y vienen en HTTP, lo que añade
  // una redirección HTTP→HTTPS antes de servir. En 4G compartido del coche, esa
  // combinación deja la <img> sin cargar mientras el usuario conduce. Forzamos
  // HTTPS y añadimos ?width= para que Commons sirva un thumbnail directo.
  function normalizarFotoCommons(url, ancho) {
    if (!url) return null;
    let u = url.replace(/^http:\/\//i, 'https://');
    if (/\/wiki\/Special:FilePath\//i.test(u) && !/[?&]width=/i.test(u)) {
      u += (u.includes('?') ? '&' : '?') + 'width=' + ancho;
    }
    return u;
  }

  async function fetchConTimeout(url, opciones, timeoutMs) {
    const controller = new AbortController();
    const id = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch(url, { ...opciones, signal: controller.signal });
      // D40: sin red, el 503 lo pone el service worker, marcado.
      if (!resp.ok) throw new Error(resp.headers && resp.headers.get('X-Panel-Sin-Red') ? 'sin conexión' : `HTTP ${resp.status}`);
      return await resp.json();
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('timeout');
      throw err;
    } finally {
      clearTimeout(id);
    }
  }

  // --- Paso 1: pueblos cercanos ---

  function construirQueryPueblos(lat, lon) {
    return (
      `[out:json][timeout:20];` +
      `node(around:${RADIO_PUEBLOS_M},${lat},${lon})` +
      `[place~"^(village|town|city|hamlet)$"]["name"];` +
      `out body;`
    );
  }

  // D40: junto a una ciudad, los caseríos (hamlet) de menos de 50 habitantes,
  // o sin dato, son urbanizaciones y fincas: en Las Rozas salían La Puentecilla
  // y Los Majuelos (8 hab.), Monte del Pilar (26) y El Mayorazgo (7) en lugar de
  // los pueblos de alrededor (18/10). En el campo las aldeas pequeñas siguen
  // saliendo. Ciudad: place=city, o place=town de 10.000 habitantes o más.
  const CIUDAD_MIN_HAB = 10000;
  const CERCA_DE_CIUDAD_M = 6000;
  const CASERIO_MIN_HAB = 50;

  function poblacion(tags) {
    const n = parseInt(tags.population, 10);
    return Number.isFinite(n) ? n : null;
  }

  function esCiudad(el) {
    if (el.tags.place === 'city') return true;
    return el.tags.place === 'town' && (poblacion(el.tags) || 0) >= CIUDAD_MIN_HAB;
  }

  function esCaserioJuntoACiudad(el, ciudades) {
    if (el.tags.place !== 'hamlet') return false;
    const hab = poblacion(el.tags);
    if (hab != null && hab >= CASERIO_MIN_HAB) return false;
    return ciudades.some(c => Overpass.distanciaMetros(el.lat, el.lon, c.lat, c.lon) < CERCA_DE_CIUDAD_M);
  }

  // BPC-18: de la respuesta de Overpass, los pueblos de verdad, del más cercano
  // al más lejano. Descarta los "hamlet" falsos (urbanizaciones, fincas,
  // microparajes...) por orden de confianza:
  //  -) 0 habitantes: no vive nadie (D44). Fuera.
  //  0) hamlet pequeño junto a una ciudad (D40, arriba). Fuera.
  //  1) place=village/town/city → pueblo real por definición OSM. Pasa.
  //  2) hamlet con población/wikidata/wikipedia → señal extra de núcleo. Pasa.
  //  3) hamlet sin señal: última red por regex EXCLUIR_PUEBLOS_OSM.
  // La usan el panel (core.js) y el cuaderno, para que ambos cuenten lo mismo.
  function parsearPueblos(datos, lat, lon) {
    const crudo = ((datos && datos.elements) || [])
      .filter(el => el.tags && el.tags.name && typeof el.lat === 'number');
    const ciudades = crudo.filter(esCiudad);
    const filtrados = crudo.filter(el => {
      if (poblacion(el.tags) === 0) return false;
      if (esCaserioJuntoACiudad(el, ciudades)) return false;
      const place = el.tags.place;
      if (place && place !== 'hamlet') return true;
      if (el.tags.population || el.tags.wikidata || el.tags.wikipedia) return true;
      return !POIMatch.EXCLUIR_PUEBLOS_OSM.test(el.tags.name);
    });
    const pueblos = filtrados
      .map(el => ({
        nombre: el.tags.name,
        lat: el.lat,
        lon: el.lon,
        distKm: Overpass.distanciaMetros(lat, lon, el.lat, el.lon) / 1000,
      }))
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, MAX_PUEBLOS);
    return { pueblos, descartados: crudo.length - filtrados.length };
  }

  // RA-01: Wikipedia geosearch para pueblos como fallback de Overpass.
  // PENDIENTES n.º 2: Wikipedia devuelve todo lo que tiene coordenadas en el
  // radio, y los filtros de títulos (BPC-16) dejaban pasar cofradías, asedios
  // o "País Leonés". Ahora la misma petición trae la descripción corta de cada
  // artículo, que dice qué es; sin descripción, los filtros de títulos.
  function esPuebloWikipedia(titulo, descripcion) {
    if (descripcion && descripcion.trim()) return POIMatch.DESCRIPCION_PUEBLO.test(descripcion.trim());
    return !POIMatch.EXCLUIR_GEOSEARCH.test(titulo) &&
           !POIMatch.EXCLUIR_PUEBLOS_GEOSEARCH.test(titulo) &&
           !POIMatch.NO_PUEBLO_TITULO.test(titulo);
  }

  // De la respuesta (generator=geosearch, prop=description|coordinates), los
  // pueblos del más cercano al más lejano.
  function parsearPueblosWikipedia(datos, lat, lon) {
    const paginas = ((datos && datos.query && datos.query.pages) || [])
      .filter(p => p && p.title && p.coordinates && p.coordinates[0] &&
                   typeof p.coordinates[0].lat === 'number' && typeof p.coordinates[0].lon === 'number');
    const buenas = paginas.filter(p => esPuebloWikipedia(p.title, p.description));
    const pueblos = buenas
      .map(p => ({
        nombre: p.title,
        lat: p.coordinates[0].lat,
        lon: p.coordinates[0].lon,
        distKm: Overpass.distanciaMetros(lat, lon, p.coordinates[0].lat, p.coordinates[0].lon) / 1000,
      }))
      .sort((a, b) => a.distKm - b.distKm)
      .slice(0, MAX_PUEBLOS);
    return { pueblos, descartados: paginas.length - buenas.length, total: paginas.length };
  }

  async function obtenerPueblosWikipedia(lat, lon) {
    // colimit=max: sin él, solo las 10 primeras páginas traen coordenadas.
    const url = `https://es.wikipedia.org/w/api.php?action=query&generator=geosearch` +
      `&ggscoord=${lat}|${lon}&ggsradius=10000&ggslimit=50&prop=description|coordinates&colimit=max` +
      `&format=json&formatversion=2&origin=*`;
    const datos = await fetchConTimeout(url, {}, TIMEOUT_WIKIPEDIA_MS);
    const { pueblos, descartados, total } = parsearPueblosWikipedia(datos, lat, lon);
    if (typeof debug !== 'undefined') {
      debug.log(`POI pueblos [Wikipedia]: ${pueblos.length} de ${total} artículos (${descartados} no son pueblos) · más cercano: ${pueblos[0] ? pueblos[0].nombre + ' (' + pueblos[0].distKm.toFixed(1) + 'km)' : 'ninguno'}`);
    }
    return pueblos;
  }

  // --- Paso 2: POIs por pueblo ---

  function construirQueryPOIs(lat, lon) {
    const tags = 'castle|cathedral|monastery|church|chapel|fort|city_gate|monument|memorial|ruins|archaeological_site';
    return (
      `[out:json][timeout:20];` +
      `(` +
      `node(around:${RADIO_POIS_M},${lat},${lon})[historic~"^(${tags})$"]["name"];` +
      `way(around:${RADIO_POIS_M},${lat},${lon})[historic~"^(${tags})$"]["name"];` +
      `node(around:${RADIO_POIS_M},${lat},${lon})[tourism~"^(viewpoint|attraction)$"]["name"];` +
      `way(around:${RADIO_POIS_M},${lat},${lon})[tourism~"^(viewpoint|attraction)$"]["name"];` +
      `node(around:${RADIO_POIS_M},${lat},${lon})[natural=peak]["name"];` +
      `);` +
      `out center;`
    );
  }

  // PO-09: orden por (prioridad, distM) para que los POIs empaten por
  // cercanía al centro en municipios grandes como Medinaceli.
  function parsearPOIs(datos, centroLat, centroLon, PRIORIDAD) {
    return (datos.elements || [])
      .filter(el => el.tags && el.tags.name)
      .map(el => {
        const tipo = el.tags.historic || el.tags.tourism || el.tags.natural || 'attraction';
        const lat = el.lat != null ? el.lat : (el.center ? el.center.lat : null);
        const lon = el.lon != null ? el.lon : (el.center ? el.center.lon : null);
        const distM = (lat != null && lon != null && centroLat != null && centroLon != null)
          ? Overpass.distanciaMetros(centroLat, centroLon, lat, lon)
          : null;
        return { nombre: el.tags.name, tipo, lat, lon, distM };
      })
      .filter(p => p.lat != null && p.lon != null)
      .sort((a, b) => {
        const ia = PRIORIDAD.indexOf(a.tipo);
        const ib = PRIORIDAD.indexOf(b.tipo);
        const pa = ia === -1 ? 99 : ia;
        const pb = ib === -1 ? 99 : ib;
        if (pa !== pb) return pa - pb;
        return (a.distM ?? Infinity) - (b.distM ?? Infinity);
      });
  }

  // PO-12: Photon como fallback final cuando Overpass y Wikipedia vienen vacíos.
  async function obtenerPOIsPhoton(nombre, lat, lon) {
    // Photon acepta osm_tag pero se comporta errático con >5 valores
    // específicos (devuelve basura global). Usamos 5 tags clave que cubren
    // los tipos más frecuentes de patrimonio español.
    const tags = ['historic:castle','historic:church','historic:monastery',
                  'historic:chapel','historic:fort'];
    const filtros = tags.map(t => `osm_tag=${t}`).join('&');
    const url = `${PHOTON_ENDPOINT}?q=${encodeURIComponent(nombre)}&lat=${lat}&lon=${lon}&limit=10&${filtros}`;
    const datos = await fetchConTimeout(url, {}, TIMEOUT_PHOTON_MS);
    const feats = (datos.features || [])
      .filter(f => f.geometry && f.geometry.coordinates && f.properties && f.properties.name)
      .filter(f => f.properties.name.toLowerCase() !== nombre.toLowerCase())
      .map(f => {
        const [plon, plat] = f.geometry.coordinates;
        return {
          nombre: f.properties.name,
          tipo: f.properties.osm_value,
          lat: plat,
          lon: plon,
          distM: Overpass.distanciaMetros(lat, lon, plat, plon),
        };
      })
      .filter(p => p.distM <= PHOTON_RADIO_M)
      .sort((a, b) => a.distM - b.distM)
      .slice(0, MAX_POIS_POR_PUEBLO);
    if (typeof debug !== 'undefined') {
      const top = feats.map(p => `${p.tipo}:${p.nombre}`).join(', ');
      debug.log(`POI [${nombre}] [Photon]: ${feats.length} POIs${feats.length ? ' · ' + top : ''}`);
    }
    return feats;
  }

  // RA-02: Wikipedia geosearch fallback para POIs de un pueblo. Con la
  // descripción corta (como los pueblos): se colaban pueblos vecinos como si
  // fueran monumentos ("Pedredo" como POI de Murias de Pedredo, 18/10).
  function esPoiWikipedia(titulo, descripcion, nombrePueblo) {
    if (titulo.toLowerCase() === String(nombrePueblo || '').toLowerCase()) return false;
    if (POIMatch.EXCLUIR_GEOSEARCH.test(titulo)) return false;
    const d = descripcion && descripcion.trim();
    if (!d) return POIMatch.SI_POI_TITULO.test(titulo);
    return !POIMatch.DESCRIPCION_PUEBLO.test(d) && !POIMatch.NO_POI_DESCRIPCION.test(d);
  }

  // Del más cercano al pueblo al más lejano (el `index` de la respuesta sigue
  // el orden de los artículos, no la distancia).
  function parsearPOIsWikipedia(datos, nombre, lat, lon) {
    return ((datos && datos.query && datos.query.pages) || [])
      .filter(p => p && p.title && p.coordinates && p.coordinates[0])
      .filter(p => esPoiWikipedia(p.title, p.description, nombre))
      .map(p => ({ nombre: p.title, tipo: 'attraction', lat: p.coordinates[0].lat, lon: p.coordinates[0].lon, pageid: p.pageid,
        distM: Overpass.distanciaMetros(lat, lon, p.coordinates[0].lat, p.coordinates[0].lon) }))
      .sort((a, b) => a.distM - b.distM)
      .slice(0, MAX_POIS_POR_PUEBLO);
  }

  async function obtenerPOIsWikipedia(nombre, lat, lon) {
    const url = `https://es.wikipedia.org/w/api.php?action=query&generator=geosearch` +
      `&ggscoord=${lat}|${lon}&ggsradius=2000&ggslimit=10&prop=description|coordinates&colimit=max` +
      `&format=json&formatversion=2&origin=*`;
    const datos = await fetchConTimeout(url, {}, TIMEOUT_WIKIPEDIA_MS);
    const resultados = (datos.query && datos.query.pages) || [];
    const pois = parsearPOIsWikipedia(datos, nombre, lat, lon);
    if (typeof debug !== 'undefined') {
      const top = pois.map(p => p.nombre).join(', ');
      debug.log(`POI [${nombre}] [Wikipedia]: ${pois.length} de ${resultados.length} resultados${pois.length ? ' · ' + top : ''}`);
    }
    return pois;
  }

  // --- Paso 3: enriquecimiento ---

  async function consultarWikipedia(nombre) {
    const url = `${WIKIPEDIA_ENDPOINT}/${encodeURIComponent(nombre)}?width=100`;
    const datos = await fetchConTimeout(url, {}, TIMEOUT_WIKIPEDIA_MS);
    if (datos.type === 'disambiguation') throw new Error('disambiguation');
    if (datos.type === 'no-extract' || !datos.extract) throw new Error('sin-texto');
    return {
      texto: datos.extract || null,
      foto:  datos.thumbnail ? datos.thumbnail.source : null,
    };
  }

  async function consultarWikidataProximidad(poi) {
    const sparql = `SELECT ?item ?itemLabel ?image WHERE {
  SERVICE wikibase:around {
    ?item wdt:P625 ?coords.
    bd:serviceParam wikibase:center "Point(${poi.lon} ${poi.lat})"^^geo:wktLiteral.
    bd:serviceParam wikibase:radius "${RADIO_WIKIDATA_KM}".
  }
  ?item wdt:P18 ?image.
  FILTER NOT EXISTS { ?item wdt:P31 wd:Q2074737. }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }
} LIMIT 10`;

    const url = `${WIKIDATA_ENDPOINT}?query=${encodeURIComponent(sparql)}&format=json`;
    const datos = await fetchConTimeout(url, {}, TIMEOUT_WIKIDATA_MS);
    const bindings = (datos.results && datos.results.bindings) || [];
    let mejorSim = -1, mejorB = null;
    for (const b of bindings) {
      const label = b.itemLabel ? b.itemLabel.value : '';
      const sim = POIMatch.matchLabels(poi.nombre, label, POIMatch.JACCARD_MIN_POI);
      if (sim > mejorSim) { mejorSim = sim; mejorB = b; }
    }
    if (!mejorB || mejorSim < POIMatch.JACCARD_MIN_POI) return null;
    return {
      foto: normalizarFotoCommons(mejorB.image ? mejorB.image.value : null, 400),
      texto: null,  // Wikidata no da resumen; solo foto
      sim: mejorSim,
    };
  }

  // --- Paso 4: datos del municipio ---

  async function buscarMunicipioEnWikidata(nombre, lat, lon, filtroQ, umbral) {
    const sparql = (
      `SELECT ?item ?itemLabel ?poblacion ?altitud ?superficie ?comarcaLabel WHERE {` +
      `  SERVICE wikibase:around {` +
      `    ?item wdt:P625 ?coords.` +
      `    bd:serviceParam wikibase:center "Point(${lon} ${lat})"^^geo:wktLiteral.` +
      `    bd:serviceParam wikibase:radius "${RADIO_MUNICIPIO_KM}".` +
      `  }` +
      `  ?item wdt:P31 wd:${filtroQ}.` +
      `  OPTIONAL { ?item wdt:P1082 ?poblacion. }` +
      `  OPTIONAL { ?item wdt:P2044 ?altitud. }` +
      `  OPTIONAL { ?item wdt:P2046 ?superficie. }` +
      `  OPTIONAL { ?item wdt:P131 ?comarca. ?comarca wdt:P31 wd:Q56061. }` +
      `  SERVICE wikibase:label { bd:serviceParam wikibase:language "es,en". }` +
      `} LIMIT 5`
    );
    const url = `${WIKIDATA_ENDPOINT}?query=${encodeURIComponent(sparql)}&format=json`;
    const t0 = Date.now();
    const datos = await fetchConTimeout(url, {}, TIMEOUT_WIKIDATA_MS);
    const dt = Date.now() - t0;
    const bindings = (datos.results && datos.results.bindings) || [];

    let mejorSim = -1, mejorB = null;
    for (const b of bindings) {
      const label = b.itemLabel ? b.itemLabel.value : '';
      const sim = POIMatch.matchLabels(nombre, label, umbral);
      if (sim > mejorSim) { mejorSim = sim; mejorB = b; }
    }

    if (!mejorB || mejorSim < umbral) {
      if (typeof debug !== 'undefined') {
        debug.log(`POI municipio [${nombre}] (${filtroQ}): sin match (${bindings.length} cands, Jaccard ${mejorSim >= 0 ? mejorSim.toFixed(2) : 'n/a'})`);
      }
      return null;
    }

    const resultado = {
      nombre:     mejorB.itemLabel    ? mejorB.itemLabel.value                     : nombre,
      poblacion:  mejorB.poblacion    ? Math.round(Number(mejorB.poblacion.value)) : null,
      altitud:    mejorB.altitud      ? Math.round(Number(mejorB.altitud.value))   : null,
      superficie: mejorB.superficie   ? Math.round(Number(mejorB.superficie.value)): null,
      comarca:    mejorB.comarcaLabel ? mejorB.comarcaLabel.value                  : null,
    };
    if (typeof debug !== 'undefined') {
      debug.log(
        `POI municipio [${nombre}] (${filtroQ}): OK en ${dt}ms Jaccard ${mejorSim.toFixed(2)} · ` +
        `${resultado.poblacion != null ? resultado.poblacion + ' hab' : ''}` +
        `${resultado.altitud   != null ? ' · ' + resultado.altitud + 'm' : ''}`
      );
    }
    return resultado;
  }

  __global__.POIFuentes = {
    // Overpass QL
    construirQueryPueblos,
    parsearPueblos,
    construirQueryPOIs,
    parsearPOIs,
    // fallbacks externos
    obtenerPueblosWikipedia,
    esPuebloWikipedia,
    parsearPueblosWikipedia,
    esPoiWikipedia,
    parsearPOIsWikipedia,
    obtenerPOIsWikipedia,
    obtenerPOIsPhoton,
    // enriquecimiento
    consultarWikipedia,
    consultarWikidataProximidad,
    // municipio
    buscarMunicipioEnWikidata,
    // utilidades de URL
    normalizarFotoCommons,
    // constantes útiles para el core
    RADIO_PUEBLOS_M,
    RADIO_POIS_M,
    MAX_PUEBLOS,
    MAX_POIS_POR_PUEBLO,
  };
})();
