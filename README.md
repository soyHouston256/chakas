# CHANKAS · Camino de resistencia

Primera versión web jugable basada en `data.txt`. Juego de acción lateral original, inspirado libremente en la resistencia andina de 1536. Anku, el protagonista chanka, su llama, Illari, el capitán y la capitana de Amaybamba son ficticios; Manco Inca y Hernando Pizarro existieron. No es una reconstrucción histórica: la biblia narrativa, las fuentes y lo inventado están en [docs/HISTORIA.md](docs/HISTORIA.md).

## Jugar

Abre `index.html` directamente en tu navegador. No requiere instalación ni conexión. También puedes ejecutar `npm run dev` y visitar http://localhost:5173.

- A/D o flechas: caminar; Espacio, W o arriba: saltar.
- J: huaraca; K: piedra incendiaria (5 por partida); L: boleadora.
  Desde lo alto (en pleno salto o sobre una terraza) la piedra cae en arco hacia el enemigo
  visible más cercano de abajo; desde el suelo sigue recta.
- H (o el botón «Llama» en móvil): la llama escupe al enemigo visible más cercano (hasta 240 px).
  Tiene 3 escupitajos propios, recupera uno cada 6 s de juego, hace 1 de daño y aturde 0,5 s.
- E cerca de una apacheta: llenar la manta (24 piedras). E junto a la llama: +8 piedras de sus
  alforjas (5 cargas, que se reponen en cada apacheta nueva).
- P o Esc: pausa (menú con inventario). Enter / flechas en el título, la pausa y el mapa.
  Con ratón, barra de controles debajo del juego; cada botón muestra su tecla en la esquina.
- Móvil (en horizontal): cruceta a la izquierda; SALTAR y LANZAR a la derecha; encima, el arma
  (tocar = siguiente arma), la llama y Recargar cuando sirve. Los mandos ocupan la franja inferior y
  los márgenes, nunca la zona de combate; translúcidos y sin zoom.
- Conversaciones al empezar la etapa y ante el jefe: la acción se detiene y cada frase espera a Enter o
  a un toque; X o «Omitir» se saltan la conversación entera. El tiempo de lectura no cuenta, y el jefe
  ya presentado no repite su charla al reintentar. En pleno combate las frases pasan solas.
- Derrota al capitán al final para ganar. Si pierdes tus seis corazones, puedes reiniciar.
- Etapa II, Ollantaytambo (enero de 1537): se abre al ganar la primera. Hernando Pizarro ataca a
  caballo: se encabrita y embiste por el suelo (sube a los andenes para esquivarlo) y alcanza con la
  lanza hacia delante y hacia arriba. A media vida Manco Inca abre los canales, el llano se anega y
  el caballo ya no puede cargar. Al vencerlo se retira de noche, como en la historia. Esta etapa no
  cuenta para la clasificación.
- Etapa III, La Convención (1537): se abre al ganar la segunda, también si la ganaste antes de que
  existiera. Hay que cruzar cuatro cañones: los tramos de soga se hunden con el peso y caer al río
  cuesta un corazón y devuelve a la orilla. Los honderos marcan en el suelo dónde caerá su piedra;
  los guardianes paran con la rodela las piedras de frente (salta y lanza desde arriba, usa fuego o
  la llama, o espera a que ataquen). La capitana de Amaybamba golpea el puente y manda ondas que se
  saltan. Al final baja la lanza y la gente cruza. Tampoco cuenta para la clasificación.
- Etapa IV, Vilcabamba (hacia 1539): se abre al ganar la tercera, también si la ganaste antes de que
  existiera. Aquí no se cruza: se defiende. Los antorcheros van a quemar los techos de cuatro casas;
  el fuego se apaga pisándolo (salta al techo) o con un escupitajo de la llama, y una piedra derriba
  la antorcha en el aire. Cada casa a salvo da quipu y un corazón; si se queman dos, cae el refugio y
  vuelves a la última apacheta. Los ojeadores esperan en las matas y las sacuden antes de saltar. El
  artillero alterna balas rasas (se saltan) y ollas de fuego (marcan dónde caen). Tampoco cuenta para
  la clasificación.
