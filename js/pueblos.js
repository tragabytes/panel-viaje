// pueblos.js — La lista propia de los pueblos de España (specs/006-datos-propios).
//
// Los pueblos cercanos salían de Overpass, que falla a menudo (49 de 54 consultas
// el 18/10/2026). No se mueven, así que el panel lleva la lista entera y los busca
// en el móvil, también sin cobertura. La prepara infra/generar-pueblos.py desde
// OpenStreetMap; ahí está explicado el formato.
//
// Datos (CLAUDE.md, regla 2): se baja UNA vez (0,6 MB), unos segundos después de
// arrancar, y se guarda en su propia base de datos sin caducidad. Solo se vuelve
// a bajar si cambia VERSION, no con cada versión de la app: por eso no pasa por la
// caché del service worker. Red (regla 4): solo se guarda si está completa; si la
// bajada falla, se reintenta al volver a abrir el panel y, mientras, vale la que
// hubiera o el panel pregunta a Overpass como antes.
//
// Aquí solo se busca. Qué cuenta como pueblo lo decide POIFuentes.parsearPueblos,
// igual para lo que sale de la lista y para lo que contesta Overpass.
//
// API pública (Pueblos):
//   Pueblos.iniciar()          → al arrancar el panel: carga la guardada o la baja
//   Pueblos.cargar()           → Promise<bool>: solo la guardada, sin bajar nada
//   Pueblos.cubre(lat, lon)    → bool: hay lista y el sitio está en España
//   Pueblos.cercanos(lat, lon) → [{ nombre, lat, lon, distKm }] | null (si no cubre)
//   Pueblos.VERSION
//   Para los tests: preparar, interpretar, enRadio, dentro

