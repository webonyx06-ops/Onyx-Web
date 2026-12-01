# ONYX_UPDATE_PROGRESS.md — Competitive System 6.0

**Última actualización:** 26/11/2026 · **Base:** ONYX-Veto-en-vivo.zip (Netlify Functions + Firestore, Node 22)
**Tests de referencia:** `npm test` → antes 102/102 · ahora 118/118 (16 nuevos: invitaciones, tabla, navidad y web)

## Estado por etapa
| Etapa | Estado |
|---|---|
| 1 Auditoría inicial | Hecha para el flujo de invitaciones (no del proyecto entero) |
| 2 Discord e invitaciones | Hecha en código y probada con Discord simulado. **Sin probar contra Discord real ni desplegada** |
| 3 Bugs críticos, pagos y permisos | Auditoría hecha; 1 endurecimiento aplicado; sin escalada de privilegios encontrada |
| 4 Sistema competitivo | Auditoría de tabla y desempates hecha; **1 bug real corregido** (ver abajo) |
| 5 Fixture y Map Veto | Lógica del servidor revisada sin fallo. **Bug real en la web corregido: el veto en vivo no abría** (ver abajo) |
| 6 Automatizaciones, 7 Perfiles/tienda/economía | Billetera y canjes revisados (transaccionales, con operación idempotente y reglas que impiden canjes de puntos sin pasar por el servidor). Sin fallos encontrados; **no auditadas todas las automatizaciones del bot** |
| 8 Interfaces y rendimiento | **Bug real corregido: panel de operaciones de Discord y vínculo de postulaciones anteriores (staff) no respondían**. Resto sin cambios |
| 9 Evento navideño | **Versión propia reducida** (8 decoraciones), probada en Chromium |
| 10 Verificación final | 116/116 pruebas del repo. Las "97 pruebas" originales no existen en este chat: **no ejecutadas** |

## Causas raíz encontradas (Etapa 2)
1. **Panel de staff:** `public/js/app.js` ocultaba la línea de invitación (y su botón de reintento) si el jugador no estaba aprobado y pagado. El staff no veía ni podía reintentar invitaciones de quienes no pagaron.
2. **Vencimiento sin salida:** la invitación dura 24 h y 1 uso. Al vencer queda en `expired` y solo un reintento manual del staff la renovaba. El jugador no tenía forma de pedir otra.
3. **Mensajes privados cerrados:** el enlace se guardaba, pero el jugador solo lo veía si seguía vigente y no había aviso del motivo.
4. **Límite por IP:** 5 postulaciones por día por IP (`signupLimit`). Con IP compartida (CGNAT, ciber, facultad) se bloqueaba a jugadores reales. Ya hay login de Discord, así que se subió a 30.
5. **Errores silenciosos:** `deliver(...).catch(()=>{})` tras postular, y el resultado de `guilds.join` (OAuth2) solo iba a `console.warn`.
6. **Postulaciones web anteriores (`web_...`) sin ID de Discord:** nunca reciben invitación hasta que un ultra admin las vincula (`bindLegacy`). No se cambió (requiere decisión humana).

No encontré una dependencia directa pago → invitación en el servidor (`deliver`, `submitApplication`). La del punto 1 era solo del panel.

## Cambios hechos
- `netlify/lib/recruit-delivery.mjs`: `reissueInvite` (autoservicio, cooldown 5 min, solo su cuenta, no depende del pago) y `recoverInvites` (simulación por defecto; al confirmar deja los casos en cola y el cron entrega 5 por estado cada 10 min).
- `netlify/functions/recruitment.mjs`: acciones `reinvite` (jugador) y `recoverInvites` (ultra admin, `confirm:true` para ejecutar); `identity` devuelve `inviteState`, `inviteNote`, `canReinvite`; límite por IP 30; errores de invitación al log.
- `netlify/functions/auth-discord.mjs`: cada intento de unión OAuth2 deja un evento `oauthJoin:*` en `invitehistory`.
- `public/postular.html` + `public/js/apply.js`: aviso de estado y botón "Pedir una invitación nueva".
- `public/js/app.js`: el panel muestra y permite reintentar la invitación a todo jugador no rechazado.

