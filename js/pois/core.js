// js/pois/core.js — DT-10 (sesión 33)
//
// Orquestador del POIModule. Responsable de:
//   · Caches en memoria (sesión).
//   · Coordinar los 4 pasos: pueblos → POIs → enriquecimiento → municipio.
//   · Race contra timeout global (BPC-05).
//
// Consume: POIMatch, POIIdb, POIFuentes, Overpass.
// Expone: window.POIModule.

(function () {
  'use strict';

  const __global__ = (typeof window !== 'undefined') ? window : globalThis;

  // --- Constantes ---
  const UMBRAL_REFRESCO_PUEBLOS_KM = 5;
  const MAX_POIS_POR_PUEBLO = POIFuentes.MAX_POIS_POR_PUEBLO;
  // BPC-05: timeout global de actualizar(). Si todos los mirrors Overpass
  // están saturados, el peor caso secuencial pasa de varios minutos
  // (hasta 45 s por consulta, D40, × ~7 queries). Cortamos a 90 s y devolvemos lo parcial
  // que llevemos para no bloquear futuras actualizaciones.
  const TIMEOUT_GLOBAL_ACTUALIZAR_MS = 90000;

  // Orden de prioridad visual (castle > cathedral > ... > peak)
  const PRIORIDAD = [
    'castle', 'cathedral', 'monastery', 'church', 'chapel',
    'fort', 'city_gate', 'monument', 'memorial', 'ruins',
    'archaeological_site', 'attraction', 'viewpoint', 'peak',
  ];

  // --- Caché en memoria (sesión) ---

  let cachePueblosCercanos = null;  // { centroLat, centroLon, pueblos, propia? }
  const cachePOIs = new Map();       // nombre → [{nombre, tipo, lat, lon}]
  const cacheEnriq = new Map();      // key → {foto, texto, fuente}
  const cacheMunicipio = new Map();  // nombre → {nombre, poblacion, altitud, superficie}

  // D40: un pueblo cuya búsqueda de POIs falló por red no se vuelve a buscar
  // hasta pasado este rato. Solo en memoria: no es un dato, es no insistir
  // (el 18/10, Monte del Pilar seis veces en siete minutos, cada 50 m).
  const REINTENTO_POIS_MS = 5 * 60 * 1000;
  const reintentoPOIs = new Map();   // nombre → no antes de (ms)

  let ultimoResultado = null;
  let enActualizacion = false;

  // --- Paso 1: pueblos cercanos ---

  // Regla 4: lo que sale de Wikipedia cuando Overpass no contesta es un plan B:
  // solo en memoria y por un rato, para volver a probar con Overpass. Guardado
  // 14 días, esa zona no le preguntaba a Overpass en dos semanas.
  const PROVISIONAL_MS = 10 * 60 * 1000;

  async function obtenerPueblosCercanos(lat, lon) {
    if (cachePueblosCercanos && cachePueblosCercanos.provisionalHasta && Date.now() > cachePueblosCercanos.provisionalHasta) {
      cachePueblosCercanos = null; // provisional caducado: otra vez Overpass
    }
    // Spec 006: en España, los pueblos salen de la lista propia, sin preguntar
    // a nadie. Un vacío (el mar) es una respuesta, no un fallo.
    // La primera posición puede llegar antes de que la guardada esté en memoria.
    if (__global__.Pueblos) await Pueblos.cargar();
    const propia = !!__global__.Pueblos && Pueblos.cubre(lat, lon);
    if (propia && cachePueblosCercanos && !cachePueblosCercanos.propia) {
      cachePueblosCercanos = null; // la lista acaba de llegar
    }
    if (cachePueblosCercanos) {
      const dist = Overpass.distanciaMetros(
        lat, lon,
        cachePueblosCercanos.centroLat, cachePueblosCercanos.centroLon
      );
      if (dist < UMBRAL_REFRESCO_PUEBLOS_KM * 1000) {
        // BPC-11: recalcular distancias desde la posición actual.
        const pueblosActualizados = cachePueblosCercanos.pueblos.map(p => ({
          ...p,
          distKm: Overpass.distanciaMetros(lat, lon, p.lat, p.lon) / 1000,
        })).sort((a, b) => a.distKm - b.distKm);
        if (typeof debug !== 'undefined') {
          debug.log(`POI pueblos: caché OK (centro a ${(dist / 1000).toFixed(1)}km) · ${pueblosActualizados.length} pueblos`);
        }
        return pueblosActualizados;
      }
    }

    if (propia) {
      const t0 = performance.now();
      const pueblos = Pueblos.cercanos(lat, lon);
      cachePueblosCercanos = { centroLat: lat, centroLon: lon, pueblos, propia: true };
      if (typeof debug !== 'undefined') {
        debug.log(`POI pueblos [lista]: ${pueblos.length} en ${(performance.now() - t0).toFixed(1)} ms · más cercano: ${pueblos[0] ? pueblos[0].nombre + ' (' + pueblos[0].distKm.toFixed(1) + 'km)' : 'ninguno'}`);
      }
      return pueblos;
    }

    // IDB: buscar por coordenadas redondeadas a 2 decimales (~1km).
    // "-v2" (18/10/2026, PENDIENTES n.º 2): las listas guardadas antes podían
    // traer cofradías o asedios de Wikipedia; así no se vuelven a leer (se
    // borran solas a los 14 días, como todo lo de esta caché).
    // "-v3" (19/10/2026, D40): y las de antes, urbanizaciones junto a ciudades.
    const idbKey = `pueblos-v3:${lat.toFixed(2)}:${lon.toFixed(2)}`;
    const idbDatos = await POIIdb.leer(idbKey);
    if (idbDatos) {
      const pueblosIdb = idbDatos.map(p => ({
        ...p,
        distKm: Overpass.distanciaMetros(lat, lon, p.lat, p.lon) / 1000,
      })).sort((a, b) => a.distKm - b.distKm);
      cachePueblosCercanos = { centroLat: lat, centroLon: lon, pueblos: pueblosIdb };
      if (typeof debug !== 'undefined') {
        debug.log(`POI pueblos [IDB]: ${pueblosIdb.length} pueblos · más cercano: ${pueblosIdb[0] ? pueblosIdb[0].nombre : 'ninguno'}`);
      }
      return pueblosIdb;
    }

    let pueblos;
    let provisional = false;
    try {
      const { datos, dt } = await Overpass.query(POIFuentes.construirQueryPueblos(lat, lon), 'POI-pueblos');
      // BPC-18: el filtro de pueblos falsos vive en POIFuentes.parsearPueblos.
      const parseado = POIFuentes.parsearPueblos(datos, lat, lon);
      pueblos = parseado.pueblos;
      if (typeof debug !== 'undefined') {
        const descartados = parseado.descartados;
        debug.log(`POI pueblos: ${pueblos.length} en ${dt}ms (${descartados} descartados por BPC-18) · más cercano: ${pueblos[0] ? pueblos[0].nombre + ' (' + pueblos[0].distKm.toFixed(1) + 'km)' : 'ninguno'}`);
      }
      // BPC-18: si el filtro dejó la lista vacía, caer al fallback Wikipedia
      // (con su propia regex BPC-16) en lugar de quedarnos sin pueblos.
      if (pueblos.length === 0) {
        if (typeof debug !== 'undefined') {
          debug.warn('POI pueblos: 0 tras filtros BPC-18, probando Wikipedia geosearch');
        }
        pueblos = await POIFuentes.obtenerPueblosWikipedia(lat, lon);
        provisional = true;
      }
    } catch (e) {
      if (typeof debug !== 'undefined') {
        debug.warn(`POI pueblos: Overpass falló (${e.message}), probando Wikipedia geosearch`);
      }
      pueblos = await POIFuentes.obtenerPueblosWikipedia(lat, lon);
      provisional = true;
    }

    cachePueblosCercanos = { centroLat: lat, centroLon: lon, pueblos, provisionalHasta: provisional ? Date.now() + PROVISIONAL_MS : 0 };
    if (!provisional) POIIdb.guardar(idbKey, pueblos);
    return pueblos;
  }

  // --- Paso 2: POIs por pueblo ---

  async function obtenerPOIsPueblo(nombre, lat, lon) {
    if (cachePOIs.has(nombre)) {
      const cached = cachePOIs.get(nombre);
      if (typeof debug !== 'undefined') {
        debug.log(`POI [${nombre}]: caché OK · ${cached.length} POIs`);
      }
      return cached;
    }

    // "-v2" (18/10/2026): las listas guardadas antes podían traer pueblos
    // vecinos o cofradías sacados de Wikipedia como si fueran monumentos.
    const idbKey = `pois-v2:${nombre}`;
    const idbDatos = await POIIdb.leer(idbKey);
    if (idbDatos) {
      cachePOIs.set(nombre, idbDatos);
      if (typeof debug !== 'undefined') {
        debug.log(`POI [${nombre}] [IDB]: ${idbDatos.length} POIs`);
      }
      return idbDatos;
    }

    if (Date.now() < (reintentoPOIs.get(nombre) || 0)) {
      if (typeof debug !== 'undefined') {
        debug.log(`POI [${nombre}]: falló hace poco; no se busca hasta dentro de ${Math.ceil((reintentoPOIs.get(nombre) - Date.now()) / 60000)} min`);
      }
      return [];
    }

    let pois = [];
    let falloRed = false;
    let falloOverpass = false;
    try {
      const { datos, dt } = await Overpass.query(POIFuentes.construirQueryPOIs(lat, lon), `POI-${nombre}`);
      pois = POIFuentes.parsearPOIs(datos, lat, lon, PRIORIDAD);
      if (typeof debug !== 'undefined') {
        const top = pois.slice(0, 3).map(p => `${p.tipo}:${p.nombre}`).join(', ');
        debug.log(`POI [${nombre}]: ${pois.length} POIs reales en ${dt}ms${pois.length ? ' · ' + top : ' (ninguno en OSM)'}`);
      }
    } catch (e) {
      falloRed = true;
      falloOverpass = true;
      if (typeof debug !== 'undefined') {
        debug.warn(`POI [${nombre}]: Overpass falló (${e.message})`);
      }
    }

    // PO-12: cascada de fallbacks. Si Overpass viene vacío o falló, probar
    // Wikipedia geosearch. Si también viene vacía, probar Photon.
    if (pois.length === 0) {
      try {
        pois = await POIFuentes.obtenerPOIsWikipedia(nombre, lat, lon);
      } catch (e) {
        falloRed = true;
        if (typeof debug !== 'undefined') {
          debug.warn(`POI [${nombre}]: Wikipedia falló (${e.message})`);
        }
      }
    }
    if (pois.length === 0) {
      try {
        pois = await POIFuentes.obtenerPOIsPhoton(nombre, lat, lon);
      } catch (e) {
        falloRed = true;
        if (typeof debug !== 'undefined') {
          debug.warn(`POI [${nombre}]: Photon falló (${e.message})`);
        }
      }
    }

    // BPC-08 (RA-04): solo persistir si hay POIs o si el [] es legítimo
    // (ninguna fuente falló por red). Un [] causado por fallo de red NO se
    // persiste — antes quedaba 14 días en IDB como "pueblo sin POIs". Y si
    // Overpass falló, lo de Wikipedia o Photon tampoco (plan B): solo esta sesión.
    if (pois.length > 0 || !falloRed) {
      cachePOIs.set(nombre, pois);
      if (!falloOverpass) POIIdb.guardar(idbKey, pois);
    } else {
      reintentoPOIs.set(nombre, Date.now() + REINTENTO_POIS_MS);
    }
    return pois;
  }

  // --- Paso 3: enriquecimiento ---

  // RA-04: clasifica el error de una fuente de enriquecimiento.
  // 'disambiguation', 'sin-texto' y 'HTTP 404' son no-match legítimo
  // cacheable; el resto — timeout, HTTP 5xx/429, TypeError de fetch —
  // es fallo de red y no debe persistirse como resultado definitivo.
  function esFalloRed(e) {
    const msg = (e && e.message) || '';
    if (msg === 'disambiguation' || msg === 'sin-texto' || msg === 'HTTP 404') return false;
    return true;
  }

  async function enriquecerPOI(poi) {
    const key = `${poi.nombre}|${poi.lat != null ? poi.lat.toFixed(4) : ''}|${poi.lon != null ? poi.lon.toFixed(4) : ''}`;
    if (cacheEnriq.has(key)) {
      return { ...poi, ...cacheEnriq.get(key) };
    }

    const idbKey = `enriq:${key}`;
    const idbDatos = await POIIdb.leer(idbKey);
    if (idbDatos) {
      cacheEnriq.set(key, idbDatos);
      return { ...poi, ...idbDatos };
    }

    const base = { foto: null, texto: null, fuente: 'icono' };
    let falloRed = false;

    // Intento 0: si el POI trae pageid (fallback Wikipedia, RA-02), pedir
    // extracto+foto directamente por pageid. Más fiable que por título.
    if (poi.pageid) {
      try {
        const url = `https://es.wikipedia.org/w/api.php?action=query&pageids=${poi.pageid}` +
          `&prop=extracts|pageimages&exintro&explaintext&pithumbsize=100&format=json&origin=*`;
        const datos = await (async () => {
          const controller = new AbortController();
          const id = setTimeout(() => controller.abort(), 8000);
          try {
            const r = await fetch(url, { signal: controller.signal });
            // D40: sin red, el 503 lo pone el service worker, marcado.
            if (!r.ok) throw new Error(r.headers && r.headers.get('X-Panel-Sin-Red') ? 'sin conexión' : `HTTP ${r.status}`);
            return await r.json();
          } finally { clearTimeout(id); }
        })();
        const page = datos.query && datos.query.pages && datos.query.pages[poi.pageid];
        if (page && (page.extract || page.thumbnail)) {
          const enriq = {
            foto: page.thumbnail ? page.thumbnail.source : null,
            texto: page.extract || null,
            fuente: 'wikipedia-pageid',
          };
          cacheEnriq.set(key, enriq);
          POIIdb.guardar(idbKey, enriq);
          if (typeof debug !== 'undefined') {
            debug.log(`POI enriq [${poi.nombre}]: pageid ${poi.pageid} OK${enriq.foto ? ' + foto' : ''}`);
          }
          return { ...poi, ...enriq };
        }
      } catch (e) {
        falloRed = true;
        if (typeof debug !== 'undefined') {
          debug.log(`POI enriq [${poi.nombre}]: pageid fallo (${e.message})`);
        }
      }
    }

    // Intento 1: Wikipedia REST por título
    try {
      const wiki = await POIFuentes.consultarWikipedia(poi.nombre);
      const enriq = { foto: wiki.foto, texto: wiki.texto, fuente: 'wikipedia' };
      cacheEnriq.set(key, enriq);
      POIIdb.guardar(idbKey, enriq);
      if (typeof debug !== 'undefined') {
        debug.log(`POI enriq [${poi.nombre}]: Wikipedia OK${wiki.foto ? ' + foto' : ''}`);
      }
      return { ...poi, ...enriq };
    } catch (e) {
      if (esFalloRed(e)) falloRed = true;
      if (typeof debug !== 'undefined') {
        debug.log(`POI enriq [${poi.nombre}]: Wikipedia fallo (${e.message})`);
      }
    }

    // Intento 2: Wikidata SPARQL por proximidad
    if (poi.lat != null && poi.lon != null) {
      try {
        const wd = await POIFuentes.consultarWikidataProximidad(poi);
        if (wd) {
          const enriq = { foto: wd.foto, texto: null, fuente: 'wikidata' };
          cacheEnriq.set(key, enriq);
          POIIdb.guardar(idbKey, enriq);
          if (typeof debug !== 'undefined') {
            debug.log(`POI enriq [${poi.nombre}]: Wikidata OK (Jaccard ${wd.sim.toFixed(2)})${wd.foto ? ' + foto' : ''}`);
          }
          return { ...poi, ...enriq };
        }
        if (typeof debug !== 'undefined') {
          debug.log(`POI enriq [${poi.nombre}]: Wikidata sin match (Jaccard < ${POIMatch.JACCARD_MIN_POI}) → icono`);
        }
      } catch (e) {
        falloRed = true;
        if (typeof debug !== 'undefined') {
          debug.log(`POI enriq [${poi.nombre}]: Wikidata fallo (${e.message}) → icono`);
        }
      }
    }

    // Fallback final: solo icono. RA-04: si alguna fuente falló por red,
    // NO persistimos el resultado vacío (podría enriquecerse al reintentar);
    // solo el no-match confirmado se cachea.
    if (!falloRed) {
      cacheEnriq.set(key, base);
      POIIdb.guardar(idbKey, base);
    }
    return { ...poi, ...base };
  }

  // --- Paso 4: datos del municipio ---

  async function obtenerDatosMunicipio(nombre, lat, lon) {
    if (cacheMunicipio.has(nombre)) {
      if (typeof debug !== 'undefined') {
        debug.log(`POI municipio [${nombre}]: caché OK`);
      }
      return cacheMunicipio.get(nombre);
    }

    const idbKey = `muni:${nombre}`;
    const idbDatos = await POIIdb.leer(idbKey);
    if (idbDatos !== null) {
      // RA-04: la sentinela __negativo distingue "no-match confirmado"
      // (persistido como { __negativo: true }) de un miss de IDB. Antes el
      // null persistido se releía como miss → SPARQL repetidas cada sesión.
      // Compatible con entradas viejas sin sentinela.
      const valor = idbDatos.__negativo ? null : idbDatos;
      cacheMunicipio.set(nombre, valor);
      if (typeof debug !== 'undefined') {
        debug.log(`POI municipio [${nombre}] [IDB]: OK`);
      }
      return valor;
    }

    let resultado = null;
    let falloRed = false;

    // Capa 1: municipio oficial de España (Q2074737)
    try {
      resultado = await POIFuentes.buscarMunicipioEnWikidata(nombre, lat, lon, 'Q2074737', POIMatch.JACCARD_MIN_MUNICIPIO);
    } catch (e) {
      if (typeof debug !== 'undefined') {
        debug.log(`POI municipio [${nombre}] (Q2074737): fallo (${e.message})`);
      }
      falloRed = true;
    }

    // Capa 2 (pedanías): entidad singular de población (Q3055118)
    if (!resultado) {
      try {
        resultado = await POIFuentes.buscarMunicipioEnWikidata(nombre, lat, lon, 'Q3055118', POIMatch.JACCARD_MIN_PEDANIA);
      } catch (e) {
        if (typeof debug !== 'undefined') {
          debug.log(`POI municipio [${nombre}] (Q3055118): fallo (${e.message})`);
        }
        falloRed = true;
      }
    }

    // Capa 3: descripción y foto vía Wikipedia REST (no crítico)
    try {
      const wiki = await POIFuentes.consultarWikipedia(nombre);
      if (wiki) {
        if (!resultado) resultado = { nombre, poblacion: null, altitud: null, superficie: null, comarca: null };
        resultado.descripcion = wiki.texto ? wiki.texto.split('. ')[0] + '.' : null;
        resultado.foto = wiki.foto || null;
      }
    } catch (e) {
      if (typeof debug !== 'undefined') {
        debug.log(`POI municipio [${nombre}] Wikipedia: fallo (${e.message})`);
      }
    }

    // BPC-08: solo cachear si hay resultado O ninguna capa falló por red.
    // RA-04: el no-match (null) se persiste como sentinela { __negativo: true }
    // para que en la relectura no se confunda con un miss de IDB.
    if (resultado !== null || !falloRed) {
      cacheMunicipio.set(nombre, resultado);
      POIIdb.guardar(idbKey, resultado === null ? { __negativo: true } : resultado);
    }
    return resultado;
  }

  // --- API pública ---

  // `alTenerPueblos` (spec 006): se llama en cuanto se saben los pueblos, con
  // { pueblosCercanos, soloPueblos: true }. Los sitios de cada uno, si los
  // servidores van mal, pueden tardar hasta 90 s más.
  async function actualizar(lat, lon, municipioActual, alTenerPueblos) {
    // Evitar llamadas paralelas: si hay una en curso devolvemos el último
    // resultado conocido pero recalculamos distancias desde la posición
    // actual (BPC-11) para que la UI no quede congelada.
    if (enActualizacion) {
      if (ultimoResultado && ultimoResultado.pueblosCercanos) {
        const pueblosFrescos = ultimoResultado.pueblosCercanos.map(p => ({
          ...p,
          distKm: Overpass.distanciaMetros(lat, lon, p.lat, p.lon) / 1000,
        })).sort((a, b) => a.distKm - b.distKm);
        return { ...ultimoResultado, pueblosCercanos: pueblosFrescos };
      }
      return ultimoResultado;
    }
    enActualizacion = true;

    // BPC-05: estado parcial que se va rellenando. Si el timeout gana la
    // carrera, devolvemos esto.
    const parcial = { pueblosCercanos: [], datosMunicipio: null };

    const flujo = (async () => {
      // Paso 1: pueblos cercanos
      const pueblos = await obtenerPueblosCercanos(lat, lon);
      parcial.pueblosCercanos = pueblos.map(p => ({ ...p, pois: [] }));
      // Los ticks que lleguen mientras tanto, también con los pueblos nuevos.
      ultimoResultado = { ...ultimoResultado, pueblosCercanos: parcial.pueblosCercanos, soloPueblos: true };
      if (alTenerPueblos) alTenerPueblos(ultimoResultado);

      // Pasos 2 y 3: POIs + enriquecimiento por pueblo (secuencial).
      const pueblosConPOIs = [];
      for (const pueblo of pueblos) {
        try {
          const pois = await obtenerPOIsPueblo(pueblo.nombre, pueblo.lat, pueblo.lon);
          const poisEnriquecidos = [];
          for (const poi of pois.slice(0, MAX_POIS_POR_PUEBLO)) {
            try {
              poisEnriquecidos.push(await enriquecerPOI(poi));
            } catch (e) {
              poisEnriquecidos.push({
                ...poi,
                foto: null, texto: null,
                fuente: 'icono',
              });
            }
          }
          pueblosConPOIs.push({ ...pueblo, pois: poisEnriquecidos });
        } catch (e) {
          if (typeof debug !== 'undefined') {
            debug.log(`POI [${pueblo.nombre}]: fallo al obtener POIs (${e.message})`);
          }
          pueblosConPOIs.push({ ...pueblo, pois: [] });
        }
        parcial.pueblosCercanos = pueblosConPOIs;
      }

      // Paso 4: datos del municipio actual
      let datosMunicipio = null;
      if (municipioActual) {
        try {
          datosMunicipio = await obtenerDatosMunicipio(municipioActual, lat, lon);
          // PENDIENTES n.º 4: de quién son, para que la cabecera no enseñe los
          // del pueblo anterior mientras llegan los del nuevo.
          if (datosMunicipio) datosMunicipio = { ...datosMunicipio, municipio: municipioActual };
          parcial.datosMunicipio = datosMunicipio;
        } catch (e) {
          if (typeof debug !== 'undefined') {
            debug.log(`POI municipio [${municipioActual}]: fallo (${e.message})`);
          }
        }
      }

      const resultado = { pueblosCercanos: pueblosConPOIs, datosMunicipio };

      if (typeof debug !== 'undefined') {
        const totalPOIs = pueblosConPOIs.reduce((n, p) => n + p.pois.length, 0);
        debug.log(`POI: resultado listo · ${pueblosConPOIs.length} pueblos · ${totalPOIs} POIs`);
      }
      return resultado;
    })();

    // RA-05: liberar el candado cuando el flujo REALMENTE termina. Antes,
    // al ganar el timeout, el finally del race liberaba el candado con el
    // flujo aún vivo y el siguiente tick lanzaba un segundo flujo en paralelo.
    flujo.finally(() => { enActualizacion = false; }).catch(() => {});

    const TIMEOUT_SENTINEL = { _timeout: true };
    let reloj;
    const timeout = new Promise(resolve => {
      reloj = setTimeout(() => resolve(TIMEOUT_SENTINEL), TIMEOUT_GLOBAL_ACTUALIZAR_MS);
    });

    const ganador = await Promise.race([flujo, timeout]).finally(() => clearTimeout(reloj));
    if (ganador === TIMEOUT_SENTINEL) {
      if (typeof debug !== 'undefined') {
        debug.warn(`POI: timeout global ${TIMEOUT_GLOBAL_ACTUALIZAR_MS}ms, devolviendo parcial (${parcial.pueblosCercanos.length} pueblos)`);
      }
      ultimoResultado = { ...parcial };
      return ultimoResultado;
    }
    ultimoResultado = ganador;
    return ganador;
  }

  function reset() {
    cachePueblosCercanos = null;
    cachePOIs.clear();
    cacheEnriq.clear();
    cacheMunicipio.clear();
    reintentoPOIs.clear();
    ultimoResultado = null;
    enActualizacion = false;
    if (typeof debug !== 'undefined') {
      debug.log('POIModule: reset');
    }
  }

  __global__.POIModule = {
    actualizar,
    obtenerResultado: () => ultimoResultado,
    reset,
    // Expuestos para tests / debugging
    _PRIORIDAD: PRIORIDAD,
    _obtenerPOIsPueblo: obtenerPOIsPueblo,
  };
})();
