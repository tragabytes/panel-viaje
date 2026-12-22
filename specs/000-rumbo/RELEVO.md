# Mensaje de arranque para una sesión nueva

Abre la sesión en `C:\Users\Laureano de Tomas\proyectos\panel-viaje` y pega esto:

---

Seguimos con el panel de viaje, que ahora es un **cuaderno de viaje**. Todo en español, también tu
razonamiento y las descripciones de los comandos.

Lee, por este orden:
1. `CLAUDE.md` (mapa del proyecto y reglas propias).
2. `specs/000-rumbo/vision.md` (qué quiero que sea y en qué orden).
3. `specs/000-rumbo/DECISIONES.md`, sobre todo de D26 en adelante (lo último que se hizo, con la
   revisión en D34, lo que salió de los logs del 18/10 en D40 y los pueblos propios en D42 y D44 y la
   letra grande en D45).
4. `specs/000-rumbo/PENDIENTES.md` (las dos funcionalidades grandes apuntadas y lo que espera decisión).
5. `specs/007-look-and-feel/propuesta.md` (la letra grande de las vistas 1, 2 y 4) y
   `specs/004-vistas-1-y-3/propuesta.md` (la vista 3 con postales).
6. Las specs 001, 002 y 003 con sus `tasks.md`, si vas a tocar el cuaderno, el radar o el paisaje.
7. `MANTENIMIENTO.md` si vas a probar o publicar (y su sección 7 si algo falla en un móvil).

**Estado (22/12, noche).**
- **En la web** (https://tragabytes.github.io/panel-viaje/): la **v27**
  (`v27-2026-12-22-sin-despoblados`), publicada el 22/12. Desde la v26, del mismo día, el panel lleva la
  lista de pueblos de España y no pregunta por ellos a nadie (spec 006, D42); la v27 quita los sitios
  con 0 habitantes (D44).
- **En el ordenador, sin publicar**: la **v28** (`v28-2026-12-22-letra-grande`), con la letra grande en
  la cabecera y las vistas 1, 2 y 4 (spec 007, D45). Se publica cuando yo diga "sube".
- **Las versiones de la v24 a la v27 no se han probado en el coche**: el último viaje con log es el del 18/10 por Las
  Rozas (1,6 km). Desde el 19/10 solo llegó otro a la nube, de una apertura de dos segundos (30/10).
- Desde la v20 las versiones entran solas en el móvil, con el coche parado (D24).
- Los logs de cada viaje se suben solos a un repositorio privado de GitHub que los borra a los 30
  días (spec 005; el borrado, comprobado el 22/12). "Revisa los logs" se hace con
  `python infra/leer-logs.py` (MANTENIMIENTO, sección 8). El móvil que los manda es un Galaxy S21.
- Un móvil con una versión anterior a la v20 necesita una vez la actualización a mano
  (MANTENIMIENTO, sección 4).
- Overpass, el 22/12: `overpass-api.de` da error 502 (saturado) y sus normas desaconsejan usarlo en
  apps; `private.coffee` contesta «todo bien» con una página de error; `maps.mail.ru` (VK), a ratos.
  Los sitios, las gasolineras y las salidas siguen dependiendo de ellos hasta H2 y H3 de la spec 006.
- **Dos problemas abiertos en mis móviles** (no son fallos del panel; MANTENIMIENTO, sección 7): el
  S22 del trabajo con "permiso de ubicación denegado" y el móvil viejo que dice "esta aplicación no
  se puede instalar". **Copia del cuaderno antes de desinstalar nada.**

**Por dónde seguir:**
1. **Prueba en carretera** y leer su log (`python infra/leer-logs.py ultimo`). De los pueblos propios: que no haya
   ninguna consulta de pueblos y cuánto tarda la búsqueda (menos de 50 ms). Y lo que ya estaba
   pendiente: si las vistas 1, 2 y 4 se leen de un vistazo (cuando esté la v28), marcas, «Aquí marcaste», modo noche al anochecer, radar en ciudad y en autovía, paisaje.
   Contestar las preguntas de las specs 002 y 003.
2. Si convence, H2 de la spec 006 (los sitios que ver con lista propia). Antes no.
3. Las dos funcionalidades grandes de `PENDIENTES.md` (nota de voz, horizonte de verdad): spec
   antes de construir.

**Pendiente de mí:**
- Revisar las dos cosas que decidió Claude en la v25 (D40): junto a una ciudad, los caseríos sin
  dato de población cuentan como pequeños, y "junto" es a menos de 6 km.
- Decir si el 70 % del modo noche está bien, después de verlo al anochecer (D29).
- Decir qué móvil irá en el coche (los logs son del Galaxy S21, no del viejo) y si tiene marcas.
- Lo de los dos móviles y las preguntas de las specs 002 y 003 tras verlas en el coche.
- Qué hacer con los ficheros archivados y las carpetas viejas (D11, D12).