## Pendiente / decisiones para el dueño
- **`target_user_ids`** en la creación de la invitación no es un parámetro documentado de Discord (la restricción por usuario usa `target_users_file`, multipart, y requiere Manage Guild). Hoy la invitación es de 1 uso pero **no personal**. No lo toqué: hay que probarlo contra Discord real.
- **Guild fijo** `1550607388267122788` en `community-sync.mjs`: si `DISCORD_GUILD_ID` difiere, todo queda en `config`. Es una protección deliberada; documentado.
- **Recuperación real:** correr primero `recoverInvites` sin `confirm` (simulación), revisar, y recién después con `confirm:true`. No se ejecutó nada contra datos reales.
- Postulaciones `web_` sin Discord: vincular con `bindLegacy`.
- Despliegue: no realizado. Migraciones: ninguna (solo campos nuevos en documentos existentes).

## Etapa 3 — resultado
- Reglas de Firestore (`firestore.rules`): las colecciones de pagos e invitaciones (`recruits`, `recruitjobs`, `paymenthistory`, `receiptuploads`, `invitehistory`) no tienen regla, o sea acceso denegado al cliente; solo escribe el servidor. Correcto.
- Cuentas de staff/capitán solo se crean desde el servidor y solo ultra gestiona cuentas. Sin escalada encontrada.
- Pago y registro ya son estados separados (`status` vs `paymentState`/`paid`). Probado: aceptar no marca pago, verificar exige comprobante enviado.
- **Cambio:** la clave `SETUP_KEY` de instalación se compara ahora sin filtrar por tiempo (`staff.mjs`).
- No verificado: reglas de Firestore reales (no hay emulador sin internet), integridad de la base de producción.

## Etapa 4 — bug corregido
- `netlify/lib/league.mjs` (`standings`): usaba la variable `c2`, que no existe en ese ámbito. Con cualquier serie decidida (2 victorias) `build()` lanzaba `ReferenceError`. Reproducido antes y comprobado después. Lo usa la lógica del servidor (bot, resumen); la web tiene su propia copia, que estaba bien. Pruebas en `tests/tabla-onyx6.test.mjs`.

## Errores de la web corregidos (verificados en Chromium antes y después)
1. `public/js/series-veto.js` usaba `D`, `TM`, `S` y `api`, privados de `app.js`: abrir el veto en vivo daba `ReferenceError: D is not defined`. Ahora `app.js` expone `onyxVetoCtx` y el veto lo usa.
2. `public/js/app.js` cerraba su función principal antes de los últimos manejadores (botón de "Operaciones de Discord" y "Vincular cuenta" de postulaciones `web_`), que usaban `isUltra`, `api`, `esc`, `modal`, `toast`: daban `ReferenceError`. Ahora quedan dentro. Esto afectaba a la Etapa 2 (vincular postulaciones anteriores sin Discord).
Método: análisis de nombres no definidos con el compilador de TypeScript (fuera del repo); tras la corrección solo queda `firebase`, que viene de un script externo. Pruebas: `tests/frontend-onyx6.test.mjs`.

## Etapa 9 — evento navideño (diseño propio, NO las 73 decoraciones originales)
Archivos: `public/js/navidad.mjs`, `public/css/navidad.css`, enganche en `public/index.html`, `tests/navidad.test.mjs`.
8 elementos: luces superiores, nieve (36/64/90 partículas según ancho; se detiene con la pestaña oculta o movimiento reducido), árbol con destellos, regalo animado, calendario de adviento de 24 puertas, cuenta regresiva a Nochebuena, y botón para apagar todo (se recuerda). Se activa solo del 1 de dic al 6 de ene; `?navidad=1` la fuerza para probar y `?navidad=0` la apaga.
Verificado en Chromium (Playwright): se crean los elementos, abre el calendario con 24 puertas y el botón apaga la decoración, sin errores de JavaScript propios. **No hice revisión visual del resultado ni prueba en celular real.**
No implementado: recompensas reales (monedas/premios) del calendario: requieren decisión de economía; hoy es solo visual.

## Etapas 4 a 9: qué falta
El código ya trae puntuación, desempates (`tiebreak.mjs`), fixture, veto con temporizadores (`map-veto.mjs`), mercado, tienda y perfiles. Las "mejoras solicitadas anteriormente" (lista de las 73 decoraciones, las 97 pruebas obligatorias, criterios de desempate y cambios de fixture concretos) **no están en el zip ni en este chat**. Sin esos prompts no puedo saber qué falta, y no voy a inventarlo ni marcar como hecho lo que no se pidió con detalle. Pasame esos prompts (o un resumen) y sigo.

