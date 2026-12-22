# Especificación: el panel lleva sus propios pueblos

**Carpeta**: `specs/006-datos-propios/` · **Fecha**: 2026-12-22 · **Estado**: validada el 22/12 ("adelante"); H1 publicada el 22/12 (v26), sin probar en el coche

**Lo que se pidió**: "Sí, escríbela" (22/12), a la propuesta de que el panel lleve sus propios datos
de pueblos y sitios en vez de pedirlos en marcha.

**De dónde sale**: los pueblos cercanos, los sitios con foto, las gasolineras, las salidas, el código
de la vía y el límite salen de los servidores de mapas (Overpass), que son gratuitos y públicos.
Fallan mucho:

- El 18/10, en Las Rozas, fallaron 49 de 54 consultas.
- El 22/12, en minuto y medio de simulador, 19 consultas se quedaron sin respuesta y una salió bien.
- El principal está saturado y sus normas desaconsejan usarlo en apps que solo consultan datos, como
  esta. Arreglar cómo le preguntamos (ya van dos veces) no cambia eso.

Los pueblos no se mueven: no hace falta preguntar por ellos en cada viaje.

## Historias

### H1 — Los pueblos cercanos salen siempre, también sin cobertura (P1) · el MVP

El panel lleva dentro la lista de todos los pueblos de España. En cuanto sabe dónde estás, enseña los
más cercanos sin preguntar a nadie: en la vista 1, en el radar y en las marcas del cuaderno.

**Por qué es la primera**: de los pueblos cuelga casi todo. Sin ellos, el radar sale vacío, la vista 1
pierde media pantalla y los sitios con foto no se buscan, porque se buscan pueblo a pueblo.

**Cómo se comprueba sola**: con los servidores de mapas cortados, se recorre una ruta del simulador y
los pueblos salen y se actualizan igual.

**Criterios de aceptación**:

1. **Dado** el panel con la lista ya bajada, **cuando** llega la primera posición, **entonces** los
   pueblos cercanos salen en menos de 2 segundos, haya o no cobertura.
2. **Dado** un viaje por España, **cuando** miro su log, **entonces** no hay ninguna consulta de
   pueblos a los servidores de mapas ni a Wikipedia.
3. **Dado** Las Rozas o Cangas de Onís, **cuando** estoy allí, **entonces** salen los mismos pueblos
   que elige el panel hoy cuando el servidor contesta: sin urbanizaciones junto a las ciudades y con
   las aldeas en el campo.
4. **Dada** una marca hecha sin cobertura, **cuando** la guardo, **entonces** ya lleva sus pueblos de
   alrededor, sin esperar a "Completar con internet".
5. **Dado** un móvil que aún no tiene la lista, **cuando** abro el panel con internet, **entonces** la
   baja entera una sola vez, después de cargar lo que se mira conduciendo. Hasta que la tenga, el
   panel funciona como hoy.

---

### H2 — Los sitios que ver, igual (P2)

Castillos, iglesias, monasterios, miradores, ruinas y picos salen de una lista propia, con su nombre y
su posición. Las postales y la vista 1 saben siempre qué hay cerca. **La foto y el texto siguen
viniendo de Wikipedia**: sin cobertura, la postal sale con el nombre, la distancia y la flecha, sin
foto.

**Cómo se comprueba sola**: con los servidores de mapas cortados, la vista 3 enseña tres postales en
una zona que las tenga.

**Antes de construirla** hay que medir cuánto ocupan: hoy no lo sé.

---

### H3 — Gasolineras y salidas de autovía, igual (P3)

En España hay unas 11.600 gasolineras y 9.600 salidas en OpenStreetMap. Las gasolineras sí abren y
cierran, así que aquí habría que decidir cada cuánto se renueva la lista.

---

## Lo que no entra

- **El código de la vía (M-505) y el límite de velocidad** siguen dependiendo de los servidores de
  mapas. Llevarlos dentro exige el trazado de todas las carreteras, que es mucho más grande. Cuando
  fallen, la vía saldrá con su nombre y sin código, como hoy. Por eso, aun con H3 hecha y sin VK, a
  esos dos datos les quedarían solo los otros dos servidores.
- **El pueblo en el que estás** (la cabecera) sigue saliendo de otro servicio, que funciona bien.

## Casos raros

- **Sin pueblos en 15 km** (mar, despoblado): no sale ninguno, y no se pregunta a nadie. Ahora un
  vacío es una respuesta de verdad, no un fallo.
- **Fuera de España**: el panel funciona como hoy, preguntando a los servidores.
- **Cerca de la frontera**: los pueblos portugueses o franceses del otro lado dejan de salir. En
  Badajoz no verías Elvas.
- **La bajada se corta a medias**: no cuenta como bajada; se reintenta al abrir el panel otra vez.
- **El móvil borra la lista** por falta de espacio: se vuelve a bajar. No es un dato tuyo.
- **Pueblo nuevo o mal puesto en OpenStreetMap**: se corrige al renovar la lista.
- **Canarias, Baleares, Ceuta y Melilla**: entran. Canarias viene aparte en los datos de origen, y
  sería fácil dejársela fuera sin que nadie se enterase.

