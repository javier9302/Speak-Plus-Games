# Speak Plus Games — contexto para Claude Code

Hub de juegos para profesores de inglés de Speak Plus, una eikaiwa en Japón. Lo usa el profesor en un portátil con proyector o en una tablet, delante de la clase. El objetivo es publicarlo también en la web de la escuela.

## Stack

- HTML, CSS y JavaScript sin frameworks ni build. Se abre `index.html` directamente.
- Una carpeta por juego (`word-drop/`, `city-run/`, `trade-gate/`, `speak-plus-city/`, `dress-up-buddy/`), cada una con su propio `index.html`. El `index.html` de la raíz es solo el menú y enlaza a cada juego. Lo común está en `shared/`: `styles.css` (marca y piezas de interfaz compartidas) y `hub.css` (solo el menú).
- Fuentes de Google Fonts: Lexend (latín) y Zen Kaku Gothic New (japonés).
- Interfaz en inglés. El contenido de las palabras puede estar en cualquier idioma.

## Marca (respetar siempre)

| Token     | Hex       | Uso                          |
|-----------|-----------|------------------------------|
| Washi     | `#F7F4EE` | Fondo                        |
| Indigo    | `#1F2F5C` | Texto, formas, botón primario|
| Vermilion | `#E8483B` | Acento y el "+" del logo     |
| Sky       | `#9DB4E0` | Detalles secundarios, foco   |

- Logo "Exponente": la palabra `speak` en Lexend Bold minúscula + un "+" bermellón con puntas redondas, girado 12° y elevado como exponente. Está como `<symbol id="plus">` al principio de cada `index.html`. El "+" nunca debe parecer una cruz médica (nada de "+" recto y cuadrado).
- El bermellón no se usa para texto pequeño de cuerpo.
- Todos los colores van como variables CSS en `:root`, con versión para modo oscuro.

## Word Drop: reglas implementadas (`word-drop/word-drop.js`)

- Palabras repartidas por igual entre equipos (`floor(total / equipos)`); cada equipo tiene su propio `deck`. Máximo 8 equipos (`MAX_TEAMS`).
- Turnos: un equipo juega hasta que una palabra toca el suelo → pierde una vida → turno al siguiente equipo vivo con palabras.
- Palabra fallada: pasa una sola vez al inicio del deck del siguiente equipo vivo, marcada como "Bonus" (`G.passed`). Si se falla otra vez, va a `G.failed`.
- Las otras palabras en pantalla cuando hay un fallo vuelven al deck del mismo equipo.
- Fin de partida: queda un solo equipo, o ningún equipo tiene palabras. Gana el último en pie; si todos acaban sus palabras, gana quien tenga más puntos.
- Pantalla final: clasificación, "Nobody answered" (feedback para el profesor) y "Answered on the bonus".
- Estado del juego en el objeto `G`; ajustes del profesor en `S`, guardados en localStorage con la clave `sp-worddrop-v1`.

## City Run: reglas implementadas (`city-run/city-run.js`, `city-run/city-run.css`)

