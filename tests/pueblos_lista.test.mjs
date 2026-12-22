// La lista propia de pueblos (specs/006-datos-propios): cubre toda España, elige
// los mismos pueblos que antes, se baja una sola vez y evita preguntar a nadie.
//
// Se ejecutan con: node --test
//
// Usan la lista de verdad (datos/pueblos-es.json) y las respuestas reales de
// Overpass guardadas el 19/10/2026 en tests/datos/. Ninguna petición real.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const Geo = require('../js/geo.js');
const cuentas = { pueblos: 0, wikipedia: 0 };
require('../js/overpass.js');
require('../js/pois/match.js');
require('../js/pois/fuentes.js');
const Pueblos = require('../js/pueblos.js');
const Cuaderno = require('../js/cuaderno.js');
const POIFuentes = globalThis.POIFuentes;

const leer = (ruta) => readFileSync(new URL(`../${ruta}`, import.meta.url), 'utf8');
const TEXTO = leer('datos/pueblos-es.json');
const memoria = (inicial) => {
  const a = { guardado: inicial || null, bajadas: 0 };
  a.leer = async () => a.guardado;
  a.guardar = async (texto) => { a.guardado = texto; };
  return a;
};
const nombres = (lista) => lista.map((p) => p.nombre);

// ---------------------------------------------------------------- R-002: España entera

// Las 50 capitales de provincia, Ceuta y Melilla (posición aproximada, a menos de 3 km).
const CAPITALES = [
  ['A Coruña', 43.37, -8.40], ['Vitoria-Gasteiz', 42.85, -2.67], ['Albacete', 38.99, -1.86], ['Alicante', 38.35, -0.48],
  ['Almería', 36.84, -2.46], ['Ávila', 40.66, -4.70], ['Badajoz', 38.88, -6.97], ['Barcelona', 41.39, 2.17],
  ['Bilbao', 43.26, -2.93], ['Burgos', 42.34, -3.70], ['Cáceres', 39.47, -6.37], ['Cádiz', 36.53, -6.29],
  ['Santander', 43.46, -3.81], ['Castell', 39.99, -0.04], ['Ciudad Real', 38.99, -3.93], ['Córdoba', 37.88, -4.78],
  ['Cuenca', 40.07, -2.14], ['Girona', 41.98, 2.82], ['Granada', 37.18, -3.60], ['Guadalajara', 40.63, -3.17],
  ['Donostia', 43.32, -1.98], ['Huelva', 37.26, -6.95], ['Huesca', 42.14, -0.41], ['Palma', 39.57, 2.65],
  ['Jaén', 37.77, -3.79], ['León', 42.60, -5.57], ['Lleida', 41.62, 0.62], ['Logroño', 42.47, -2.45],
  ['Lugo', 43.01, -7.56], ['Madrid', 40.42, -3.70], ['Málaga', 36.72, -4.42], ['Murcia', 37.98, -1.13],
  ['Pamplona', 42.82, -1.64], ['Ourense', 42.34, -7.86], ['Oviedo', 43.36, -5.85], ['Palencia', 42.01, -4.53],
  ['Las Palmas', 28.12, -15.43], ['Pontevedra', 42.43, -8.64], ['Salamanca', 40.96, -5.66], ['Santa Cruz de Tenerife', 28.47, -16.25],
  ['Segovia', 40.95, -4.12], ['Sevilla', 37.39, -5.99], ['Soria', 41.76, -2.47], ['Tarragona', 41.12, 1.25],
  ['Teruel', 40.34, -1.11], ['Toledo', 39.86, -4.02], ['València', 39.47, -0.38], ['Valladolid', 41.65, -4.72],
  ['Zamora', 41.50, -5.75], ['Zaragoza', 41.65, -0.88], ['Ceuta', 35.89, -5.31], ['Melilla', 35.29, -2.94],
];

function provinciasSinCubrir(texto) {
  const lista = Pueblos.interpretar(texto);
  return CAPITALES.filter(([nombre, lat, lon]) => {
    const cerca = Pueblos.enRadio(lista, lat, lon, 15000);
    return !cerca.some((el) => el.tags.name.includes(nombre)) || !Pueblos.dentro(lista.contorno, lat, lon);
  }).map(([nombre]) => nombre);
}

// Impide: que falte una provincia entera y allí no salga ningún pueblo, como si
// no los hubiera. Canarias viene aparte en los datos de origen.
test('la lista cubre las 50 provincias, Ceuta y Melilla', () => {
  assert.equal(CAPITALES.length, 52);
  assert.deepEqual(provinciasSinCubrir(TEXTO), []);
  assert.ok(Pueblos.interpretar(TEXTO).n > 60000, 'faltan pueblos');
});