## Próxima acción exacta
Probar a mano en un entorno con Firebase y Discord reales: veto en vivo, panel de operaciones, vínculo de postulaciones anteriores y reenvío de invitaciones. Si hay prompts anteriores con requisitos concretos (73 decoraciones, 97 pruebas), pasarlos.

---
# Christmas & Competitive Update 2026 (27/11/2026)
**Tests:** 125/125 (118 previos + 7 nuevos de `tests/fixture-gen.test.mjs`).

## Auditoría (Etapa 1) — hallazgos
- **Puntuación (Etapa 14):** `public/js/series.js` (`onyxSeries`) ya calcula por serie: 3 al ganador, 1 al perdedor, 0 si está incompleta (1-1) y el tercer partido solo cuenta si va 1-1. Lo usan `league.mjs` (servidor) y `app.js` (web). Ganar un mapa no da puntos. **Pendiente:** `cfg.points` (`otw`/`otl`, prórroga) sigue en la configuración y en columnas VP/DP; no coincide con el reglamento nuevo.
- **Tercer partido (Etapas 16-17):** `tiebreak.mjs` ya lo crea con id determinista (`tb_<hash>`), mismos equipos y fecha, mapa decisivo. Solo lo dispara un capitán del cruce. **Falta:** generación automática al cargar los dos primeros resultados (staff/admin), botón "Crear partido de desempate" y reserva anticipada.
- **Fixture (Etapas 20-23):** existe `roundRobin()` y `/api/fixture` modo `auto` (todas las fechas juntas). **No existía** generación por fecha con validaciones. **Hecho hoy:** `netlify/lib/fixture-gen.mjs` (ver abajo). Falta conectarlo a la API y a la interfaz de Ultra Staff.
- **Equipos:** el código tiene 7 equipos base (logos en `public/assets/logos`) más los que cree el ultra staff. Tus 11 equipos deben estar cargados en la base; no pude verificarlo.
- **Inscripción/Discord (Etapas 2-13):** ya hay OAuth2 (`auth-discord.mjs`), invitaciones y reenvío (`recruit-delivery.mjs`), pagos y comprobantes (`inscripcion-pago.mjs`, `pagar.html`), encuesta (`postular.html`). **No rediseñé** el flujo por pasos con barra de progreso ni la pantalla final.
- **Navidad:** versión reducida de 8 decoraciones (`navidad.mjs`/`navidad.css`). No cubre todas las secciones, ni logo con 11 estrellas, ni panel "Eventos de temporada".

## Hecho hoy
- `netlify/lib/fixture-gen.mjs`: `generateRound` (una fecha, respeta fechas fijadas, verifica por búsqueda que se pueda completar la temporada, informa el motivo si no hay alternativa), `generateSeason`, `validateFixed` (cruces repetidos, dos partidos en una fecha, auto-cruces, descansos repetidos). Con 11 equipos: 11 fechas, 5 cruces, 1 libre, 55 enfrentamientos, 10 por equipo (probado con 5 semillas).
- Probado: generar fecha por fecha, en desorden (5, 2, 9), regenerar una fecha, mensaje cuando no hay alternativa.
- **No conectado todavía** a `/api/fixture` ni a la interfaz; no modifica datos.

## No hecho (sin marcar como terminado)
Etapas 2-13 (rediseño por pasos), 15-19 salvo auditoría, 21-23 (API + UI), 24 (notificaciones nuevas), 25-36 (Navidad completa), 39 (62 pruebas obligatorias: solo están cubiertas las de fixture 37, 38, 39 parcial, 41, 42).

## Hecho (2.º bloque) — Etapas 20-22 parcial
- `fixture-gen.mjs` movido a `public/js/` (la web lo carga como módulo y lo expone en `globalThis.onyxFixtureGen`); `netlify/lib/fixture-gen.mjs` lo reexporta.
- `/api/fixture` acepta `strict: true` (solo modo `auto`, ultra staff): rechaza con 409 cruces repetidos, un equipo dos veces en una fecha y auto-cruces, contra lo ya cargado. Sin datos a medias.
- Panel Ultra Staff, pestaña de partidos: botón **Generar fecha individual** (elegir fecha, día/hora, ver vista previa con logos, "Sortear de nuevo", confirmar). Solo permite fechas sin cruces; no modifica las ya generadas.
- Tests: `tests/fecha-individual.test.mjs` (4). **Suite: 129/129.**
- **No verificado en navegador** (no hay Chromium en este entorno). Solo hay prueba de que el servidor valida y de que el botón y el módulo están enganchados.