- Juego de hablar por parejas o equipos (máximo 4, `MAX_TEAMS`): el conductor no ve la pantalla y usa el teclado; un solo navegador ve el mapa y da instrucciones en inglés.
- Una tecla = un paso: `↑` avanza una casilla, `←` `→` giran 90° sin moverse. Los controles son relativos al vehículo, nunca al mapa.
- Entrar en un sitio: solo desde la casilla de su puerta (`p.door`, dibujada en el mapa), girar hasta mirar al edificio y pulsar `↑` (`placeAt` + `doorAt`); contra otra pared es un choque; el coche entra (`R.inside`, `R.inDir`) y, si es un sitio de la lista, ahí se completa la parada (o sale la palabra/pregunta). Para salir, dar la vuelta y `↑`. Se puede entrar en cualquier sitio; en Mystery, uno equivocado +3. Entrar y salir cuentan como pasos (y gasolina).
- Ciudad de 13×10 casillas generada al azar (`makeCity`): calles cada 3 casillas, 12 edificios de 2×2, `CLOSED` calles cortadas. Todos los equipos juegan la misma ciudad en espejo (`flip`) para que nadie copie la ruta.
- Objetivo: visitar todas las paradas en cualquier orden y luego llegar a B. Gana el menor tiempo total (suma de rondas).
- Penalizaciones en segundos (`PEN`): choque +3, semáforo en rojo +5, letra equivocada +2, puerta equivocada +3 (Mystery), tren +5, monstruo +5, "Not English" +5 (botón del profesor). Sin vidas ni eliminación.
- Monstruo (opción `S.monster`, se suma a cualquier misión): sale de `den` (la esquina más lejos de A), pasea por las calles acercándose al coche y lo persigue cuando está a `MONSTER.sight` pasos o menos; velocidad por nivel (`beast`, segundos por paso). Si atrapa al coche: +5 y vuelve a su guarida. No se mueve mientras el coche está dentro de un sitio o deletreando.
- Niveles (`LEVELS`): Easy (1 parada), Medium (2 paradas + semáforos), Hard (3 paradas + semáforos + palabra a deletrear en cada puerta).
- Misiones (`MISSIONS`): el nivel marca la dificultad y la misión el tipo de trabajo. El profesor elige una, o "Mix" (una distinta por ronda; Quiz doors solo entra en Hard porque necesita teclado). Todos los equipos juegan la misma misión en cada ronda.
  - Classic: paradas en cualquier orden. Delivery: recoger y entregar en orden (1 paquete en Easy, 2 en el resto). Taxi: 2 pasajeros; el destino aparece al recogerlo y el siguiente pasajero al dejarlo.
  - Mystery: las paradas son pistas (`clue`) y no se marcan en el mapa; puerta equivocada +3. Road works: se cierra una calle a mitad de carrera (`closeStreet`, una por parada del nivel), nunca una puerta pendiente y siempre queda ruta.
  - Train crossing: una calle interior es una vía (`rail`) y B queda al otro lado; estar en un cruce cuando pasa el tren +5. Low fuel: pasos limitados a la ruta más corta (`shortest`) + 30 %; sin gasolina termina la carrera como si se acabara el tiempo.
  - Quiz doors: en cada puerta sale una pregunta (`QUIZ`) y el conductor escribe la respuesta; tras 3 fallos se revela la letra.
- Los objetivos de la carrera están en `R.goals` (tipo `visit`, `pickup` o `drop`); B va aparte (`R.arrived`).
- Si se acaba el tiempo: límite + 30 s por cada cosa pendiente (paradas y B).
- Estado de la partida en `G`, de la carrera actual en `R`; ajustes en `S`, guardados en localStorage con la clave `sp-cityrun-v1`.
- Pendiente (ideas): estrellas por carrera, palabras y preguntas editables por el profesor, peatones.

## Trade Gate (carpeta `trade-gate/`)

- Juego cooperativo en pixel art para 2 a 4 jugadores en una pantalla (teclado o mandos). Es una página aparte, con su propio `index.html`, `css/`, `js/` (módulos ES), `data/` (JSON) y tests (`node tests/run.mjs`). Su documentación completa está en `trade-gate/README.md`.
- Por dentro no se parece a los otros dos (canvas, varios módulos, datos en JSON). En el menú tiene una tarjeta con enlaces al juego y a la hoja del profesor. El juego vuelve al hub con el enlace "← All games" (`#hub-link`), visible solo en el lobby.
- Necesita servidor (carga JSON y módulos): no funciona con `file://`. La tarjeta del hub lo avisa en ese caso.
- Su estética es pixel art con paleta propia dentro del canvas; la marca Speak Plus solo se aplica a la tarjeta del hub.

## Speak Plus City (carpeta `speak-plus-city/`)

