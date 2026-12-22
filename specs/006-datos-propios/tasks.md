# Tareas — 006 El panel lleva sus propios pueblos

Estado del trabajo. Se marca cada casilla al cerrarla. Lo imprevisto se anota aquí y se avisa.

## Antes de empezar
- [x] Laureano contesta las dos preguntas (22/12): toda España de una vez; VK se queda de momento
- [x] Laureano valida la spec (22/12: "adelante"), incluida la bajada de 1,5 GB a su ordenador para preparar la lista

## Aparte: el servidor roto que contesta «todo bien» (fallo de la v25)
- [x] Test que falla primero: un servidor que contesta una página de error en vez de datos queda apartado, como los que fallan (el 22/12 se le llamó 20 veces en minuto y medio)
- [x] Arreglarlo. Va en la misma versión que H1

## H1 · Los pueblos salen siempre, también sin cobertura
- [x] Bajar los datos de España y de Canarias, y sacar los pueblos con lo que hace falta para elegirlos como hoy
- [x] Medir cuánto ocupa de verdad la lista (R-003: menos de 2 MB) — **0,61 MB** comprimida, 68.129 pueblos
- [x] Tests que fallan primero:
  - [x] un pueblo conocido de cada provincia, Ceuta y Melilla (R-002)
  - [x] en Las Rozas y Cangas de Onís salen los mismos pueblos que con las respuestas reales guardadas
  - [x] una lista cortada se descarta y se reintenta (R-005)
  - [x] una versión nueva de la app no vuelve a bajar la lista (R-004)
  - [x] con la lista puesta, dentro de España no sale ninguna consulta de pueblos (R-001)
- [x] Bajarla una vez, después de lo que se mira conduciendo (R-006), y guardarla aparte de las marcas y de la app
- [x] La vista 1, el radar y la búsqueda de sitios usan la lista; sin ella o fuera de España, como hoy
- [x] Las marcas del cuaderno y "Completar con internet" usan la lista
- [x] El log apunta cuánto tarda en buscar (E-004) y cuándo se baja la lista
- [x] El aviso de OpenStreetMap, en el cuaderno y en la página de los logs (R-007)
- [x] Las seis rutas del simulador con los servidores de mapas cortados, a 640×360 (E-001)
- [x] Publicar, con el "sube" de Laureano — v26, 22/12
- [ ] **Parar y validar en el coche**: el mismo viaje sirve para lo pendiente de las specs 001, 002 y 003

## H2 · Los sitios que ver (solo si H1 convence)
- [ ] Medir cuánto ocupan y enseñárselo a Laureano antes de construir
- [ ] Desglosar aquí las tareas
- [ ] **Parar y validar**

## H3 · Gasolineras y salidas (solo si H2 convence)
- [ ] Decidir con Laureano cada cuánto se renuevan las gasolineras
- [ ] Desglosar aquí las tareas; al acabar, quitar el servidor de VK
- [ ] **Parar y validar**

## Cierre (de cada historia)
- [x] (H1) `node --test` en verde (220), con los tests de los invariantes que pueden romperse en silencio
- [x] (H1) `MANTENIMIENTO.md`: cómo se renueva la lista y qué guarda el móvil
- [x] (H1) Una línea en `PENDIENTES.md` y otra en el mapa de `CLAUDE.md` que apunten aquí; `RELEVO.md` al día
- [x] (H1) Borrar los datos bajados para preparar la lista

## Aprendido
- **Los pueblos se pintaban al final de todo**: esperaban a los sitios de los cinco, hasta 90 s con los
  servidores mal. Ahora se avisan en cuanto se saben, y los sitios llegan después.
- **La primera posición llegaba antes que la lista**, aunque ya estuviera en el móvil, y se preguntaba
  a los servidores para nada. Solo se vio en el simulador; ahora la espera (unas milésimas).
- **El límite de 90 s de la búsqueda no se cancelaba nunca** y tenía a los tests minuto y medio
  esperando. Se cancela al terminar.
- **Un sitio con 0 habitantes cuenta como pueblo** («Canto del Pico», en Torrelodones): la regla mira
  si hay dato de población, no cuánto. Pasaba igual con Overpass; no se ha tocado, lo decide Laureano.
- **Sin comprobar**: Overpass puede contestar «todo bien» con una lista vacía y un aviso de error
  dentro. En España ya no afecta a los pueblos; a los sitios y gasolineras, sí (regla 4). Mirarlo en H2.
