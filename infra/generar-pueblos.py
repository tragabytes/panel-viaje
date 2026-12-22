#!/usr/bin/env python3
"""Prepara la lista de pueblos que lleva el panel (specs/006-datos-propios).

Lee los datos de OpenStreetMap de España y de Canarias (que vienen aparte) y
escribe datos/pueblos-es.json. Cuándo y cómo se renueva: MANTENIMIENTO, sección 9.

  pip install osmium
  python infra/generar-pueblos.py CARPETA AAAA-MM-DD

En CARPETA, de https://download.geofabrik.de:
  europe/spain-latest.osm.pbf  y  europe/spain.poly
  africa/canary-islands-latest.osm.pbf  y  africa/canary-islands.poly

La lista lleva los mismos nodos que pedía el panel a Overpass (place = village,
town, city o hamlet, con nombre). Aquí no se filtra nada más: las reglas para
elegir (urbanizaciones, fincas...) siguen en un solo sitio, el panel.

Formato (lo lee js/pueblos.js). Por columnas y ordenado de sur a norte, que es
como se busca y como mejor se comprime:
  nombres  separados por saltos de línea
  lat      diezmilésimas de grado (11 m), cada una como diferencia con la anterior
  lon      diezmilésimas de grado
  tipo     una letra por pueblo: h(amlet), v(illage), t(own), c(ity)
  pob      habitantes; -1 sin dato; -2 sin dato pero con ficha en Wikidata o Wikipedia
  contorno polígonos de España [lon, lat, lon, lat...] en milésimas de grado
"""
import gzip
import json
import os
import re
import sys

import osmium

TIPOS = {'hamlet': 'h', 'village': 'v', 'town': 't', 'city': 'c'}
ZONAS = ['spain', 'canary-islands']
DESTINO = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'datos', 'pueblos-es.json')


def habitantes(tags):
    """Como el parseInt del panel: los dígitos del principio."""
    texto = tags.get('population') or ''
    m = re.match(r'\s*(\d+)', texto)
    if m:
        return int(m.group(1))
    return -2 if texto or tags.get('wikidata') or tags.get('wikipedia') else -1


def pueblos(ruta):
    lector = osmium.FileProcessor(ruta, osmium.osm.NODE).with_filter(osmium.filter.KeyFilter('place'))
    for n in lector:
        tipo = TIPOS.get(n.tags.get('place'))
        nombre = ' '.join((n.tags.get('name') or '').split())
        if tipo and nombre:
            yield (round(n.location.lat * 10000), round(n.location.lon * 10000), nombre, tipo, habitantes(n.tags))


def contorno(ruta):
    anillos, actual = [], []
    with open(ruta, encoding='utf-8') as f:
        for linea in f.read().splitlines()[1:]:
            partes = linea.split()
            if len(partes) == 2:
                actual += [round(float(partes[0]) * 1000), round(float(partes[1]) * 1000)]
            elif partes == ['END'] and actual:
                anillos.append(actual)
                actual = []
    return anillos


def main():
    carpeta, version = sys.argv[1], sys.argv[2]
    if not re.fullmatch(r'\d{4}-\d\d-\d\d', version):
        sys.exit('La versión es una fecha: AAAA-MM-DD')
    zonas = sys.argv[3:] or ZONAS
    todos, anillos = set(), []
    for zona in zonas:
        antes = len(todos)
        todos.update(pueblos(os.path.join(carpeta, f'{zona}-latest.osm.pbf')))
        anillos += contorno(os.path.join(carpeta, f'{zona}.poly'))
        print(f'{zona}: {len(todos) - antes} pueblos')
    lista = sorted(todos)
    lats = [p[0] for p in lista]
    datos = {
        'version': version,
        'fuente': '© colaboradores de OpenStreetMap (ODbL), openstreetmap.org/copyright',
        'n': len(lista),
        'contorno': anillos,
        'nombres': '\n'.join(p[2] for p in lista),
        'lat': [b - a for a, b in zip([0] + lats, lats)],
        'lon': [p[1] for p in lista],
        'tipo': ''.join(p[3] for p in lista),
        'pob': [p[4] for p in lista],
    }
    texto = json.dumps(datos, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
    os.makedirs(os.path.dirname(DESTINO), exist_ok=True)
    with open(DESTINO, 'wb') as f:
        f.write(texto)
    print(f'{len(lista)} pueblos · {len(texto) / 1e6:.2f} MB, comprimida {len(gzip.compress(texto, 6)) / 1e6:.2f} MB')


if __name__ == '__main__':
    main()
