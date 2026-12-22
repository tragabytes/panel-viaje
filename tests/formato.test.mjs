// Cómo se escribe cada dato en pantalla (js/formato.js).
//
// Se ejecutan con: node --test

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Formato = require('../js/formato.js');

// Impide: "León León" en la cabecera, y un hueco cuando la provincia no viene.
test('en la cabecera, la provincia va detrás del pueblo si no se llama igual', () => {
  assert.equal(Formato.provinciaCabecera({ municipio: 'Astorga', provincia: 'León', ccaa: 'Castilla y León' }), 'León');
  assert.equal(Formato.provinciaCabecera({ municipio: 'León', provincia: 'León', ccaa: 'Castilla y León' }), '');
  assert.equal(Formato.provinciaCabecera({ municipio: 'Alcobendas', provincia: null, ccaa: 'Madrid' }), 'Madrid');
  assert.equal(Formato.provinciaCabecera({ municipio: null, provincia: null, ccaa: null }), '');
});

test('exceso de velocidad: leve a más de 5 km/h, grave a más de 15', () => {
  assert.equal(Formato.claseExceso(95, 90, false), '');
  assert.equal(Formato.claseExceso(96, 90, false), 'exceso');
  assert.equal(Formato.claseExceso(106, 90, false), 'exceso-grave');
  assert.equal(Formato.claseExceso(null, 90, false), '');
  assert.equal(Formato.claseExceso(120, null, false), '');
});

// Impide: el aviso rojo de exceso calculado contra el límite de la carretera
// de la que venías, sin cobertura (PENDIENTES n.º 1).
test('con la vía sin confirmar no hay aviso de exceso', () => {
  assert.equal(Formato.claseExceso(120, 50, true), '');
});

// Impide: el mismo castillo dos veces en la vista 3 cuando cae entre dos
// pueblos vecinos (BPC-17), y que el camino rápido de las distancias (DT-18)
// ponga la distancia de una tarjeta en otra.
test('los POIs se aplanan en orden y sin repetir los compartidos', () => {
  const castillo = { nombre: 'Castillo de X', lat: 40.12345, lon: -4.5, foto: null, tipo: 'castle' };
  const pueblos = [
    { nombre: 'A', distKm: 1.2, pois: [castillo, { nombre: 'Ermita', lat: 40.2, lon: -4.6, tipo: 'chapel' }] },
    { nombre: 'B', distKm: 3.4, pois: [Object.assign({}, castillo), { nombre: 'Mirador', lat: 40.3, lon: -4.7, tipo: 'viewpoint' }] },
    { nombre: 'C', distKm: 5, pois: undefined },
  ];
  const lista = Formato.aplanarPOIs(pueblos);
  assert.deepEqual(lista.map((p) => p.nombre), ['Castillo de X', 'Ermita', 'Mirador']);
  assert.deepEqual(lista.map((p) => p.pueblo), ['A', 'A', 'B']);
  assert.deepEqual(lista.map((p) => p.distKm), [1.2, 1.2, 3.4]);
  assert.deepEqual(Formato.aplanarPOIs(null), []);
});

// Impide: "3.2 km" en una vista y "3,2 km" en otra.
test('las distancias: metros por debajo de 1 km y decimales con coma', () => {
  assert.equal(Formato.distanciaKm(0.85), '850 m');
  assert.equal(Formato.distanciaKm(3.21), '3,2 km');
});

test('escapar vale también dentro de un atributo', () => {
  assert.equal(Formato.escapar('a"b<c>&\'d'), 'a&quot;b&lt;c&gt;&amp;&#39;d');
  assert.equal(Formato.escapar(null), '');
  assert.equal(Formato.escapar(42), '42');
});

// Impide: "Ermita Ecce Homo" y "Ermita del Ecce Homo" como dos sitios en la
// vista 1 (el nombre de OpenStreetMap y el de Wikipedia; visto el 18/10).
test('el mismo sitio con dos nombres casi iguales sale una vez', () => {
  const pueblos = [{ nombre: 'Valdeviejas', distKm: 3.5, pois: [
    { nombre: 'Ermita Ecce Homo', lat: 42.4501, lon: -6.0902 },
    { nombre: 'Ermita del Ecce Homo', lat: 42.4503, lon: -6.0899 },
    { nombre: 'Ermita del Ecce Homo', lat: 42.6, lon: -6.3 },   // otra, lejos: se queda
    { nombre: 'Ermita de San Roque', lat: 42.4502, lon: -6.0900 }, // otro nombre: se queda
  ] }];
  assert.deepEqual(Formato.aplanarPOIs(pueblos).map((p) => p.nombre + '@' + p.lat),
    ['Ermita Ecce Homo@42.4501', 'Ermita del Ecce Homo@42.6', 'Ermita de San Roque@42.4502']);
});