## Todavía no hecho del fixture
Generar siguiente fecha (atajo), regenerar una fecha ya guardada, editar cruces a mano en la vista previa, estados Borrador/Publicada/Bloqueada, panel con las 11 fechas, y animación de sorteo.

## Hecho (3.er bloque) — Etapas 16 y 17
- **Ya existía:** si los dos capitanes cargan el resultado y coinciden, el 3.º partido se crea solo (`tiebreak.mjs`).
- **Nuevo:** `netlify/lib/tiebreak-admin.mjs`: `ensureTiebreak` (crea o cancela según el resultado real, idempotente), `syncTiebreaks` (revisa todo; solo staff), `createManualTiebreak` (solo Admin/Ultra; crear ahora o reservar). Mismo id determinista `tb_<hash>`: no puede haber dos terceros partidos por enfrentamiento. Misma fecha, mismos equipos, mapa decisivo previo si existe.
- Reservas en `tiebreakreserves/` (sin regla en Firestore = cliente denegado; no son partidos, no cuentan como jugados). 2-0 → la reserva se cancela; 1-1 → pasa a ser el partido, con su mapa, horario y nota.
- `/api/results`: acciones `syncTiebreaks` y `tiebreakManual`.
- Web: al guardar un resultado desde el panel (staff), se revisa solo si quedó 1-1 y avisa; botón **CREAR PARTIDO DE DESEMPATE** (Admin/Ultra) con mapa, día/hora, observaciones y opción de reservar.
- Tests: `tests/desempate-automatico.test.mjs` (8). **Suite: 137/137.** Cubre 2-0, 1-1, incompleto, no duplicar, reserva cancelada y habilitada, permisos, puntos 3/1.
- **No verificado en navegador** ni contra Firestore real (solo base simulada).

## Limitaciones conocidas
- El tercer partido aparece en fixture y paneles porque ya es un partido normal con `leg: "desempate"`; no revisé una por una las pantallas (capitanes, perfil, calendario).
- Si el staff corrige un resultado ya cargado de 2-0 a 1-1 se crea el desempate; pasar de 1-1 a 2-0 con el 3.º ya creado **no lo cancela** (falta la regla de "revisión administrativa" de la Etapa 18).
- No se notifica a Discord la generación del desempate (Etapa 24).

## Hecho (4.º bloque) — Etapas 18 y 19
- **Puntos centralizados:** `public/js/series.js` define `onyxPoints` (3 / 1). Lo usan la tabla web, la racha acumulada y `league.mjs` (servidor). Ya no hay `3`/`1` sueltos en esos cálculos.
- **Tabla (web y servidor):** columnas Pts, PJ, FG (fechas ganadas), FP (perdidas), MG/MP/DM (mapas), RF/RC/DR (rondas), %V, K, A y Racha. Se quitaron VP/DP de la vista. El cuadro de reglas muestra 3 / 1 / 0.
- **Auditoría histórica (solo lectura):** `netlify/lib/standings-audit.mjs` + `/api/standings-audit` (solo Ultra Staff): compara puntos por mapa (anterior) contra oficiales por enfrentamiento, con posiciones antes/ahora, y detecta series incompletas, 1-1 sin desempate, 2-0 con desempate (si ya se jugó pide revisión administrativa), más de 3 partidos, doble cruce en una fecha y ajustes manuales. No asocia partidos por su cuenta.
- **Respaldo e historial:** acción `backup` guarda foto (equipos, ajustes, resultados sin estadísticas) + vista previa en `standingsaudits/`; `history` lista las revisiones. Botón **Auditar puntos históricos** en el panel de Ultra Staff.
- **Por qué no se reescriben puntos:** la tabla se calcula siempre desde los resultados de cada enfrentamiento, así que al corregir un resultado se recalcula sola. No toqué ONYX Coins ni estadísticas.
- Tests: `tests/auditoria-puntos.test.mjs` (5). **Suite: 142/142.** Sin verificar en navegador ni con datos reales.

## Pendiente de decisión
- Los ajustes manuales de la tabla (`teams.adj`) que usan g/gp/pp/p se siguen multiplicando por `cfg.points` (3/2/1/0). Si había ajustes cargados con el esquema viejo, el audit los marca para revisar; **no los cambié** porque pueden ser sanciones.
- `cfg.points.otw/otl` siguen en la configuración y en el editor de la tabla de Ultra Staff.