- Juego de tablero tipo Monopoly para hablar: 48 casillas en el borde de una cuadrícula de 13×13, 2 a 6 jugadores con nivel Beginner / Intermediate / Advanced. Cada acción se pide con una frase ("Say it!") y el profesor la aprueba. Documentación completa en `speak-plus-city/README.md`.
- Dos páginas en el mismo navegador: `teacher.html` (banco, portátil) y `board.html` (proyector), más `editor.html` (editor de contenido), `phone.html` (móvil del alumno) e `index.html` (inicio). Necesita servidor (módulos ES, `fetch` y `BroadcastChannel`): `start.command`, `start.bat`, `npm start` o servir el hub. Carpeta autónoma: copia los tokens de marca en `css/city.css`, no enlaza `../shared/`.
- Alquiler (`settings.rentRule`, por defecto `'ask'`): caer en una propiedad ajena no cobra nada; el dueño tiene que pedirlo antes de la siguiente tirada (`state.rentDue`, acción `claimRent`), si no, no se paga. `'pay'` es la regla antigua. Las cartas Chance nunca dependen de que otro jugador dé dinero o propiedades: los intercambios son parte del juego.
- Modo móviles (opcional, `settings.phones`): `server/index.js` (Node, `ws` y `qrcode`) sirve las páginas y crea salas con QR, pero no sabe nada del juego: solo pasa mensajes entre la ventana del profesor (`js/phones.js`) y los móviles (`js/phone.js`). El profesor sigue siendo la única fuente de verdad; `state.seats` une cada móvil con su jugador y `checkPhone` en `state.js` hace que un móvil solo actúe como su jugador. Cada móvil recibe su vista de `js/views.js`, que nunca incluye el dinero, las propiedades ni la misión de otros, ni quién es dueño de qué; en modo móviles el tablero también lo oculta. Con móviles (cada uno se apaga en Settings): `playerPay` (pestaña Pay: acción `payPlayer`, el dinero pasa al momento sin el profesor; `payRent`: el visitante paga el alquiler pedido desde su móvil; `state.lastPay` avisa a los dos móviles), `rentAlert` (solo el móvil del dueño recibe `view.rentAlert` cuando alguien cae en su propiedad) y `askSalary` (al pasar Start el sueldo queda en `player.salaryDue`; el alumno lo pide con `askSalary`, que va a `state.requests`, y el profesor paga con `paySalary`). En internet: el servicio `speak-plus-city` de `render.yaml`. Pruebas: `tests/server.mjs`.
- La ventana del profesor es la única fuente de verdad. Toda la lógica está en `js/state.js`: `apply(state, action, ctx)` devuelve un estado nuevo, sin DOM (se prueba en Node con `npm test`). El tablero solo envía acciones de `BOARD_ACTIONS`; el profesor las aplica, guarda en localStorage (`sp-city-state-v1`) tras cada acción y manda el estado (sin log ni notas). Mensajes en `js/sync.js`. Las animaciones son entradas de `state.fx` con id creciente.
- Contenido editable en `data/content.json` (casillas, cartas Chance y Mystery por nivel, misiones, reglas de la ronda, Black Market, retos de Coffee Break, `sayIt` = frases, vocabulario y ejemplos de cada acción, que también son el banco de pistas). `validateContent` en `js/content.js` lo comprueba; el editor guarda una copia en `sp-city-content-v1`. Las casillas se copian al estado al empezar, así que una partida guardada conserva su tablero.
- Tras cambiar reglas o contenido, ejecutar `npm test` dentro de `speak-plus-city/`.

## Lantern Island (carpeta `lantern-island/`)