test('(control) la comprobación detecta que falta Canarias', () => {
  const d = JSON.parse(TEXTO);
  d.contorno = d.contorno.filter((anillo) => anillo[1] > 33000);
  assert.deepEqual(provinciasSinCubrir(JSON.stringify(d)), ['Las Palmas', 'Santa Cruz de Tenerife']);
});

// ---------------------------------------------------------------- D40: los mismos pueblos

// Impide: que con la lista vuelvan las urbanizaciones junto a las ciudades o se
// pierdan las aldeas en el campo. Se compara con lo que contestó Overpass.
for (const [fichero, lat, lon] of [['las-rozas', 40.48919, -3.87589], ['cangas-de-onis', 43.3507, -5.1286]]) {
  test(`salen los mismos pueblos que con Overpass (${fichero})`, () => {
    const lista = Pueblos.interpretar(TEXTO);
    const deLista = POIFuentes.parsearPueblos({ elements: Pueblos.enRadio(lista, lat, lon, 15000) }, lat, lon).pueblos;
    const deOverpass = POIFuentes.parsearPueblos(JSON.parse(leer(`tests/datos/overpass-pueblos-${fichero}.json`)), lat, lon).pueblos;
    assert.deepEqual(nombres(deLista), nombres(deOverpass));
  });
}

test('buscar no se deja ninguno ni trae lejanos', () => {
  const lista = Pueblos.interpretar(TEXTO);
  const [lat, lon] = [42.6, -7.8]; // Galicia: la zona con más aldeas
  const todos = Pueblos.enRadio(lista, lat, lon, 200000);
  const aMano = todos.filter((el) => Geo.distanciaMetros(lat, lon, el.lat, el.lon) <= 15000).length;
  const cerca = Pueblos.enRadio(lista, lat, lon, 15000);
  assert.ok(aMano > 100);
  assert.equal(cerca.length, aMano);
});

// ---------------------------------------------------------------- dentro y fuera de España

test('distingue España de los países vecinos', () => {
  const { contorno } = Pueblos.interpretar(TEXTO);
  const dentro = (lat, lon) => Pueblos.dentro(contorno, lat, lon);
  assert.equal(dentro(38.8794, -6.9707), true, 'Badajoz');
  assert.equal(dentro(42.4647, 1.9809), true, 'Llívia');
  assert.equal(dentro(38.8815, -7.1629), false, 'Elvas');
  assert.equal(dentro(43.3587, -1.7745), false, 'Hendaya');
  assert.equal(dentro(38.72, -9.14), false, 'Lisboa');
});

// ---------------------------------------------------------------- R-004 y R-005: la bajada

// Impide: que el código espere una versión de la lista que no es la publicada.
// Se bajaría entera cada vez que se abre el panel, sin que nadie se enterase.
test('la versión que espera el código es la de la lista publicada', () => {
  assert.equal(JSON.parse(TEXTO).version, Pueblos.VERSION);
});

// Impide: volver a bajar la lista con cada versión de la app (R-004).
test('con la lista ya guardada no se baja nada', async () => {
  const a = memoria(TEXTO);
  assert.equal(await Pueblos.preparar({ leer: a.leer, guardar: a.guardar, bajar: async () => { a.bajadas++; return TEXTO; } }), true);
  assert.equal(a.bajadas, 0);
});

test('sin lista, se baja una vez y queda guardada', async () => {
  const a = memoria();
  const dep = { leer: a.leer, guardar: a.guardar, bajar: async () => { a.bajadas++; return TEXTO; } };
  assert.equal(await Pueblos.preparar(dep), true);
  assert.equal(await Pueblos.preparar(dep), true);
  assert.equal(a.bajadas, 1);
});

// Impide: dar por buena una lista cortada, que dejaría media España sin pueblos.
test('una lista incompleta no se guarda, y la próxima vez se vuelve a bajar', async () => {
  const d = JSON.parse(TEXTO);
  d.lon = d.lon.slice(0, 1000);
  for (const [caso, malo] of [['cortada', TEXTO.slice(0, TEXTO.length / 2)], ['con columnas a medias', JSON.stringify(d)],
    ['página de error', '<html>404</html>'], ['vacía', '{}']]) {
    const a = memoria();
    let texto = malo;
    const dep = { leer: a.leer, guardar: a.guardar, bajar: async () => { a.bajadas++; return texto; } };
    await assert.rejects(Pueblos.preparar(dep), undefined, caso);
    assert.equal(a.guardado, null, `${caso}: no debía guardarse`);
    texto = TEXTO;
    assert.equal(await Pueblos.preparar(dep), true);
    assert.equal(a.bajadas, 2);
  }
});