(function () {
  'use strict';

  const __global__ = (typeof window !== 'undefined') ? window : globalThis;
  const _Geo = (typeof Geo !== 'undefined') ? Geo : require('./geo.js');

  // Tiene que ser la de datos/pueblos-es.json (lo vigila un test): si no, se
  // bajaría entera cada vez que se abre el panel.
  const VERSION = '2026-12-22';
  const URL_LISTA = 'datos/pueblos-es.json';
  // Primero lo que se mira conduciendo (pueblo, vía, tiempo); después, la lista.
  const ESPERA_BAJADA_MS = 10000;

  const DB_NAME = 'panel-viaje-pueblos';
  const STORE = 'lista';
  const CLAVE = 'es';

  const TIPOS = { h: 'hamlet', v: 'village', t: 'town', c: 'city' };
  const M_POR_GRADO = 111320;

  let lista = null;

  const apuntar = (nivel, texto) => { if (typeof debug !== 'undefined') debug[nivel](texto); };
  const reloj = () => ((typeof performance !== 'undefined') ? performance.now() : Date.now());

  // --- Puras ---

  // Del texto bajado a la lista en memoria. Lanza un error si está cortada o no
  // cuadra: una lista a medias dejaría media España sin pueblos sin avisar.
  function interpretar(texto) {
    const d = JSON.parse(texto);
    const nombres = (d.nombres || '').split('\n');
    const n = d.n;
    const columnas = [nombres, d.lat || [], d.lon || [], d.tipo || '', d.pob || []];
    if (!d.version || !(n > 0) || !(d.contorno || []).length || columnas.some((c) => c.length !== n)) {
      throw new Error('la lista está incompleta');
    }
    // La latitud viene como diferencia con la del anterior (de sur a norte).
    const lat = new Int32Array(n);
    let suma = 0;
    for (let i = 0; i < n; i++) { suma += d.lat[i]; lat[i] = suma; }
    return { version: d.version, n, contorno: d.contorno, nombres, lat, lon: Int32Array.from(d.lon), tipo: d.tipo, pob: Int32Array.from(d.pob) };
  }

  // Primer índice con latitud >= valor (la lista va ordenada de sur a norte).
  function primero(lat, valor) {
    let a = 0;
    let b = lat.length;
    while (a < b) {
      const m = (a + b) >> 1;
      if (lat[m] < valor) a = m + 1; else b = m;
    }
    return a;
  }

  // Los pueblos en `radioM` metros, con la misma forma que los de Overpass.
  function enRadio(l, lat, lon, radioM) {
    const dLat = (radioM / M_POR_GRADO) * 10000 + 1;
    const dLon = dLat / Math.cos(lat * Math.PI / 180) * 1.02; // el paralelo se estrecha hacia el norte
    const latE = lat * 10000;
    const lonE = lon * 10000;
    const r = [];
    for (let i = primero(l.lat, latE - dLat); i < l.n && l.lat[i] <= latE + dLat; i++) {
      if (Math.abs(l.lon[i] - lonE) > dLon) continue;
      const pLat = l.lat[i] / 10000;
      const pLon = l.lon[i] / 10000;
      if (_Geo.distanciaMetros(lat, lon, pLat, pLon) > radioM) continue;
      const tags = { name: l.nombres[i], place: TIPOS[l.tipo[i]] };
      if (l.pob[i] >= 0) tags.population = String(l.pob[i]);
      else if (l.pob[i] === -2) tags.wikidata = 'sí';
      r.push({ lat: pLat, lon: pLon, tags });
    }
    return r;
  }

  // ¿Está dentro del contorno de España? (cruces de una línea hacia el este).
  function dentro(contorno, lat, lon) {
    const x = lon * 1000;
    const y = lat * 1000;
    let si = false;
    for (const a of contorno) {
      for (let i = 0, j = a.length - 2; i < a.length; j = i, i += 2) {
        if ((a[i + 1] > y) !== (a[j + 1] > y) &&
            x < (a[j] - a[i]) * (y - a[i + 1]) / (a[j + 1] - a[i + 1]) + a[i]) si = !si;
      }
    }
    return si;
  }

  // --- Buscar ---

  function cubre(lat, lon) {
    return !!lista && dentro(lista.contorno, lat, lon);
  }

  function cercanos(lat, lon) {
    if (!cubre(lat, lon)) return null;
    const elements = enRadio(lista, lat, lon, POIFuentes.RADIO_PUEBLOS_M);
    return POIFuentes.parsearPueblos({ elements }, lat, lon).pueblos;
  }

  // --- Guardar y bajar ---

  function abrir() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function leer() {
    const db = await abrir();
    try {
      return await new Promise((resolve, reject) => {
        const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(CLAVE);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
    } finally { db.close(); }
  }

  async function guardar(texto) {
    const db = await abrir();
    try {
      await new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(texto, CLAVE);
        tx.oncomplete = () => resolve();
        tx.onabort = tx.onerror = () => reject(tx.error);
      });
    } finally { db.close(); }
  }

  async function bajar() {
    await new Promise((r) => setTimeout(r, ESPERA_BAJADA_MS));
    const t0 = reloj();
    // no-store: ni una copia vieja de la caché del navegador, ni guardarla dos veces.
    const resp = await fetch(URL_LISTA, { cache: 'no-store' });
    if (!resp.ok) throw new Error('la bajada dio error ' + resp.status);
    const texto = await resp.text();
    apuntar('log', `Pueblos: lista bajada en ${Math.round(reloj() - t0)} ms`);
    return texto;
  }

  function usar(texto) {
    const t0 = reloj();
    lista = interpretar(texto);
    apuntar('log', `Pueblos: lista del ${lista.version} cargada en ${Math.round(reloj() - t0)} ms (${lista.n})`);
  }

  // La guardada, a memoria. Una sola lectura aunque la pidan a la vez el arranque
  // y la primera posición. Lanza un error si el móvil no deja guardar.
  let leyendo = null;
  function leerGuardada(dep) {
    if (lista) return Promise.resolve();
    if (!leyendo) {
      leyendo = dep.leer().then((texto) => {
        if (!texto) return;
        try { usar(texto); } catch (e) { apuntar('warn', `Pueblos: la guardada no vale (${e.message})`); }
      }).finally(() => { leyendo = null; });
    }
    return leyendo;
  }

  // Si la que hay no es la de ahora, bajarla y guardarla. Lanza un error si no se
  // pudo (la que hubiera sigue valiendo).
  async function ponerAlDia(dep) {
    if (lista && lista.version === VERSION) return true;
    const texto = await dep.bajar();
    if (interpretar(texto).version !== VERSION) throw new Error('la publicada todavía es otra');
    usar(texto);
    await dep.guardar(texto);
    return true;
  }

  const EN_EL_MOVIL = { leer, guardar, bajar };

  function iniciar() {
    // Si el móvil no deja guardarla, la lectura ya falla y no se baja: se bajaría
    // entera en cada viaje.
    return leerGuardada(EN_EL_MOVIL).then(() => ponerAlDia(EN_EL_MOVIL)).catch((e) => {
      apuntar('warn', `Pueblos: sin la lista al día (${(e && e.message) || e}); se reintenta al abrir el panel`);
      return false;
    });
  }

  function cargar() {
    return leerGuardada(EN_EL_MOVIL).then(() => !!lista, () => false);
  }

  // Para los tests: un arranque de cero con otro almacén y otra bajada.
  async function preparar(dep) {
    lista = null;
    await leerGuardada(dep);
    return ponerAlDia(dep);
  }

  __global__.Pueblos = { iniciar, cargar, cubre, cercanos, preparar, interpretar, enRadio, dentro, VERSION };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = __global__.Pueblos;
  }
})();