## Hecho (5.º bloque) — Etapa 24 parcial y cierre de Etapa 18
- **Bot (`notify.mjs`, cada 10 min):** (1) crea solo el tercer partido si una serie quedó 1-1 y nadie lo creó; (2) un 1-1 con dos partidos ya **no se publica como resultado final** (antes salía "Empate 1-1"); (3) nuevo aviso **"Desempate necesario"** (una vez por enfrentamiento) en el canal de resultados y en el de partidos de cada equipo, con mapa, horario y puntos en juego; (4) el resultado final de la serie muestra **"Puntos de la fecha"** (+3 / +1). Errores del bot no frenan nada (try/catch + registro).
- **Corrección 1-1 → 2-0:** `syncTiebreaks` retira el tercer partido si todavía no tiene resultado; si ya se jugó, no lo anula: lo informa en `review` para revisión administrativa.
- Test viejo `legacy/ida-y-vuelta` actualizado a la regla nueva (cambio de comportamiento a propósito); el simulador `legacy-mock` ahora comparte `matches` entre REST y admin.
- Tests: **143/143**.

## Etapa 24: qué NO está hecho
Avisos de fecha publicada (no existe estado "publicada" todavía), reintentos con cola para errores temporales de Discord, y la revisión de los avisos de postulación, comprobante, ingreso al servidor, pago verificado y aprobación (existen en parte en `recruit-delivery.mjs`, **no los audité**). Los fichajes del servidor oficial los maneja `community-sync.mjs` (el bot de avisos los omite a propósito en ese servidor); los canales 1575215567391039498 y 1575217513476657162 no los toqué.

## Hecho (6.º bloque) — Inscripción, pago, roles y Navidad
**Inscripción / pago (Etapas 2, 5-9, 12-13)**
- **Se invirtió la regla vieja** ("el pago se habilita cuando el staff acepta"): ahora pago y comprobante están disponibles apenas se envía la encuesta (solo se bloquea si la postulación fue rechazada). Cambios en `recruitment.mjs`, `recruit-delivery.mjs` (`saveReceipt`), `inscripcion-pago.mjs`.
- **Estados separados** en `applications.mjs`: *verificar pago* ya no exige aprobación previa; *aprobar* ya no pisa el estado del comprobante. La ficha pública y el mercado de agentes libres (`activatePlayer`) solo se crean cuando la solicitud está **aprobada Y el pago verificado**, en cualquier orden. Un jugador que solo se postuló nunca aparece como libre.
- **Roles** (`community-sync.mjs`): pago verificado → solo "Pago Verificado"; aprobada + pagada → Player, Verificado y rol de equipo. Los roles decorativos no se tocan.
- **Configuración del pago** (`payment-config.mjs`, doc `sys/paymentconfig`): importe, moneda, alias, PayPal, Mercado Pago on/off, instrucciones, condiciones, devolución y contacto. Los valores por defecto son los que ya estaban en el código (3000 ARS, alias, PayPal). La política de devolución arranca **vacía** y solo se muestra si Ultra Staff la carga. Botón "Configurar pago de inscripción" en el panel Ultra.
- **`/pagar`** muestra el texto "APOYÁ EL CRECIMIENTO DE ONYX LEAGUES", importe vigente y solo los métodos activos; botones: pagar con Mercado Pago, copiar alias, copiar datos de transferencia, PayPal, instrucciones, subir comprobante, contactar al staff. Aclara que pagar no garantiza la aprobación.
- **`/postular`**: barra de progreso de 7 pasos calculada con lo que confirma el servidor, estados separados (postulación / pago / Discord / habilitación competitiva), arrastrar y soltar con vista previa y reemplazo, botón permanente "Ingresar al Discord oficial" (usa invitación existente o genera otra) y pantalla final "¡ESTÁS UN PASO MÁS CERCA…!" con animación que aparece solo después de que el backend confirma el comprobante.
- Panel de staff: "Verificar pago" ya no exige aprobar antes; cada ficha muestra pago, Discord, servidor y habilitación por separado.