test('si falla la bajada de una lista nueva, sigue valiendo la que había', async () => {
  const vieja = JSON.stringify({ ...JSON.parse(TEXTO), version: '2020-01-01' });
  const a = memoria(vieja);
  await assert.rejects(Pueblos.preparar({ leer: a.leer, guardar: a.guardar, bajar: async () => { throw new Error('sin conexión'); } }));
  assert.equal(a.guardado, vieja);
  assert.equal(Pueblos.cubre(40.4168, -3.7038), true);
});

// Impide: que la lista acabe en la caché de la app, que se borra entera con cada
// versión (R-004), o que se baje al instalarla.
test('el service worker no guarda ni precarga la lista', () => {
  const sw = leer('service-worker.js');
  assert.equal(/PRECACHE = \[[\s\S]*?pueblos-es\.json[\s\S]*?\];/.test(sw), false);
  const alPedir = sw.slice(sw.indexOf("addEventListener('fetch'"));
  assert.ok(alPedir.indexOf('esListaPueblos(') !== -1 && alPedir.indexOf('esListaPueblos(') < alPedir.indexOf('cacheFirst('));
});

// ---------------------------------------------------------------- R-007: de quién son los datos

// Impide: publicar datos de OpenStreetMap sin decirlo. Su licencia (ODbL) lo pide.
test('el cuaderno y la página de los logs citan a OpenStreetMap', () => {
  const html = leer('index.html');
  for (const id of ['vistaLogs', 'vistaCuaderno']) {
    const ini = html.indexOf(`<section id="${id}"`);
    const seccion = html.slice(ini, html.indexOf('</section>', ini));
    assert.ok(ini !== -1 && seccion.includes('https://www.openstreetmap.org/copyright'), id);
  }
});

// ---------------------------------------------------------------- R-001: no se pregunta a nadie

globalThis.POIIdb = { leer: async () => null, guardar: () => {} };
require('../js/pois/core.js');
const POIModule = globalThis.POIModule;

function servidoresFalsos(t, pois) {
  const { query } = globalThis.Overpass;
  const { obtenerPueblosWikipedia, obtenerPOIsWikipedia, obtenerPOIsPhoton, consultarWikipedia } = POIFuentes;
  t.after(() => {
    globalThis.Overpass.query = query;
    Object.assign(POIFuentes, { obtenerPueblosWikipedia, obtenerPOIsWikipedia, obtenerPOIsPhoton, consultarWikipedia });
  });
  cuentas.pueblos = 0;
  cuentas.wikipedia = 0;
  globalThis.Overpass.query = async (q, etiqueta) => {
    if (etiqueta === 'POI-pueblos') cuentas.pueblos++;
    else await pois;
    throw new Error('todos_mirrors_fallaron');
  };
  POIFuentes.obtenerPueblosWikipedia = async () => { cuentas.wikipedia++; return []; };
  POIFuentes.obtenerPOIsWikipedia = async () => [];
  POIFuentes.obtenerPOIsPhoton = async () => [];
  POIModule.reset();
}

const conLista = () => Pueblos.preparar({ leer: async () => TEXTO, guardar: async () => {}, bajar: async () => TEXTO });

test('en España los pueblos salen de la lista, sin preguntar a nadie', async (t) => {
  await conLista();
  servidoresFalsos(t);
  const r = await POIModule.actualizar(40.48919, -3.87589);
  assert.deepEqual(nombres(r.pueblosCercanos).slice(0, 2), ['Las Rozas de Madrid', 'Majadahonda']);
  assert.deepEqual(cuentas, { pueblos: 0, wikipedia: 0 });
});

// Impide: preguntar a los servidores en la primera posición porque la lista, ya
// guardada en el móvil, aún no estaba cargada en memoria (22/12, simulador).
test('la primera posición espera a que se cargue la lista guardada', async (t) => {
  servidoresFalsos(t);
  t.after(() => { globalThis.Pueblos = Pueblos; });
  let cargada = false;
  globalThis.Pueblos = {
    cargar: async () => { await new Promise((r) => setTimeout(r, 10)); cargada = true; return true; },
    cubre: () => cargada,
    cercanos: () => [{ nombre: 'Astorga', lat: 42.45, lon: -6.05, distKm: 1 }],
  };
  const r = await POIModule.actualizar(42.45, -6.06);
  assert.deepEqual(nombres(r.pueblosCercanos), ['Astorga']);
  assert.deepEqual(cuentas, { pueblos: 0, wikipedia: 0 });
});