// ---------------------------------------------------------------- vista 3: postales (spec 004, opción A)

// En la A-6 llegando a Astorga hacia el oeste (rumbo 250°), como en la maqueta.
const COCHE = { lat: 42.4640, lon: -6.0240 };
const sitio = (nombre, lat, lon, distKmPueblo) => ({ nombre, lat, lon, distKm: distKmPueblo, pueblo: 'Astorga' });

// Impide: elegir los sitios por la distancia de su pueblo (la de todos los de
// Astorga es la misma) en vez de por la suya.
test('postales: los 3 sitios más cercanos por su propia posición', () => {
  const pois = [
    sitio('Castrillo de los Polvazares', 42.465, -6.12833333, 0.5),
    sitio('Catedral de Astorga', 42.45777778, -6.05694444, 2.8),
    sitio('Muralla de Astorga', 42.4575, -6.055, 2.8),
    sitio('Termas romanas', 42.456001, -6.055226, 2.8),
  ];
  const r = Formato.postales(pois, COCHE, 250, 3);
  assert.deepEqual(r.map((p) => p.nombre), ['Muralla de Astorga', 'Termas romanas', 'Catedral de Astorga']);
  assert.ok(Math.abs(r[0].distKm - 2.64) < 0.02, `${r[0].distKm}`);
});

test('postales: el desvío dice hacia dónde queda (negativo, a la izquierda)', () => {
  const norte = sitio('Al norte', COCHE.lat + 0.02, COCHE.lon, 9);
  assert.ok(Math.abs(Formato.postales([norte], COCHE, 90, 3)[0].desvio + 90) < 0.5, 'yendo al este, el norte queda a la izquierda');
  assert.ok(Math.abs(Formato.postales([norte], COCHE, 0, 3)[0].desvio) < 0.5, 'yendo al norte, de frente');
  assert.equal(Formato.postales([norte], COCHE, null, 3)[0].desvio, null, 'sin rumbo, sin flecha');
});

test('postales: un sitio sin posición usa la distancia de su pueblo y va sin flecha', () => {
  const r = Formato.postales([{ nombre: 'X', distKm: 1.5 }], COCHE, 250, 3);
  assert.equal(r[0].distKm, 1.5);
  assert.equal(r[0].desvio, null);
  assert.deepEqual(Formato.postales(null, COCHE, 250, 3), []);
});

// Impide: "Sin lluvia" junto al icono de la lluvia cuando el parte da 0 mm.
test('la frase de la lluvia dice lo que cae, sin contradecir al icono', () => {
  assert.equal(Formato.fraseLluvia({ categoria: 'nublado', precipitacion: 0 }), 'Sin lluvia');
  assert.equal(Formato.fraseLluvia({ categoria: 'lluvia', precipitacion: 1.24 }), 'Lluvia 1,2 mm');
  assert.equal(Formato.fraseLluvia({ categoria: 'lluvia', precipitacion: 0 }), 'Lluvia');
  assert.equal(Formato.fraseLluvia({ categoria: 'nieve', precipitacion: 0.5 }), 'Nieve 0,5 mm');
  assert.equal(Formato.fraseViento({ vientoVelocidad: 7.4, vientoDireccion: 315 }), 'Viento 7 km/h NO');
  assert.equal(Formato.fraseViento({ vientoVelocidad: null }), '');
});

// Impide: un "0%" o un "10%" bajo cada hora, que no dice nada y quita sitio.
test('en la previsión, el % de lluvia solo sale si va a llover', () => {
  const horas = [10, 29, 30, 80, 0, 0].map((p, i) => ({ hora: `2026-12-22T1${i}:00`, temperatura: 4.6, precipProbabilidad: p, icono: 'meteo-sol' }));
  const pct = (html) => html.match(/\d+%/g) || [];
  const v1 = Formato.renderPrevisionV1(horas);
  assert.deepEqual([v1.match(/p1-wx-fc"/g).length, pct(v1)], [3, ['30%']]);
  assert.deepEqual(pct(Formato.renderPrevisionV1(horas.slice(0, 2))), []);
  assert.equal(Formato.renderPrevisionV1(null), '');
});
