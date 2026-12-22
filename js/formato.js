// js/formato.js — Cómo se escribe cada dato en pantalla.
//
// Funciones puras (texto o trozos de HTML a partir de los datos), sin tocar la
// pantalla, para poder probarlas en Node. main.js las usa al pintar cada vista.
//
// API pública (Formato):
//   escapar(texto)                         texto seguro dentro de HTML
//   distanciaKm(km)                        '850 m' | '3,2 km'
//   aplanarPOIs(pueblos)                   los POIs de todos los pueblos, sin repetir
//   provinciaCabecera(info)                lo que va tras el pueblo en la cabecera
//   fraseLluvia(meteo), fraseViento(meteo) 'Sin lluvia' · 'Viento 7 km/h NO'
//   claseExceso(velKmh, limite, viejo)     '' | 'exceso' | 'exceso-grave'
//   postales(pois, pos, rumbo, n)          los n sitios más cercanos, con distancia y desvío
//   medirPostal(poi, pos, rumbo)           distancia y desvío de uno
//   formatearAdmin, gradosACardinal, calcularMomentoDia, iconoSvgPoi,
//   renderPalabraGigante, renderStoryV2, renderTimelineV2, renderPrevisionV1 (de main.js)

(function () {
  const __global__ = (typeof window !== 'undefined') ? window : globalThis;
  const Geo = __global__.Geo || (typeof require !== 'undefined' ? require('./geo.js') : null);

  // SVGs temáticos para POIs sin foto (V3 grid). Sustituyen al placeholder
  // de rayas cuando ni Wikipedia ni Wikidata identifican el POI. Heredan
  // currentColor del CSS (fósforo dim). viewBox 24x24 para todos.
  const SVG_CASTLE   = '<svg viewBox="0 0 24 24"><path d="M3 22V8l3 1V5l3 1V3l3-1 3 1v3l3-1v4l3-1v14z"/><path d="M9 22v-6h6v6"/></svg>';
  const SVG_CHURCH   = '<svg viewBox="0 0 24 24"><path d="M12 2v5"/><path d="M10 4h4"/><path d="M12 7l-7 5v10h14V12z"/><path d="M10 22v-5a2 2 0 0 1 4 0v5"/></svg>';
  const SVG_MONUMENT = '<svg viewBox="0 0 24 24"><path d="M9 22V8l3-6 3 6v14z"/><path d="M6 22h12"/></svg>';
  const SVG_RUINS    = '<svg viewBox="0 0 24 24"><path d="M3 22h18"/><path d="M5 22V9M10 22v-7M14 22v-9M19 22V11"/><path d="M3 6h18l-2 3H5z"/></svg>';
  const SVG_VIEW     = '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const SVG_STAR     = '<svg viewBox="0 0 24 24"><path d="M12 2l3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z"/></svg>';
  const SVG_PEAK     = '<svg viewBox="0 0 24 24"><path d="M2 22l7-12 4 6 3-4 6 10z"/></svg>';
  const SVG_PIN      = '<svg viewBox="0 0 24 24"><path d="M12 22s8-7 8-13a8 8 0 0 0-16 0c0 6 8 13 8 13z"/><circle cx="12" cy="9" r="3"/></svg>';
  const ICONOS_SVG_POI = {
    castle: SVG_CASTLE, fort: SVG_CASTLE, city_gate: SVG_CASTLE,
    cathedral: SVG_CHURCH, monastery: SVG_CHURCH, church: SVG_CHURCH, chapel: SVG_CHURCH,
    monument: SVG_MONUMENT, memorial: SVG_MONUMENT,
    ruins: SVG_RUINS, archaeological_site: SVG_RUINS,
    viewpoint: SVG_VIEW,
    attraction: SVG_STAR,
    peak: SVG_PEAK,
  };
  function iconoSvgPoi(tipo) {
    return ICONOS_SVG_POI[tipo] || SVG_PIN;
  }

  // IU-12: estado del cielo (noche | amanecer | dia | atardecer).
  // amanecer y atardecer: ventanas de 45 min antes y 15 min después del
  // evento solar, para cubrir la hora azul + primer/último sol bajo.
  function calcularMomentoDia(sunriseISO, sunsetISO, nowMs) {
    if (!sunriseISO || !sunsetISO) return 'dia';
    const sunrise = new Date(sunriseISO).getTime();
    const sunset  = new Date(sunsetISO).getTime();
    if (isNaN(sunrise) || isNaN(sunset)) return 'dia';
    const m45 = 45 * 60 * 1000;
    const m15 = 15 * 60 * 1000;
    if (nowMs >= sunrise - m45 && nowMs <= sunrise + m15) return 'amanecer';
    if (nowMs >= sunset  - m45 && nowMs <= sunset  + m15) return 'atardecer';
    if (nowMs >  sunrise + m15 && nowMs <  sunset  - m45) return 'dia';
    return 'noche';
  }

  // Texto seguro dentro de HTML, también dentro de un atributo (src, data-tipo).
  function escapar(texto) {
    return String(texto == null ? '' : texto).replace(/[&<>"']/g, (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function formatearAdmin(info) {
    if (!info.ccaa && !info.provincia) return '—';
    if (info.provincia && info.ccaa && info.provincia !== info.ccaa) {
      return `${info.provincia} · ${info.ccaa}`;
    }
    return info.provincia || info.ccaa;
  }

  // Spec 007: en la cabecera, la provincia detrás del pueblo (o la comunidad, si
  // la provincia no viene). Nada si se llama igual que el pueblo ("León León").
  function provinciaCabecera(info) {
    const donde = info.provincia || info.ccaa || '';
    return donde === info.municipio ? '' : donde;
  }

  // Convierte grados (0-360) a punto cardinal castellano para V1.
  function gradosACardinal(deg) {
    if (deg == null || isNaN(deg)) return '';
    const puntos = ['N','NE','E','SE','S','SO','O','NO'];
    return puntos[Math.round(deg / 45) % 8];
  }

  // IU-20 V2: renderiza la palabra gigante letra a letra (una <span> por
  // carácter) para que el CSS .p2-word span pueda animar cada letra con un
  // wobble suave escalonado. Si etiqueta viene vacía o null, devuelve "".
  function renderPalabraGigante(etiqueta) {
    if (!etiqueta) return '';
    return String(etiqueta).split('').map(ch =>
      `<span>${escapar(ch)}</span>`
    ).join('');
  }

  // IU-20 V2: construye la "story line" debajo de la temperatura grande.
  // Prioriza el dato más útil al conducir:
  //   - si NO llueve ahora y hay lluvia >=30% en las próximas 6h: "Va a llover a las HH:00"
  //   - si SÍ llueve ahora: "Para hacia las HH:00" (primera hora con <30%)
  //   - si nada: "Sin lluvia prevista"
  function renderStoryV2(meteo, horas) {
    const partes = [];
    const esAhoraLluvia = meteo.categoria === 'lluvia' || meteo.categoria === 'tormenta';
    const finestras = horas || [];
    if (esAhoraLluvia) {
      const paraEn = finestras.find(h => (h.precipProbabilidad || 0) < LLUVIA_AVISO_PCT);
      if (paraEn && paraEn.hora) {
        partes.push(`Para hacia las <span class="u-phos u-tab">${escapar(paraEn.hora.slice(11, 16))}</span>`);
      } else {
        partes.push('Lluvia persistente');
      }
    } else {
      const empiezaEn = finestras.find(h => (h.precipProbabilidad || 0) >= LLUVIA_AVISO_PCT);
      if (empiezaEn && empiezaEn.hora) {
        partes.push(`Va a llover a las <span class="u-phos u-tab">${escapar(empiezaEn.hora.slice(11, 16))}</span>`);
      } else {
        partes.push('Sin lluvia prevista');
      }
    }
    return partes.join('');
  }

  // Probabilidad de lluvia a partir de la que se avisa (la misma en la frase de
  // la vista 2 y en las dos previsiones por horas).
  const LLUVIA_AVISO_PCT = 30;
  const horaCorta = (h) => (h.hora ? h.hora.slice(11, 13) + 'h' : '');
  const tempCorta = (h) => (h.temperatura != null ? Math.round(h.temperatura) + '°' : '—');
  const lluviaCorta = (h) => (h.precipProbabilidad >= LLUVIA_AVISO_PCT ? Math.round(h.precipProbabilidad) + '%' : '');

  // Vista 2 (spec 007): 5 horas a lo ancho, con icono, temperatura y, solo si va
  // a llover, el %. h.icono es el id del symbol del sprite (meteo-sol...).
  function renderTimelineV2(horas) {
    return (horas || []).slice(0, 5).map((h) => `<div class="p2-hr">
        <div class="p2-hr-hour">${escapar(horaCorta(h))}</div>
        <div class="p2-hr-icon" aria-hidden="true">${MeteoCodigos.iconoSVG(h.icono || 'meteo-desconocido')}</div>
        <div class="p2-hr-temp">${escapar(tempCorta(h))}</div>
        <div class="p2-hr-pct">${escapar(lluviaCorta(h))}</div>
      </div>`).join('');
  }

  // Vista 1 (spec 007): 3 horas, con temperatura, hora y el % si va a llover.
  function renderPrevisionV1(horas) {
    return (horas || []).slice(0, 3).map((h) => `<div class="p1-wx-fc">
        <div class="p1-wx-fc-temp">${escapar(tempCorta(h))}</div>
        <div class="p1-wx-fc-hour">${escapar(horaCorta(h))}</div>
        <div class="p1-wx-fc-rain">${escapar(lluviaCorta(h))}</div>
      </div>`).join('');
  }

  // Lo que cae ahora mismo. Con lluvia en el parte pero 0 mm medidos dice
  // "Lluvia": "Sin lluvia" contradiría al icono y a la palabra de la vista 2.
  function fraseLluvia(meteo) {
    const que = meteo.categoria === 'nieve' ? 'Nieve' : 'Lluvia';
    const mm = meteo.precipitacion || 0;
    if (mm >= 0.05) return `${que} ${mm.toFixed(1).replace('.', ',')} ${meteo.precipitacionUnidad || 'mm'}`;
    return ['lluvia', 'tormenta', 'nieve'].includes(meteo.categoria) ? que : 'Sin lluvia';
  }

  function fraseViento(meteo) {
    if (meteo.vientoVelocidad == null) return '';
    return `Viento ${Math.round(meteo.vientoVelocidad)} ${meteo.vientoUnidad || 'km/h'} ${gradosACardinal(meteo.vientoDireccion)}`.trim();
  }

  function distanciaKm(km) {
    return km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(1).replace('.', ',') + ' km';
  }

  // V1 (los 3 primeros) y V3 (los 6 primeros): los POIs de todos los pueblos en
  // una lista, en orden (los pueblos vienen del más cercano al más lejano), sin
  // repetir el que comparten dos pueblos vecinos (BPC-17) ni el mismo sitio con
  // dos nombres casi iguales ("Ermita Ecce Homo" de OpenStreetMap y "Ermita del
  // Ecce Homo" de Wikipedia): mismo nombre sin artículos ni tildes y a menos de
  // MISMO_POI_GRADOS (~300 m). La usan el pintado y el camino rápido de las
  // distancias (DT-18): antes eran tres copias que tenían que casar a mano.
  const MISMO_POI_GRADOS = 0.003;
  function nombreParaComparar(nombre) {
    return String(nombre || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9ñ]+/).filter((w) => w && !['de', 'del', 'la', 'las', 'el', 'los', 'y'].includes(w)).join(' ');
  }
  function aplanarPOIs(pueblos) {
    const vistos = [];
    const lista = [];
    for (const p of pueblos || []) {
      for (const poi of (p.pois || [])) {
        const nombre = nombreParaComparar(poi.nombre);
        const repetido = vistos.some((v) => v.nombre === nombre &&
          (poi.lat == null || v.lat == null || (Math.abs(v.lat - poi.lat) < MISMO_POI_GRADOS && Math.abs(v.lon - poi.lon) < MISMO_POI_GRADOS)));
        if (repetido) continue;
        vistos.push({ nombre, lat: poi.lat, lon: poi.lon });
        lista.push({ nombre: poi.nombre, foto: poi.foto, tipo: poi.tipo, lat: poi.lat, lon: poi.lon, pueblo: p.nombre, distKm: p.distKm });
      }
    }
    return lista;
  }

  // FN-06 / IU-23: color de la velocidad según el exceso sobre el límite.
  // PENDIENTES n.º 1: sin cobertura, el límite puede ser el de la carretera de
  // la que venías; con la vía sin confirmar no se avisa (un aviso falso en rojo
  // distrae más de lo que ayuda).
  function claseExceso(velKmh, limiteKmh, limiteViejo) {
    if (velKmh == null || limiteKmh == null || limiteViejo) return '';
    const exceso = velKmh - limiteKmh;
    if (exceso > 15) return 'exceso-grave';
    if (exceso > 5) return 'exceso';
    return '';
  }

  // Vista 3 (spec 004, opción A «Postales»): los n puntos de interés más
  // cercanos a ti por su propia posición (sin ella, la de su pueblo: todos los
  // de Astorga tienen la misma), con su distancia y su desvío respecto a hacia
  // dónde vas (−180…180°, negativo a la izquierda; null sin rumbo o sin posición).
  function medirPostal(poi, pos, rumbo) {
    const conPos = pos && pos.lat != null && poi.lat != null && poi.lon != null;
    if (!conPos) return Object.assign({}, poi, { desvio: null });
    const distKm = Geo.distanciaMetros(pos.lat, pos.lon, poi.lat, poi.lon) / 1000;
    const desvio = rumbo == null ? null
      : ((Geo.rumboHacia(pos.lat, pos.lon, poi.lat, poi.lon) - rumbo + 540) % 360) - 180;
    return Object.assign({}, poi, { distKm, desvio });
  }

  function postales(pois, pos, rumbo, n) {
    return (pois || [])
      .map((p) => medirPostal(p, pos, rumbo))
      .sort((a, b) => (a.distKm == null ? Infinity : a.distKm) - (b.distKm == null ? Infinity : b.distKm))
      .slice(0, n);
  }

  __global__.Formato = {
    escapar, distanciaKm, aplanarPOIs, claseExceso, postales, medirPostal,
    formatearAdmin, provinciaCabecera, gradosACardinal, fraseLluvia, fraseViento,
    calcularMomentoDia, iconoSvgPoi, renderPalabraGigante, renderStoryV2,
    renderTimelineV2, renderPrevisionV1,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = __global__.Formato;
  }
})();