- Aventura cooperativa con servidor Node (`ws`, `qrcode`) y tres páginas: host (pantalla de clase), phone (mando del alumno) y teacher. La especificación tiene 8 etapas; están hechas la 1 (servidor, lobby con QR, unirse desde el móvil, movimiento en tiempo real, grupos con guardado en archivos) y la 2 (12 habilidades repartidas según el número de jugadores en `data/abilities.json`, tarjeta de rol, y pistas de Look/Read/Listen que solo recibe el móvil del jugador que usa la habilidad; el texto de las pistas nunca se envía al host ni a otros móviles) y la 3 (objetos con estado en `server/things.js`: cofre, puerta con llave, puente roto, roca, objetos e inventario, Give; tablillas que sacan tarjetas según el nivel del grupo, de `data/questions.json` (todas las preguntas en una sola lista para copiar y pegar; `readBank` en `server/cards.js`; `npm run check` la comprueba y cuenta preguntas por tipo y nivel), de los packs y de las que crea el profesor en el panel (`data/cards/`); comprobación de respuestas en `server/cards.js`; las respuestas y códigos solo van a la página del profesor) y la 4 (misiones en `server/missions.js` con plantillas en los packs (`data/scenarios/<pack>/missions/`); panel del profesor con tres pestañas: `live.js` para el control en vivo con los comandos de `server/teacher.js`, `library.js` para el editor de tarjetas con CSV/JSON y subida de audio a `data/media/`, y grupos; pistas en tres pasos, NPC interpretado por el profesor, pausa, rescate; resultado de misión guardado en el grupo) y la 5 (`server/chat.js`: chat profesor→alumnos con enlaces solo http/https, mensajes compartibles bloqueados hasta que el profesor pulsa Unlock, ayudantes Listening/Reading, tarjetas `link` y `courier` con lugares con nombre en el JSON de la zona) y la 6 (`server/monster.js`: monstruo oculto con ira 0-100 y fases wander/chase/shoot, parámetros en `data/monster.json`; roles Seer/Healer/Slayer en `room.roles`, que también puede tener el profesor; la posición del monstruo solo se envía al móvil del Seer y al panel del profesor, nunca al host; no hay game over) y la 7 (zona de playa completa con puerta de código, compuerta, placa de presión y entrega de los faroles al farero; hitos restaurables en `landmarks` del JSON de la zona, guardados en `group.island.landmarks`; `server/solver.js` comprueba que una misión se puede terminar y se usa en `npm run check`, al empezar misión y al barajar habilidades; hojas imprimibles en `public/teacher/sheet.html`). También la 8: adaptador opcional de Supabase en `server/storage/supabase.js` (REST con `fetch`, sin dependencias; tablas en `supabase/schema.sql`; la service key solo vive en el servidor), `server/copy.js` para copiar entre almacenamientos, segunda zona `data/scenarios/forest/zones/forest.json` que se abre con 2 hitos restaurados, sonidos con Web Audio en `public/shared/audio.js`. Tras editar una zona, misión o `abilities.json`, ejecutar `npm run check`. El estado y las instrucciones están en `lantern-island/README.md`.
- Motor + packs de escenarios: todo el contenido está en `data/scenarios/<pack>/` (solo datos: `pack.json`, `zones/`, `missions/`, `cards/`), se recarga sin reiniciar y se comprueba con `npm run check -- <pack>`. Packs: `beach`, `forest`, `harbor` (el ejemplo con todo), `reef` y `city` (Maple City: el ejemplo de las funciones nuevas: códigos de palabras y símbolos, pistas que se combinan, puzzle lógico, puertas con reloj, comerciantes, tiendas con precios, objetos con dibujo propio; ver sección 12 de la guía). Para tareas de contenido, leer solo `lantern-island/docs/SCENARIO_GUIDE.md` y un pack de ejemplo; las instrucciones están en `lantern-island/CLAUDE.md`. Tipos de objeto en `server/kinds/` y de objetivo en `server/goals/`, un archivo cada uno.
- Personajes: al unirse, el alumno elige uno en el móvil: el "Islander" y los originales de `public/shared/heroes.js` (Fox, Robo, Frog, Penguin, dibujados a 16×16). Los 16 personajes de anime y videojuegos son fan art solo para clase y están en `public/shared/heroes-local.js`, que está en `.gitignore`: nunca subirlo al repositorio ni publicarlo. `heroes.js` lo importa si existe y los marca `fanArt`. El servidor solo acepta ids de la lista (`cleanHero(id, config.fanArt)`), y el cambio (`hero {id}`) solo vale fuera de una misión.
- Modo competitivo (`server/match.js`, números en `server/compete-config.js`, efectos en `server/sabotage.js`): una partida (match) son de 1 a 4 salas normales, una por equipo, con el mismo mapa y la misma misión pero estado totalmente separado. Solo `match.js` toca varias salas: lee sus contadores para puntuar y pone `room.effect` en la sala objetivo de un sabotaje (niebla). La pantalla grande nunca recibe el mapa de un equipo en una partida; el profesor ve todos los equipos en la tabla Teams de la pestaña Live. Una partida no se guarda en la isla del grupo. Pruebas: `test/compete.js`.
- El servidor manda en todo (posiciones, y más adelante inventarios, habilidades, monstruo); los clientes solo envían entradas. La lista de mensajes está al principio de `server/rooms.js`.
- No se abre con `file://`: se arranca con `npm start`. Su tarjeta del menú enlaza a la versión online (ver "En internet"). Pruebas: `npm test` (simula host y móviles).
- En internet: Render + Supabase con `render.yaml` en la raíz (región Singapur, `rootDir: lantern-island`, `STORAGE=supabase`); pasos en `lantern-island/docs/RENDER.md`. En modo hosted (`PUBLIC_URL` o `RENDER_EXTERNAL_URL`) el fan art está apagado (`config.fanArt`, `FAN_ART=on|off`): `/shared/heroes-local.js` nunca se sirve y el servidor rechaza sus ids; los personajes originales siguen disponibles. El repositorio puede ser público porque el fan art no está en él.
- Pixel art dibujado en código (`public/shared/pixel.js`), con paleta propia; la marca Speak Plus solo en el lobby y el panel del profesor.