- Etapa V, El Callao (toda ficción): se abre al ganar la cuarta, también si la ganaste antes de que
  existiera. Una piedra que cruza una fogata se enciende y busca la almenara que tenga delante; cada
  almenara llama a un pueblo antes rival, que abre la estacada. Los aguadores apagan la fogata un rato
  y los toneleros hacen rodar pólvora (se salta o se vuela con fuego). El armador pelea en tres tramos:
  entre uno y otro sube a un galeón y hay que prenderle la vela a través de la fogata del muelle. El
  final tiene tres partes (escena, quipu y créditos); Enter o un toque pasan a la frase siguiente y X a
  la parte siguiente. Después,
  el mapa deja repetir cualquier etapa. Tampoco cuenta para la clasificación.

La llama sigue al protagonista y escupe cuando se lo ordenas; los enemigos escupidos se limpian la cara indignados y el capitán tiene su propia reacción. Si llegas al capitán sin haberla usado, la llama escupe una vez por su cuenta y te enseña la tecla (solo una vez por partida). Los enemigos tienen roles de aproximación, tiro y patrulla. No hay sangre. Activa el sonido con el botón superior.

## Despliegue

Imagen Docker lista para producción (nginx sin privilegios, cabeceras de seguridad y CSP
estricta, `/healthz`). Prueba local: `npm run docker:build && npm run docker:run` y abre
http://localhost:8080. Guía completa (Fly.io, Render/Railway, VPS con Caddy e itch.io con
`npm run package:itch`): [DEPLOY.md](DEPLOY.md).

## Competencia y modalidades

Elige **Chasqui**, **Inka** o **Pachacútec** antes de empezar. Sacsayhuamán tiene un recorrido 35 % más largo, nuevos encuentros y una terraza opcional. Gana XP, cinco rangos y seis insignias; compite en clasificaciones semanal y general separadas por modalidad.

Para activar perfiles y leaderboard con MongoDB:

```sh
docker compose -f docker-compose.online.yml up --build -d
```

Abre http://localhost:8080. Puedes configurar tu instancia con `MONGODB_URI` en `.env` (ver `.env.example`). Sin API el juego conserva progreso local y funciona sin clasificación. Reglas, arquitectura, pruebas y límites: [docs/COMPETENCIA.md](docs/COMPETENCIA.md).

## Verificación del juego

`npm run check` comprueba sintaxis. `npm test` verifica munición, recarga, salto, pausa, derrota y victoria con un entorno DOM simulado. Recorre además las cinco etapas enteras solo con teclas en las tres modalidades, y la campaña completa desde cero (`tests/recorrido-*.cjs`, en paralelo). Las pruebas también cubren sesión inicial, progreso local, reintentos y reglas del leaderboard. La integración real con MongoDB se ejecuta con `TEST_MONGODB_URI` y siempre en la CI; el balance con jugadores reales queda pendiente.

## Alcance

Campaña completa de cinco etapas (Sacsayhuamán, Ollantaytambo, La Convención, Vilcabamba y El Callao) con final y créditos, nueve tipos de enemigo, cinco jefes, una compañera, munición limitada, recargas, ataque normal e incendiario, boleadoras, sprites animados, puntaje, pausa y reinicio. Arte geométrico original en Canvas y efectos sintetizados. El cliente funciona sin dependencias externas; la API opcional utiliza el driver de MongoDB.

Pendiente: música, accesibilidad ampliada, rescates y validación histórica con bibliografía primaria. El balance inicial requiere playtesting; esta es una base funcional, no una versión comercial terminada.

## Interfaz

`ui.js` pinta la interfaz HTML del diseño «Chankas · Interfaz v2» (HUD sobre el canvas, barra de
ruta, título, pausa e inventario, panel «Las cinco cuerdas» del mapa). `game.js` sigue siendo la
fuente de verdad: expone `uiView()` (modelo de vista puro) y `uiAction()`; `ui.js` solo escribe en
el DOM cuando un valor cambia. Sin `ui.js`, el juego vuelve al HUD dibujado en el canvas. Los
tokens de color y tipografía (Jersey 10, Pixelify Sans, Atkinson Hyperlegible) están en `style.css`.

Coordinación y decisiones: `docs/COORDINACION.md`.