## Requisitos

- **R-001**: Dentro de España, el panel NUNCA DEBE preguntar por pueblos cercanos a un servidor si ya
  tiene la lista.
- **R-002**: La lista DEBE cubrir las 50 provincias, Ceuta y Melilla.
- **R-003**: La lista DEBE pesar menos de 2 MB comprimida.
- **R-004**: Una versión nueva de la app NUNCA DEBE hacer que se vuelva a bajar la lista si la lista no
  ha cambiado.
- **R-005**: Una lista incompleta NUNCA DEBE darse por buena.
- **R-006**: Bajar la lista NUNCA DEBE retrasar lo que se mira conduciendo (pueblo, vía, tiempo).
- **R-007**: El panel DEBE decir a la vista que los datos son de OpenStreetMap. Su licencia lo pide,
  y hoy no lo dice en ningún sitio.

## Qué invariantes toca

| Invariante | Dónde está escrito | ¿Puede romperse en silencio? |
|---|---|---|
| España entera, pedanías incluidas (regla 5) | `CLAUDE.md` | **Sí, y es el peor**: si falta Canarias o una provincia, allí no saldría ningún pueblo y parecería normal. Test: un pueblo conocido de cada provincia, Ceuta y Melilla |
| Los datos cuestan (regla 2) | `CLAUDE.md` | **Sí**: si la lista se bajara de nuevo con cada versión de la app, nadie lo notaría. Test: cambia la versión, no cambia la lista, no hay bajada |
| Un fallo nunca se guarda como dato (regla 4) | `CLAUDE.md` | **Sí**: una lista cortada por la mitad dejaría media España sin pueblos. Test: una bajada incompleta se descarta |
| Los pueblos elegidos no cambian (D40) | `specs/000-rumbo/DECISIONES.md` | **Sí**: volverían las urbanizaciones. Test con las respuestas reales guardadas de Las Rozas y Cangas de Onís |
| El hardware es el techo (regla 1) | `CLAUDE.md` | **Sí**: buscar entre 68.500 pueblos podría dar tirones. El log apuntará cuánto tarda en el móvil |
| Todo script precargado y versión subida (regla 7) | `CLAUDE.md` | Lo vigila el test de siempre |
| Las marcas no se pierden (regla 9) | `CLAUDE.md` | No: la lista se guarda aparte de las marcas |

## Criterios de éxito

- **E-001**: Con los servidores de mapas cortados, las seis rutas del simulador enseñan sus pueblos.
- **E-002**: En un viaje real, el log no tiene ninguna consulta de pueblos.
- **E-003**: Tras dos actualizaciones de la app, la lista se ha bajado una sola vez.
- **E-004**: Buscar los pueblos cercanos tarda menos de 50 milésimas de segundo en el móvil del coche.

**Cuándo lo abandonaríamos**: si en la prueba en carretera los pueblos salen peor que hoy cuando el
servidor contesta, o el panel arranca más lento. Se deshace quitando esa pieza: el panel vuelve a
preguntar como ahora. Tampoco se empieza H2 sin haber validado H1.

## Lo que has decidido (22/12/2026)

1. **La lista de toda España se baja de una vez**, no por zonas. Una sola bajada, y después hay
   pueblos en cualquier sitio, también sin cobertura.
2. **El tercer servidor de mapas (VK, una empresa rusa) se queda de momento**, aunque reciba tu
   posición cuando se le pregunta: el 22/12 fue el único que contestó. Se quita cuando los sitios, las
   gasolineras y las salidas tengan lista propia (al acabar H3). Desde H1 ya no se le pregunta por
   pueblos dentro de España.

## Supuestos

Lo que he decidido yo. Túmbalo si no te cuadra.

- **Solo España.** Si viajas a menudo a Portugal o Francia, se puede añadir una franja al otro lado de
  la frontera.
- **La lista no se renueva sola.** Te dije "cada mes", y lo cambio: los pueblos casi no cambian, y
  renovarla sola sería publicar sin tu "sube". La renuevo yo de vez en cuando, dentro de una versión
  normal.
- **Los datos salen de OpenStreetMap**, como hasta ahora: 68.129 pueblos y aldeas, Canarias
  incluida. Comprimidos ocupan 0,61 MB (había calculado entre 1 y 1,5).
- **Para prepararla tengo que bajar a tu ordenador** los datos de España (1,5 GB) y de Canarias
  (61 MB) desde Geofabrik, que los publica cada día gratis. Se borran al acabar.
- **Se siguen enseñando cinco pueblos** y con el nombre que usa OpenStreetMap, como hoy.
- **El aviso de OpenStreetMap** va en el cuaderno y en la página de los logs, no en las vistas que se
  miran conduciendo.
- **Las pruebas en carretera de las specs 001, 002 y 003 siguen abiertas.** No las cierra esta: se
  hacen juntas en el próximo viaje.