## Dress Up Buddy (carpeta `dress-up-buddy/`)

- App para vestir un personaje (tema "What we wear") para niños de 4 a 10 años; luego se imprime como página para colorear. HTML/CSS/JS sin build, funciona con `file://` y en GitHub Pages (`.nojekyll` en la raíz). Documentación en `dress-up-buddy/README.md`.
- Sin la marca Speak Plus (lo pidió el profesor): ni logo ni texto de la escuela, paleta propia y fuente Fredoka. No enlaza `../shared/`. Solo la tarjeta del hub usa la marca.
- Todo el dibujo es SVG en código: `art/core.js` (colores, modo `color`/`line`), `art/body.js` (cuerpo, pieles, caras, peinados), `art/clothes.js` (prendas, `LAYERS` = orden de capas, frases). Todas las piezas usan el mismo lienzo de 240×380 y el mismo esqueleto para los 3 cuerpos. Cada prenda tiene un `slot` (uno por slot; hat y cap comparten `head`).
- Modo `line` (impresión): rellenos blancos y líneas negras. Las frases usan a/an según el color y nada para plurales (`plural: true`).
- Elegir cuerpo, pelo o cara no habla (lo pidió el profesor). Guardado en localStorage `sp-dressup-v1` con try/catch.
- Tras tocar el dibujo: `node dress-up-buddy/tests/test.mjs` (encaje de cada prenda en los 3 cuerpos, abrigo sobre cada top, a/an, impresión solo contorno) y mirar `tests/sheet.html`.

## Stealth Squad (carpeta `Commands/stealth-squad/`)

- Juego cooperativo de sigilo en pixel art: hasta 6 alumnos con su móvil y el profesor en `/host`. Monorepo TypeScript (`shared/`, `server/` con Colyseus 0.16, `client/` con Phaser + Vite). Instrucciones completas en `Commands/stealth-squad/CLAUDE.md`; el encargo original en `Commands/claude-code-prompt-stealth-squad.md`.
- Necesita servidor y build: `npm install`, `npm run dev` en clase; `npm run build` + `npm start` en producción (un solo puerto sirve juego y página). Su tarjeta del menú enlaza a la versión online (ver "En internet").
- En internet: servicio `stealth-squad` en `render.yaml` (región Singapur, `rootDir: Commands/stealth-squad`, sin variables). Las salas viven en memoria: una sola instancia. Pasos en `Commands/stealth-squad/docs/DEPLOY.md`.

## Escape Room (carpeta `escape-room/`)