test('en el mar no hay pueblos, y tampoco se pregunta', async (t) => {
  await conLista();
  servidoresFalsos(t);
  const { contorno } = Pueblos.interpretar(TEXTO);
  assert.equal(Pueblos.dentro(contorno, 28.7, -14.6), true, 'el punto tiene que estar dentro del contorno');
  const r = await POIModule.actualizar(28.7, -14.6);
  assert.deepEqual(r.pueblosCercanos, []);
  assert.deepEqual(cuentas, { pueblos: 0, wikipedia: 0 });
});

test('fuera de España se pregunta, como siempre', async (t) => {
  await conLista();
  servidoresFalsos(t);
  await POIModule.actualizar(38.72, -9.14);
  assert.deepEqual(cuentas, { pueblos: 1, wikipedia: 1 });
});

// Impide: los pueblos esperando a que acaben las búsquedas de sitios, que con
// los servidores mal pueden tardar minuto y medio.
test('los pueblos se avisan en el acto, sin esperar a los sitios', async (t) => {
  await conLista();
  let soltar;
  servidoresFalsos(t, new Promise((r) => { soltar = r; }));
  let aviso = null;
  const fin = POIModule.actualizar(40.48919, -3.87589, (r) => { aviso = r; });
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(aviso && aviso.soloPueblos, true);
  assert.equal(aviso.pueblosCercanos[0].nombre, 'Las Rozas de Madrid');

  // Un tick mientras tanto: los pueblos nuevos, no los de antes.
  const tick = await POIModule.actualizar(40.4895, -3.8765);
  assert.equal(tick.soloPueblos, true);
  assert.equal(tick.pueblosCercanos[0].nombre, 'Las Rozas de Madrid');
  soltar();
  assert.equal((await fin).soloPueblos, undefined);
});

// Impide: "Valdeviejas 1,0 km" a 3,5 km de Valdeviejas (22/12, simulador). Los
// sitios tardan hasta 90 s con los servidores mal; al llegar, traían las
// distancias (y el orden) de donde se pidieron y pisaban las buenas.
test('cuando por fin llegan los sitios, las distancias son las de donde estás', async (t) => {
  await conLista();
  let soltar;
  servidoresFalsos(t, new Promise((r) => { soltar = r; }));
  const fin = POIModule.actualizar(40.48919, -3.87589); // en Las Rozas
  await new Promise((r) => setTimeout(r, 20));
  const tick = await POIModule.actualizar(40.4736, -3.8722); // ya en Majadahonda
  assert.equal(tick.pueblosCercanos[0].nombre, 'Majadahonda');
  soltar();
  const r = await fin;
  assert.equal(r.soloPueblos, undefined, 'es la respuesta completa');
  assert.deepEqual(r.pueblosCercanos.map((p) => [p.nombre, p.distKm]), tick.pueblosCercanos.map((p) => [p.nombre, p.distKm]));
});

// ---------------------------------------------------------------- las marcas del cuaderno

// Impide: una marca sin cobertura con los pueblos de 20 km atrás (D22), o sin
// ninguno, hasta completarla en casa.
test('una marca sin cobertura lleva los pueblos de donde está', () => {
  const pos = { lat: 40.48919, lon: -3.87589, ts: 1 };
  const lejos = { nombre: 'Villacastín', lat: 40.78, lon: -4.41, pois: [{ nombre: 'Iglesia lejana', lat: 40.78, lon: -4.41 }] };
  const cerca = { nombre: 'Majadahonda', lat: 40.473, lon: -3.872, pois: [{ nombre: 'Ermita cercana', lat: 40.474, lon: -3.873 }] };
  const c = Cuaderno.construirContexto({
    ubicacion: { municipio: 'Villacastín' }, ubicacionVieja: true,
    pueblos: [lejos, cerca],
    pueblosLista: [{ nombre: 'Las Rozas de Madrid', lat: 40.4929, lon: -3.8737 }],
  }, pos);
  assert.deepEqual(nombres(c.pueblos), ['Las Rozas de Madrid']);
  assert.equal(c.pueblosViejos, false);
  assert.deepEqual(nombres(c.pois), ['Ermita cercana'], 'los sitios de lejos no son de aquí');
  assert.equal(c.pendiente, true, 'el municipio sigue por completar');
});
