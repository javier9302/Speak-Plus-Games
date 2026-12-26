# Speak Plus Games

Juegos y actividades para profesores de inglés, con la marca de Speak Plus (スピークプラス).
Juegos: **Word Drop**, **City Run**, **Trade Gate**, **Speak Plus City**, **Escape Room**, **Beat the Teacher**, **Catch the Thief**, **Cold Trail**, **Contact Center Chat** (chat de role-play), **Lantern Island**, **Stealth Squad**, **Word Catapult** y **Dress Up Buddy**. El menú los agrupa por tipo de actividad.

## Cómo abrirlo

No necesita instalación ni servidor. Abre `index.html` en el navegador.

**Trade Gate**, **Speak Plus City**, **Catch the Thief** y **Cold Trail** son la excepción: necesitan un servidor local. **Beat the Teacher** necesita su propio servidor Node (ver abajo). Usa Live Server, o ejecuta `python3 -m http.server` en esta carpeta y abre <http://localhost:8000>.

En VS Code también puedes usar la extensión **Live Server** (clic derecho en `index.html` → *Open with Live Server*) para que la página se recargue sola al guardar cambios.

## Estructura

Una carpeta por juego. Cada juego es su propia página; el menú solo enlaza a ellas.

```
Games/
├── index.html              Menú de juegos (una tarjeta por juego)
├── shared/
│   ├── styles.css          Marca, modo oscuro y piezas comunes (botones, configuración, marcador, tarjetas)
│   └── hub.css             Solo el menú: dibujos de las tarjetas
├── word-drop/
│   ├── index.html          Configuración y juego
│   └── word-drop.js        Toda la lógica de Word Drop
├── city-run/
│   ├── index.html          Configuración y juego
│   ├── city-run.js         Toda la lógica de City Run
│   └── city-run.css        Estilos de City Run
├── lantern-island/         Lantern Island: juego con servidor Node, con su propio README
├── trade-gate/             Trade Gate: juego aparte, con su propio README, css/, js/, data/ y tests/
├── escape-room/
│   ├── index.html          Escape Room completo en un solo archivo (para móviles)
│   └── tests/play.mjs      Prueba automática: juega las 10 partidas con dos "móviles"
├── escape-rooms/           Two-Player Escape Rooms: salas de escape por parejas en dos dispositivos, con su propio README y tests/
├── speak-plus-city/        Speak Plus City: juego de tablero con dos ventanas, con su propio README, start.command/start.bat y tests/
├── catch-the-thief/        Catch the Thief: detectives en tablets, con su propio README, data/ (JSON editable) y tests/
├── cold-trail/             Cold Trail: detectives para instituto y universidad (solo texto), con su propio README, data/ y tests/
├── beat-the-teacher/       Beat the Teacher – Bot Chase: quiz en tablets con servidor Node, con su propio README y QUIZ_FORMAT.md
├── word-catapult/          Word Catapult: deletreo y catapultas en tablets con servidor Node, con su propio README
├── contact-center-chat/    Contact Center Chat: role-play escrito con servidor Node, con su propio README
├── dress-up-buddy/         Dress Up Buddy: vestir un personaje e imprimirlo, con su propio README
├── Commands/stealth-squad/ Stealth Squad: sigilo cooperativo con móviles (TypeScript, servidor Node)
├── CLAUDE.md               Contexto del proyecto para Claude Code
└── README.md
```

## Word Drop: reglas

- El profesor escribe las palabras (separadas por `,`, `、` o saltos de línea) y los equipos o alumnos (máximo 8).
- Las palabras se reparten por igual entre los equipos; cada equipo solo ve las suyas.
- Las palabras caen. Si la respuesta es correcta, el profesor toca la palabra: desaparece y el equipo suma 1 punto.
- Si una palabra llega al suelo, el equipo pierde una vida y el turno pasa al siguiente equipo.
- La palabra fallada pasa una sola vez al siguiente equipo como palabra **Bonus**. Si también la falla, se pierde.
- Al final se muestran las palabras que nadie respondió, para dar feedback, y las que se respondieron en el bonus.
- Opciones: vidas (1–5), velocidad (5 niveles), palabras en pantalla a la vez (1–4) y sonido.
- Atajos: `Espacio` empezar / pausar, `Esc` pausar.

La configuración se guarda en el navegador (localStorage).

## City Run: reglas

