# Propuesta: que se lea conduciendo

**Carpeta**: `specs/007-look-and-feel/` · **Fecha**: 2026-12-22 · **Estado**: vistas 1, 2 y 4 publicadas el 22/12 (v28)
("sí, construye las vistas 1, 2 y 4 y arregla el fallo"), sin probar en el coche. La vista 3 sigue igual.
Lo que cambió al construirlo, en DECISIONES (D45).

**Lo que se pidió**: "¿una revisión del look and feel?"

## Lo que he visto

El panel tiene carácter y lo conservaría: el verde sobre negro, el paisaje, el radar, las postales.
**El problema es el tamaño de la letra.** La regla 3 pide "letra grande", y casi nada lo es.

La guía de la agencia de tráfico de EE. UU. (NHTSA) para pantallas de coche, que cita la norma ISO
15008, mide el tamaño con el que el ojo ve la letra: 20 es lo recomendado, 16 lo aceptable y 12 el
mínimo. Calculado para el móvil de 5,5" a 70 cm (en el Galaxy S21 sale un poco peor):

| Texto | Tamaño visto | ¿Llega a 12? |
|---|---|---|
| Velocidad | 19 | Sí |
| Número de salida | 18 | Sí |
| Temperatura (vista 1) | 16 | Sí |
| Número de la vía | 13 | Sí |
| Destino de la salida | 12 | Justo |
| Nombre de la vía, título de las postales | 11-12 | Casi |
| **Pueblos cercanos (vista 1)** | **9** | No |
| **Pueblo donde estás (cabecera)** | **7,5** | No |
| **Nombres del radar** | **7** | No |
| **Lluvia, viento, humedad, visibilidad** | **7** | No |
| **Horas de la previsión, distancias del radar** | **6** | No |

Lo que menos se lee es justo lo que hace de esto un cuaderno: **dónde estás y qué pueblos hay cerca**.
Y sitio hay: en la vista 1 el centro está vacío, y en la 2 la previsión ocupa una esquina.

## La regla que propongo

**Nada por debajo de 18 píxeles en las cuatro vistas** (el mínimo, justo), y lo importante a 22 o
más. **Si algo no cabe a 18, sobra.**

## Vista 1 · La misma, legible

El 18/10 elegiste dejarla como estaba: el orden y las piezas son los mismos.

| Ahora | Propuesta |
|---|---|
| ![](maquetas/vista1-ahora.jpg) | ![](maquetas/vista1-propuesta.jpg) |

Los pueblos pasan al hueco del centro, casi al doble de tamaño. En la cabecera manda el pueblo.
**Lo que se pierde**: la visibilidad, dos de los tres sitios de abajo (siguen en la vista 3), una hora
de previsión, el "luego 329", y en la cabecera "ES", la comunidad, los habitantes y la altitud.

## Vista 2 · La previsión, a lo ancho

| Ahora | Propuesta |
|---|---|
| ![](maquetas/vista2-ahora.jpg) | ![](maquetas/vista2-propuesta.jpg) |

Las horas de la previsión son ahora lo menos legible del panel: muy pequeñas y casi del color del
fondo. A lo ancho caben las mismas cinco. El % de lluvia saldría bajo cada hora solo si va a llover.
**Lo que se pierde**: la humedad y la visibilidad. (La maqueta no lleva los pinos, las casas ni las
nubes; la app los conserva.)

## Vista 4 · Menos texto y más grande

| Ahora | Propuesta |
|---|---|
| ![](maquetas/vista4-ahora.jpg) | ![](maquetas/vista4-propuesta.jpg) |

**Lo que se pierde**: las coordenadas y el nombre grande de la zona, que casi siempre repite la
cabecera ("LEÓN", "COMUNIDAD DE MADRID"). Con cinco pueblos muy juntos, alguno se quedaría en punto
sin nombre, como ya pasa hoy.

## Vista 3 · Casi nada

Es la mejor resuelta. Solo quitar el rótulo de arriba y subir el pie (pueblo y distancia) a 18.

## Detalles de paso

- El mismo pueblo sale a "2.2 km" en la vista 1 y a "2,2 km" en el radar. Siempre con coma.
- La cuarta rayita de abajo es ámbar desde abril porque la vista era nueva. El ámbar es para avisos.
- Los nombres, siempre con la misma letra (la de las postales y el radar); los números, con la suya.

## Un fallo que apareció al mirar

**La vista 1 puede enseñar distancias viejas.** En la simulación decía "Valdeviejas 1.0 km" cuando el
radar, bien, decía 3,5. Los sitios que ver tardan en llegar (hasta 90 segundos con los servidores
caídos) y, al llegar, traen las distancias de cuando se pidieron y pisan las buenas. En carretera se
corrige al moverte unos metros, así que se vería como un salto; si te paras justo entonces, se queda
mal. Es un arreglo pequeño y va aparte de lo que elijas.

## Cómo comprobarlo antes de construir nada

Pon el móvil en su soporte y abre a pantalla completa `vista1-ahora.jpg` y `vista1-propuesta.jpg`,
sentado al volante y con el coche parado. Si la de ahora la lees sin esfuerzo, esto no hace falta.

## Preguntas para ti

1. ¿Adelante con la regla de los 18 en las vistas 1, 2 y 4?
2. De lo que se pierde, ¿hay algo que mires de verdad?

**Fuentes**: [Human Factors Design Guidance, NHTSA](https://www.nhtsa.gov/sites/nhtsa.gov/files/documents/812360_humanfactorsdesignguidance.pdf) ·
[ISO 15008:2017](https://www.iso.org/standard/62784.html) (de pago: las cifras salen de la guía de la NHTSA, no de la norma).