**Navidad (Etapas 25-36 parcial)**
- `public/js/season-fx.mjs` + `css/season-fx.css`: un solo motor para todas las páginas (index, postular, pagar, 404, setup): nieve en 3 profundidades, partículas doradas, guirnalda con luces progresivas, aurora discreta, escarcha, destellos y escarcha sobre el logo (se superponen al logo original: el archivo y sus 11 estrellas no se tocan), presentación breve una vez por sesión sin bloquear, encabezado "LA TEMPORADA DE LAS LEYENDAS" en la portada, árbol y regalo en SVG (se quitaron los emojis).
- Modos Completo / Equilibrado / Rendimiento / Movimiento reducido / Desactivar (menú "Ambientación", guardado en el dispositivo); respeta `prefers-reduced-motion`; pausa con la pestaña oculta; menos partículas en celular y equipos modestos; calidad adaptativa si bajan los FPS; una sola capa de canvas (se sacó la nieve duplicada de `navidad.mjs`).
- `/api/season-event` + botón **EVENTOS DE TEMPORADA** (Ultra): activar/desactivar, inicio y fin (hora de Buenos Aires; fin por defecto 6/1/2027 23:59), nieve, intensidad, logo, luces, guirnaldas, aurora, partículas, decoración discreta en paneles, previsualizar y **restaurar identidad original**. Al pasar la fecha de fin vuelve sola a la apariencia original.
- Tests: **157/157** (+8 inscripción sin espera, +8 Navidad). **Nada se probó en un navegador real ni contra Discord/Firebase/Mercado Pago reales.**

## Hecho (7.º bloque) — Postulados como jugadores libres (pedido posterior)
- Al enviar la encuesta se crea (o actualiza) la ficha del jugador con sus datos: sin equipo, visible en la lista de libres y en "Jugadores libres" de la portada, **pague o no**. Quedan marcados `competitive:false` ("Postulado · sin habilitar").
- **No se pueden fichar** (`market.mjs` rechaza con 409) hasta que la solicitud esté aprobada **y** el pago verificado; ahí pasan a `competitive:true`. Los jugadores anteriores al sistema (sin ese campo) no se afectan.
- Rechazar oculta al postulado de los libres; volver a postularse lo muestra otra vez. Si ya existe una ficha con ese Riot ID (de otra persona o anterior), la postulación se guarda igual y no se pisa esa ficha.
- Postulados anteriores: botón **"Publicar postulados como jugadores libres"** (Ultra) → `backfillApplicants`, idempotente; no incluye rechazados.
- **No cambia el Discord:** el aviso al canal de jugadores libres (1575217513476657162) sigue saliendo solo para aprobados con pago verificado.
- Dos tests viejos que afirmaban "después de postularse no existe jugador" se actualizaron a la regla nueva. Suite: 164 tests.

## Sigue pendiente (no implementado)
- Etapa 3: la pantalla de vinculación con logos y explicación de seguridad se dejó como estaba; `guilds.join` y el rechazo de un mismo Discord en dos cuentas no se auditaron.
- Etapa 4: la encuesta mantiene los campos actuales (no se rediseñó con selectores de rango/agentes ni guardado de progreso a medio completar).
- Etapa 7: no hay "ver el comprobante subido" para el jugador ni estado "en revisión" distinto del enviado; no se revisó la protección de acceso a los archivos.
- Etapa 10 (correo electrónico) y Etapa 12 (solicitar info adicional, solicitar nuevo comprobante, sincronizar roles manual, contactar jugador) no implementadas.
- Etapas 21-23: faltan "generar siguiente fecha", regenerar una fecha ya guardada, editar a mano, estados Borrador/Publicada/Bloqueada y panel de las 11 fechas.
- Etapa 24: avisos de fecha publicada, cola de reintentos, y auditar los de postulación/comprobante/ingreso.
- Etapas 28, 31-33: la decoración global cubre todas las páginas con la misma capa, pero **no se adaptaron una por una** las tarjetas de fixture, tabla (contadores animados, destellos del podio), perfiles y tienda.
- Etapa 39: de las 62 pruebas obligatorias solo están cubiertas las automáticas de este informe; las manuales (móvil, FPS, Discord real) no se ejecutaron.

## Despliegue
`npm install` + `npm test` (157 tests). Variables ya existentes (Discord, Mercado Pago, roles). No hay migración de datos: las colecciones nuevas son `sys/paymentconfig`, `sys/seasonevent`, `tiebreakreserves/` y `standingsaudits/` (solo servidor). Agregar reglas de Firestore **no hace falta** (acceso solo por Admin SDK). Primero desplegar y recién después activar Navidad desde EVENTOS DE TEMPORADA.