- Escape room cooperativo para 2 alumnos (A2–B1), cada uno con su móvil en vertical. Los móviles **no** se conectan: los alumnos tienen que hablar. A = Library, B = Science Lab. Interfaz en inglés sencillo.
- Un solo archivo (`escape-room/index.html`, lo pidió el profesor): HTML/CSS/JS sin servidor, funciona con `file://` y sin internet. Copia los tokens de marca y el `<symbol id="plus">` (no enlaza `../shared/`); con modo oscuro. Los objetos de las salas (libros, reloj, papel, mapa, póster) tienen colores propios; los colores del puzzle 1 (`COLORS`) deben ser nombres fáciles.
- Datos de cada número de partida (1–5) en `GAMES`: orden de colores, hora, número del cajón (= código del armario de A), columna de START y camino (`U/D/L/R`), palabra de 5 letras, mitades del código de salida. `answers(game)` lo calcula todo y lo usan el juego y Teacher mode. El póster de símbolos sale de un generador con semilla (`mulberry32`), igual en los dos móviles.
- Cadena: colores (A→B) abre el cajón (número) · reloj (A→B) abre la caja fuerte (mapa) · mapa (B→A) lleva al botón; el armario de A pide el número de B y da el póster y la 1.ª mitad · símbolos (B describe, A traduce) dan a B la 2.ª mitad · los dos teclean el código completo en su puerta.
- Pisar una baldosa fuera del camino devuelve a START (si no, A podría probar las 25 sin hablar). Pistas: una por puzzle y jugador (`HINTS`), se abren `HINT_DELAY_MS` (2 min) después de ver el puzzle por primera vez.
- Sin `alert/confirm/prompt` (bloqueados en navegadores de apps como LINE): se usan `askConfirm` y modales propios. Estado en `S`, guardado en localStorage con la clave `speakPlusEscape.v1`.
- Tras cambiar datos o lógica: `node escape-room/tests/play.mjs` (juega las 5 partidas como A y B, comprueba pistas, guardado, Teacher mode, modo oscuro y que las respuestas no se repitan entre partidas).

## Beat the Teacher – Robot Run (carpeta `beat-the-teacher/`)

- Quiz cooperativo para niños de 4 a 10 años (algunos no leen) con tablets: toda la clase es un equipo contra el robot del profesor. Node + Express + Socket.io en un solo proceso, sin build. Tres páginas: `/host` (profesor: cargar quiz, ajustes, controles), `/screen` (proyector) y `/play` (tablets, QR o PIN de 4 cifras, nombre o solo un animal de `public/shared/avatars.js`). Documentación en `beat-the-teacher/README.md`; formato del quiz en `beat-the-teacher/QUIZ_FORMAT.md` (lo usa el profesor para pedir quizzes a Claude).
- Nada en disco (Render gratis): quiz e imágenes en memoria por sala. El profesor guarda `{pin, key}` en localStorage (`sp-btt-host-v1`) y recupera su sala; si el servidor se reinicia, la página del profesor vuelve a enviar el quiz sola. Las tablets guardan `{pin, token}` en `sp-btt-player-v1` (con try/catch) y vuelven como el mismo jugador. Ajustes del profesor en `sp-btt-settings-v1`.
- `public/shared/quiz.js` valida el quiz y construye las opciones; lo usan el navegador (panel de validación) y el servidor (comprueba otra vez). Nombres de imagen sin mayúsculas ni carpetas; imágenes no usadas = respuestas incorrectas extra. El navegador reduce las imágenes (600 px, WebP o JPEG) y las envía por POST; se sirven en `/img/<pin>/<hash>` (nunca por su nombre, para no chivar la respuesta). Las tablets nunca reciben `correct` antes de la revelación.
- Motor en `server/game.js` (clase `Room`, sin sockets; fases lobby → ready → question → reveal → event → end). Mini-juegos detrás de una interfaz (`minigames/index.js`): reglas en el servidor (`minigames/robot-run.js`) y dibujo en `public/minigames/robot-run.js`. Para añadir otro (p. ej. Castle Siege): un archivo en cada carpeta y registrarlo en los dos `index.js`.
- Duración (`settings.mode`): `'all'` = cada pregunta una vez, en el orden del JSON; `'timed'` = jugar `settings.minutes` (2–15) minutos: `addDeck()` añade una ronda barajada cada vez que se acaban (nunca la misma pregunta dos veces seguidas; respuestas incorrectas nuevas y la correcta en otro botón que la vez anterior, `lastCorrect`). El reloj (`gameLeft`) corre solo en question/reveal/event y se para con la pausa; al llegar a 0 termina la pregunta en curso y gana el equipo si le queda un corazón.
- Robot Run: combustible por respuesta; el robot solo atrapa avatares cansados (sin combustible), así los corazones dependen de las respuestas. Equilibrio por dificultad en `LEVELS`, comprobado con `node tools/tune-robot.mjs`. Láser cada N preguntas: zona segura y joystick en la tablet.
- Tras cambiar reglas o el formato: `npm test` dentro de `beat-the-teacher/`; la partida completa en Chromium: `npm run test:browser`. En internet: servicio `robot-run` de `render.yaml` (una sola instancia; se llama así porque ya existe en Render otro servicio `beat-the-teacher` con otra app, un juego de pulsadores).