- Dos equipos o parejas (máximo 4). El **conductor** se sienta de espaldas a la pantalla con el teclado; el **navegador** ve el mapa y da instrucciones en inglés.
- Una tecla es un paso: `↑` avanza una casilla, `←` `→` giran sin moverse.
- Para entrar en un sitio hay que parar en la casilla de su puerta (la marca en la pared), girar hacia el edificio ("It's on your left") y pulsar `↑` ("Go in"). Para salir, dar la vuelta y `↑` otra vez.
- Opción **Monster**: un monstruo pasea por la ciudad y persigue al coche cuando está cerca; hay que buscar otro camino. Si atrapa al coche, +5 s.
- Hay que visitar todas las paradas y después llegar a **B**. Gana el menor tiempo total.
- Penalizaciones: choque +3 s, semáforo en rojo +5 s, letra equivocada +2 s, monstruo +5 s, y el botón del profesor "Not English" +5 s.
- Niveles: Easy (1 parada), Medium (2 paradas y semáforos), Hard (3 paradas, semáforos y una palabra que deletrear en cada puerta).
- Misiones (se eligen en la configuración, o **Mix** para una distinta en cada ronda):
  - **Classic**: visitar las paradas en cualquier orden.
  - **Delivery**: recoger cada paquete y entregarlo, en el orden de la lista.
  - **Taxi**: el destino aparece al recoger al pasajero, y el siguiente pasajero al dejarlo.
  - **Mystery**: las paradas son pistas, no nombres. Puerta equivocada +3 s.
  - **Road works**: se cierran calles a mitad de carrera.
  - **Train crossing**: una vía corta la ciudad. Estar en un cruce cuando pasa el tren +5 s.
  - **Low fuel**: gasolina para pocos pasos de más; si se acaba, termina la carrera.
  - **Quiz doors**: en cada puerta el navegador hace una pregunta y el conductor escribe la respuesta. Necesita teclado.
- Cada equipo juega la misma ciudad en espejo. Cada ronda genera una ciudad nueva.
- En un portátil conviene usar un teclado aparte o extender la pantalla, para que el conductor no vea el mapa.

## Trade Gate

Juego cooperativo para 2 a 4 alumnos en una pantalla. Cada jugador recoge un recurso que no puede usar, así que tienen que encontrarse en una **Trade Gate**, responder una pregunta en inglés y pedir el código al profesor. Reglas, controles, panel del profesor y cómo editar preguntas y niveles: ver `trade-gate/README.md`.

## Speak Plus City

Juego de tablero tipo Monopoly para 2 a 6 alumnos de niveles mezclados: cada acción (comprar, pedir el alquiler, negociar, pujar, pedir un préstamo) es una frase en inglés y el profesor, que hace de banco, la aprueba. El alquiler solo se cobra si el dueño lo pide antes de la siguiente tirada. Dos ventanas en el mismo navegador: el tablero en el proyector y el panel del profesor en el portátil. Opcional: los alumnos se unen con un código QR y juegan con el móvil, donde ven solo su dinero, sus propiedades y su misión. Se arranca con `start.command` (Mac) o `start.bat` (Windows), o en internet con Render (`render.yaml`). Los textos se cambian en `editor.html`, sin tocar código. Ver `speak-plus-city/README.md`.

## Escape Room

Escape room cooperativo para parejas (nivel A2–B1, 14 años o más). Cada alumno usa su propio móvil; los móviles no se conectan entre sí, así que tienen que **hablar en inglés** para compartir las pistas. El jugador A está en la biblioteca y el B en el laboratorio.

- Los dos eligen el mismo **número de partida** (1–10). Cada número cambia todas las respuestas, para que las parejas no se copien.
- 5 puzzles, cada uno con información de los dos: colores de los libros → candado de colores; reloj → caja fuerte; mapa → suelo de 5×5 con baldosas rotas; símbolos → contraseña; y la mitad del código de salida cada uno.
- Respuesta incorrecta: la pantalla tiembla y dice "Try again", sin penalización. Pistas en inglés que se abren 2 minutos después de encontrar cada puzzle. Cronómetro y pantalla final "You escaped!".
- Cada objeto tiene un cuadro **"Say it!"** con frases útiles.
- **Teacher mode** (PIN `2468`, se cambia en `TEACHER_PIN`): todas las respuestas de cada número de partida.
- Un solo archivo, sin servidor; funciona con `file://`, sin internet y en GitHub Pages. Para clase: compartir el enlace de GitHub Pages con un QR.
- Prueba: `node escape-room/tests/play.mjs` (necesita Playwright y Chromium).

## Lantern Island

Aventura cooperativa en pixel art: los alumnos entran desde el móvil con un código QR y mueven su personaje por una isla que se ve en la pantalla de clase. Necesita Node.js y se arranca con `npm start` dentro de `lantern-island/`; su tarjeta del menú abre la versión online. Ver `lantern-island/README.md`.

## Beat the Teacher – Bot Chase

Quiz tipo concurso para niños de 4 a 10 años con tablets: toda la clase es un equipo contra el robot del profesor. Las respuestas correctas dan combustible para huir del robot; si atrapa a alguien, el equipo pierde un corazón, y cada pocas preguntas dispara un láser y todos corren a la zona segura con un joystick en la tablet. Tres páginas: `/host` (profesor), `/screen` (proyector) y `/play` (tablets, con QR o PIN de 4 cifras). El profesor sube un `quiz.json` y las imágenes (se pueden escribir con Claude: ver `beat-the-teacher/QUIZ_FORMAT.md`).

- **En el Mac, con el Wi-Fi de clase**: doble clic en `beat-the-teacher/start.command` (necesita Node.js), o `npm install` y `npm start` dentro de `beat-the-teacher/`. El QR ya usa la IP del portátil.
- **En internet**: servicio `robot-run` de `render.yaml` (plan gratuito, todo en memoria).
- Instrucciones, reglas y pruebas: `beat-the-teacher/README.md`.