## Knock Vocab (carpeta `knock-vocab/`)

- App de vocabulario del Eiken 5/4 para un alumno de 7 años en un iPad en casa, unos 15 minutos al día. No es un juego de clase: marca Knock (azul `#1E88E5`, azul oscuro `#1565C0`, navy `#003366`, amarillo `#FFD600`, fuente M PLUS Rounded 1c), no Speak Plus, y no tiene tarjeta en el hub. Documentación en `knock-vocab/README.md`.
- Google Sheets es la base de datos y Google Apps Script (ligado a la hoja) sirve la app con HtmlService. El código se sube con clasp (`.clasp.json` es local y está en `.gitignore`; `.clasp.json.example` lleva `htmlExtensions: ["html","csv"]` para que `words_seed.csv` llegue como el archivo `words_seed` que lee `importSeed()`). `.claspignore` deja subir solo los archivos de la app.
- `Code.gs`: `setup()` (añade pestañas y columnas, nunca borra), `importSeed()` (sin duplicar `word_id`), API `apiLogin` / `apiToday` / `apiSync` / `apiParent`. Token = código + HMAC(código|PIN) con un secreto en Script Properties. Leitner en `leitner()`, categorías en `categoryFor()`; pruebas en `Tests.gs` (`runAllTests`).
- Navegador (`js.html`): todos los textos en el diccionario `T` (EN/日本語); respuestas en cola en localStorage (`kv-queue-v1`) y enviadas en orden; sesión del día en `kv-session-v1`. Botones de respuesta con texto oscuro (el blanco no llega a 4,5:1 sobre verde y coral). Sin `alert/confirm`.
- Tras cambiar la lógica: `node knock-vocab/tests/local-test.mjs` (hoja falsa) y `node knock-vocab/tests/browser-test.mjs` (sesión completa en Chromium).

## En internet (`render.yaml`, `shared/online.js`)

- Un solo blueprint de Render (`render.yaml`) con cinco servicios: `speak-plus-games` (sitio estático con el hub y todos los juegos de páginas sueltas, nunca duerme) y los cuatro juegos con servidor (`lantern-island`, `speak-plus-city`, `stealth-squad`, `robot-run` = Beat the Teacher). Un juego nuevo con servidor = una entrada más en el mismo archivo.
- Las direcciones de Render de los juegos con servidor van en `shared/online.js` (`window.SP_ONLINE`). Las tarjetas del hub usan `data-online` + `data-path` para los botones (ocultos si la dirección está vacía) y `data-offline` para el aviso "Not online yet". Lantern Island y Stealth Squad tienen tarjeta solo con estos botones; Speak Plus City añade "Play with phones" y Beat the Teacher "Play online" (su página de inicio también recuerda una dirección en localStorage).

## Al añadir juegos nuevos

- Crear una carpeta en minúsculas con guiones (`mi-juego/`) con su `index.html`, su JS y su CSS. Enlazar `../shared/styles.css` y copiar la cabecera (fuentes y `<symbol id="plus">`) de `word-drop/index.html`.
- Añadir una tarjeta en la sección `#view-hub` del `index.html` de la raíz, con un enlace a `mi-juego/index.html`; el dibujo de la tarjeta va en `shared/hub.css`.
- En el juego, "← All games" vuelve a `../index.html` (en Word Drop y City Run lo hace `show('hub')`).
- Mantener la misma marca, botones grandes (mínimo 44 px) y que funcione con ratón y con táctil.
