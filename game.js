"use strict";
const canvas = document.querySelector("canvas"),
  ctx = canvas.getContext("2d");
const overlay = document.querySelector("#overlay"),
  keys = new Set();
let state = "menu",
  last = 0,
  world,
  player,
  shots,
  enemies,
  particles,
  cam = 0,
  score = 0,
  sound = false,
  audio,
  fx = [],
  renderT = 0,
  llamaS = { anim: "idle", animT: 0, face: 1, prev: 20 };
// Arte opcional (art/sprites.js y art/background.js). Si falta, se usan los rectángulos.
const SP = window.ChankasSprites || null,
  BG = window.ChankasBackground || null,
  MAP = window.ChankasMap || null;
// Interfaz HTML (ui.js): HUD, título, pausa y panel del mapa. Sin ella, el HUD se dibuja en el canvas.
const UI = window.ChankasUI && window.ChankasUI.ready ? window.ChankasUI : null;
// Ficha de cada tipo de enemigo (e.type = índice). Para añadir uno basta con su ficha y su sprite:
//   kind: sprite; w, h, hurtPad: cuerpo y franja extra que recibe impactos; attack: animación de ataque
//   update(e, dir, dt, touching): comportamiento; draw(e): avisos sobre el sprite
//   face: [dx, dy] de la cara; say, huff, bar: altura del globo, del enfado y de la barra de vida
//   shadow: radio de la sombra; fall: animación al caer; modes: sus ataques usan e.mode
//   boss, half(e): al bajar a media vida; outro(o, e, dt, t): su escena final
//   yields: no sale volando, se retira andando; blocks(e, s): para la piedra s sin recibir daño
//   hp: vida (3 si no se dice); hidden(e): oculto, ni se dibuja ni hiere al tocarlo
//   floor(e), cap(e): vida de la que no baja y a la que vuelve al reaparecer el héroe (jefe por tramos)
const FOES = [
  { kind: "perro", attack: "lunge", w: 44, h: 26, hurtPad: 22, face: [16, 6], say: 52, huff: 14, update: updateDog },
  { kind: "arcabucero", attack: "fire", update: updateArcabucero },
  { kind: "piquero", attack: "thrust", update: updatePiquero, draw: drawPikeGlint },
  // Jefe de la etapa I: el capitán. Su caída es la escena por defecto de updateOutro().
  { kind: "capitan", attack: "shoot", boss: true, face: [10, 22], say: 118, huff: 10, bar: 20, shadow: 42, fall: "defeated",
    spatLine: "¡Maldita llama!", update: updateCapitan, draw: drawTelegraph },
  // Jefe de la etapa II: Hernando Pizarro a caballo.
  { kind: "jinete", attack: "thrust", boss: true, modes: true, face: [2, -40], say: 168, huff: 66, bar: 82, shadow: 60, fall: "hurt",
    spatLine: "¡Maldita llama!", update: updateJinete, draw: drawRiderTelegraph, half: startFlood, outro: retreatStep },
  // Etapa III: chachapoyas de Amaybamba. Al perder no caen: bajan las armas y se retiran.
  { kind: "hondero", h: 52, attack: "throw", yields: true, update: updateHondero },
  { kind: "guardian", w: 32, h: 52, attack: "thrust", yields: true, blocks: guardianBlocks, update: updateGuardian, draw: drawGuardianGlint },
  { kind: "capitana", w: 34, h: 58, attack: "thrust", boss: true, modes: true, stops: true, face: [4, 8], say: 112, huff: 30, bar: 40, shadow: 24, fall: "hurt",
    spatLine: "¡Esa llama!", update: updateCapitana, draw: drawCapitanaTelegraph, half: capitanaHalf, outro: yieldStep },
  // Etapa IV: la expedición que entra a quemar el refugio de Vilcabamba.
  { kind: "antorchero", h: 50, hp: 2, attack: "throw", update: updateAntorchero },
  { kind: "ojeador", attack: "leap", hidden: scoutHidden, update: updateOjeador },
  { kind: "artillero", w: 34, h: 52, attack: "fire", boss: true, modes: true, stops: true, face: [4, 6], say: 104, huff: 30, bar: 42, shadow: 24, fall: "hurt",
    spatLine: "¡Mi pólvora!", update: updateArtillero, draw: drawArtillero, half: artilleroHalf, outro: stayOrGo },
  // Etapa V: la gente del puerto y quien pagó todas las expediciones.
  { kind: "aguador", hp: 2, attack: "throw", update: updateAguador },
  { kind: "tonelero", h: 50, attack: "throw", update: updateTonelero },
  { kind: "armador", w: 34, h: 54, attack: "lunge", boss: true, modes: true, stops: true, face: [4, 8], say: 106, huff: 30, bar: 40, shadow: 24, fall: "hurt",
    spatLine: "¡Eso es terciopelo!", update: updateArmador, draw: drawArmador, floor: armadorFloor, cap: armadorCap, outro: farewell },
].map((f) => ({ w: 30, h: 48, hurtPad: 0, face: [4, 10], say: 78, huff: 34, bar: 20, fall: "hit", ...f }));
function isBoss(e) {
  return !!e && !!FOES[e.type].boss;
}
const SPR = { facing: 1, fill: 1, flash: false, alpha: 1, rotation: 0, active: false, outline: null, w: 0, h: 0 };
// El borde oscuro del propio sprite integra al guerrero con el escenario.
const HERO_RIM = null;
// Etapas jugables. Cada una aporta su recorrido, su jefe y sus textos; el resto del juego lee
// siempre STAGE_CONFIG (la etapa cargada con loadStage).
const STAGES = {};
STAGES.sacsayhuaman = {
  id: "sacsayhuaman", length: 5670, bossX: 5350, ranked: true,
  boss: { type: 3, w: 72, h: 96, hp: 32 },
  bossTitle: "CAPITÁN DE LA EXPEDICIÓN",
  optionalLabel: "TERRAZA SECRETA",
  optionalTip: "¡Terraza descubierta! +300 quipu y una piedra de fuego",
  winText: " puntos. Muchos salieron por ese paso antes de que cayera Sacsayhuamán. Manco Inca te llama a Ollantaytambo.",
  piles: [180, 850, 1600, 2450, 3200, 4000, 4700, 5100],
  enemies: [620, 980, 1360, 1750, 2150, 2600, 2940, 3300, 3660, 4020, 4440, 4760],
  platforms: [
    { x: 580, y: 350, w: 180 }, { x: 1250, y: 340, w: 200 },
    { x: 2100, y: 345, w: 180 }, { x: 2820, y: 330, w: 220 },
    { x: 3500, y: 350, w: 220 }, { x: 3660, y: 270, w: 220 },
    { x: 4310, y: 345, w: 190 }, { x: 4750, y: 340, w: 180 },
  ],
  optional: { x: 3750, y: 238, w: 28, h: 28 },
};
// Etapa II. Ollantaytambo, hacia enero de 1537: Hernando Pizarro sube por el valle con unos
// 70 jinetes, 30 infantes y miles de aliados indígenas; desde los andenes llueven flechas,
// hondas y piedras, y Manco Inca hace desviar el agua para inundar la llanura.
// Los andenes se escalonan (350 → 280 → 210) y en la arena dos andenes bajos sirven de
// refugio contra las cargas del caballo.
STAGES.ollantaytambo = {
  id: "ollantaytambo", length: 6500, bossX: 6150, ranked: false,
  boss: { type: 4, w: 104, h: 88, hp: 36, hurtPad: 52 },
  bossTitle: "HERNANDO PIZARRO",
  optionalLabel: "QOLLQA SECRETA",
  optionalTip: "¡Qollqa descubierta! +300 quipu y una piedra de fuego",
  winText: " puntos. Hernando Pizarro se retira. Manco Inca te pide que lo sirvas; tú eliges caminar a su lado. Falta poner a salvo a su gente, valle abajo.",
  piles: [180, 900, 1700, 2500, 3300, 4100, 4900, 5500],
  enemies: [640, 1020, 1400, 1820, 2200, 2620, 2980, 3420, 3780, 4200, 4560, 4840, 5200],
  platforms: [
    { x: 560, y: 350, w: 200 }, { x: 1150, y: 345, w: 220 },
    { x: 1900, y: 350, w: 220 }, { x: 2050, y: 280, w: 180 },
    { x: 2700, y: 350, w: 260 }, { x: 2860, y: 280, w: 220 }, { x: 3020, y: 210, w: 180 },
    { x: 3640, y: 345, w: 200 }, { x: 4300, y: 350, w: 220 }, { x: 4460, y: 280, w: 180 },
    { x: 5020, y: 345, w: 200 },
    { x: 5760, y: 350, w: 150 }, { x: 6090, y: 350, w: 150 },
  ],
  optional: { x: 3100, y: 168, w: 28, h: 28 },
};
// Etapa III. La Convención, 1537: Manco se retira por Amaybamba hacia Vitcos y se lleva a la
// gente del valle. Los chachapoyas, traídos allí a la fuerza por los incas, le cierran el puente
// de Chuquichaca, que se apoya en una gran roca en medio del río.
//   gaps: cañones sin suelo {x, w}; caer al río cuesta un corazón y devuelve a la orilla.
//   rope: tramo colgante; baja mientras alguien lo pisa y vuelve a subir al soltarlo.
//   deck: x desde la que el suelo es el tablero del puente (la arena).
STAGES.laconvencion = {
  id: "laconvencion", length: 6500, bossX: 6050, ranked: false,
  boss: { type: 7, w: 34, h: 58, hp: 48, hurtPad: 10 },
  bossTitle: "CAPITANA DE AMAYBAMBA",
  optionalLabel: "ATADO ESCONDIDO",
  optionalTip: "¡Atado descubierto! +300 quipu y una piedra de fuego",
  winTitle: "¡La gente cruzó!",
  cheer: "¡A SALVO!",
  outroEnd: 9.4,
  winText: " puntos. La capitana baja la lanza: quien quiera volver a Amaybamba volverá con ella, y los demás cruzan. Anudas la tercera cuerda: enfrente también había un pueblo con motivos.",
  piles: [180, 960, 1900, 2470, 3660, 4390, 5230],
  enemies: [
    [800, 5], [1010, 6], [1560, 6], [1780, 5], [2620, 5], [2800, 6], [2960, 5],
    [3720, 5], [3940, 1], [4120, 6], [4320, 1], [5340, 5],
  ],
  gaps: [{ x: 1160, w: 140 }, { x: 2060, w: 330 }, { x: 3060, w: 520 }, { x: 4460, w: 680 }],
  deck: 5380,
  waiting: [["illari", 5150], ["anciano", 5190], ["madre", 5272]],
  platforms: [
    { x: 560, y: 350, w: 160 }, { x: 1420, y: 350, w: 200 },
    { x: 2145, y: 440, w: 160, rope: true },
    { x: 2740, y: 350, w: 180 },
    { x: 3130, y: 440, w: 150, rope: true }, { x: 3350, y: 440, w: 150, rope: true },
    { x: 3800, y: 350, w: 200 }, { x: 3960, y: 280, w: 180 }, { x: 4110, y: 210, w: 160 },
    // Hueco + tramo ≥ 188 px, lo que avanza un salto a fondo: saltar en carrera nunca se pasa.
    { x: 4508, y: 440, w: 145, rope: true }, { x: 4708, y: 440, w: 135, rope: true },
    { x: 4898, y: 440, w: 135, rope: true },
  ],
  optional: { x: 4180, y: 168, w: 28, h: 28 },
};
// Etapa IV. Vilcabamba, hacia 1539: una expedición entra a quemar el refugio de Manco casa por casa.
// La expedición es histórica; las casas, los personajes y el combate son inventados.
//   houses: casas con techo de ichu {x, w, raid}. Al acercarse el héroe llega su asalto:
//     raid = [segundo, lado (-1 izquierda, 1 derecha), tipo de enemigo]. late: lo llama el jefe.
//     lit: al llegar ya arde un poco (la primera enseña a apagar el techo).
//   outroEnd: duración de la escena final (se puede omitir).
STAGES.vilcabamba = {
  id: "vilcabamba", length: 5900, bossX: 5480, ranked: false,
  boss: { type: 10, w: 34, h: 52, hp: 44, hurtPad: 12 },
  bossTitle: "ARTILLERO DE LA EXPEDICIÓN",
  optionalLabel: "QERO ESCONDIDO",
  optionalTip: "¡Qero descubierto! +300 quipu y una piedra de fuego",
  winTitle: "¡El refugio resiste!",
  cheer: "¡RESISTE!",
  outroEnd: 26,
  winText: " puntos. Illari te ofrece quedarte. Anco Huallu eligió la selva; tú anudas la cuarta cuerda y eliges volver. El camino baja ahora hacia el mar.",
  piles: [180, 880, 2060, 3260, 4500],
  enemies: [[690, 9], [1640, 9], [1800, 1], [2720, 0], [2840, 9], [3000, 2], [3960, 9], [4080, 1], [4340, 2]],
  houses: [
    { x: 1180, w: 190, lit: 0.35, raid: [[0, 1, 8], [3.5, 1, 8], [8, -1, 8]] },
    { x: 2360, w: 190, raid: [[0, 1, 8], [0.2, -1, 8], [1, 1, 8], [6, -1, 8], [6.4, 1, 8], [9, 1, 0]] },
    { x: 3560, w: 210, raid: [[0, -1, 8], [0.2, 1, 8], [1, -1, 8], [5, 1, 1], [8, -1, 8], [8.4, 1, 8], [9.2, 1, 8]] },
    { x: 4740, w: 210, late: true, raid: [[0, 1, 8], [1.2, -1, 8]] },
  ],
  platforms: [
    { x: 640, y: 350, w: 160 }, { x: 1700, y: 350, w: 180 }, { x: 2860, y: 350, w: 170 },
    { x: 4010, y: 350, w: 180 }, { x: 4150, y: 275, w: 160 },
  ],
  optional: { x: 4215, y: 237, w: 28, h: 28 },
};
// Etapa V. El Callao, final de la campaña. Todo es ficción: ni la marcha, ni los galeones, ni el armador.
//   fires: fogatas {x, base (suelo si falta), lift: [y, y] y every si una cabria la sube y la baja}.
//   signals: almenaras {x, y (cesta), gate (estacada que abren), ally: quién acude}.
//   ships: galeones {x, w, name, bite: cuánto quema cada piedra encendida}. camp: donde esperan los aliados.
//   chapters: segundos en que la escena final pasa al quipu y a los créditos (cada parte se omite aparte).
STAGES.callao = {
  id: "callao", length: 7500, bossX: 7080, ranked: false, deck: 6120, camp: 6150,
  boss: { type: 13, w: 34, h: 54, hp: 72, hurtPad: 10 },
  bossTitle: "ARMADOR DE LOS GALEONES",
  optionalLabel: "CONCHA DE MULLU",
  optionalTip: "¡Concha de mullu! +300 quipu y una piedra de fuego",
  winTitle: "¡Campaña completa!",
  cheer: "¡SE HUNDEN!",
  outroEnd: 66, chapters: [27, 44],
  winText: " puntos. Anudaste las cinco cuerdas del quipu y vuelves a Andahuaylas. Rivales ayer, aliados hoy. En el mapa puedes repetir cualquier etapa.",
  piles: [180, 1220, 2240, 2960, 4060, 5060, 6000],
  enemies: [
    [760, 1], [1060, 12], [1700, 11],
    [2580, 0], [2740, 12], [2860, 2], [3420, 11], [3560, 1],
    [4660, 2], [4840, 12], [4960, 1], [5400, 11],
  ],
  fires: [{ x: 1500 }, { x: 3240, base: 350 }, { x: 4460 }, { x: 5220, lift: [440, 332], every: 5 }, { x: 6570 }],
  signals: [
    { x: 1820, y: 300, gate: 2060, ally: "illari" },
    { x: 3660, y: 236, gate: 3900, ally: "capitana" },
    { x: 5580, y: 250, gate: 5800, ally: "joven" },
  ],
  ships: [{ x: 6630, w: 266, name: "La Codiciosa", bite: 0.34 }, { x: 6916, w: 276, name: "San Avaricio", bite: 0.25 }],
  platforms: [
    { x: 560, y: 350, w: 150 }, { x: 2380, y: 350, w: 160 }, { x: 3050, y: 350, w: 240 },
    { x: 4560, y: 350, w: 170 }, { x: 4700, y: 275, w: 150 },
  ],
  optional: { x: 4760, y: 237, w: 28, h: 28 },
};
const STAGE_ORDER = ["sacsayhuaman", "ollantaytambo", "laconvencion", "vilcabamba", "callao"];
let STAGE_CONFIG = STAGES.sacsayhuaman;
const DIFFICULTIES = {
  chasqui: { name: "Chasqui", speed: 0.8, attacks: 0.8, projectiles: 0.85, fire: 7, refill: 10 },
  inka: { name: "Inka", speed: 1, attacks: 1, projectiles: 1, fire: 5, refill: 8 },
  pachacutec: { name: "Pachacútec", speed: 1.2, attacks: 1.25, projectiles: 1.15, fire: 3, refill: 6 },
};
const COMPETITION = window.ChankasCompetition || null;
let difficultyId = "inka", difficulty = DIFFICULTIES.inka;
const BG_OPTS = { width: 960, height: 540, levelLength: STAGE_CONFIG.length, stage: STAGE_CONFIG.id };
const W = 960,
  H = 540,
  GROUND = 440;
let END = STAGE_CONFIG.length;
const MAX_HP = 6,
  MAX_AMMO = 24,
  MAX_BOLA = 3,
  HUD_HEARTS = 6; // corazones dibujados como máximo; si hay más se muestra «♥×N»
// Disparo enemigo: solo con el tirador visible (margen interior) y a distancia de cámara.
const FIRE_MARGIN = 12,
  FIRE_RANGE = 620;
// Jefe: preparación visible antes de cada disparo y patrones alternos (nunca alto+bajo a la vez).
const BOSS_WIND = 0.55,
  BOSS_WIND_P2 = 0.42,
  BOSS_PATTERN = ["low", "high", "low", "high", "low", "low"];
// Respawn en la apacheta: munición mínima garantizada e invulnerabilidad breve.
const RESPAWN_AMMO = 12,
  RESPAWN_FIRE = 2,
  RESPAWN_BOLA = 1,
  RESPAWN_INV = 2.2;
// Alforjas de la llama: E junto a ella (lejos de una apacheta) da piedras y gasta una carga.
// Las cargas se reponen al activar una apacheta nueva.
const LLAMA_LOADS = 5,
  LLAMA_REFILL = 8,
  LLAMA_RANGE = 120;
// Escupitajo de la llama (H o botón táctil): reserva propia, independiente de las alforjas.
// Recupera una carga cada SPIT.recharge segundos de juego (en pausa no avanza) y apunta al
// enemigo visible más cercano dentro de SPIT.range. Sin objetivo no gasta la carga.
const SPIT = {
  max: 3,
  recharge: 6,
  damage: 1,
  stun: 0.5,
  bossStun: 0.5, // sujeto a balance: bajar a 0,3 si el jefe resulta demasiado fácil
  bossFirstStun: 0.8, // primer impacto: se limpia la cara y mira a la llama
  range: 240,
  gap: 0.4, // pausa mínima entre escupitajos (deja terminar la animación)
  lead: 0.2, // de la orden al «¡ptuá!»: prepara la cabeza e infla los cachetes
  speed: 460,
  gravity: 260,
  splat: 1.1, // segundos que la mancha sigue en la cara (sin sprites)
  huff: 0.8, // indignación visible tras el aturdimiento
};
// Obstáculos sólidos que el escupitajo no atraviesa ({x, y, w, h}). En Sacsayhuamán no hay
// muros: las terrazas solo se pisan por arriba y todos los proyectiles pasan por delante.
const SOLIDS = [];
// La última apacheta está en la entrada de la arena del capitán: punto de reaparición
// y recarga justo antes del jefe (ARENA_PILE).
let piles = STAGE_CONFIG.piles,
  ARENA_PILE = piles.length - 1;
const ARENA_RELOADS = 1, // recargas en la apacheta de la arena por vida, con el jefe vivo
  BOSS_RESPAWN_HP = 0.6; // al reaparecer en la arena, el jefe recupera hasta el 60 % si tenía menos
let platforms = STAGE_CONFIG.platforms;
let gaps = [], // cañones de la etapa
  lands = [{ x: 0, w: END }]; // tierra firme entre ellos (el tablero del puente cuenta)
// Carga la etapa i del mapa (por id); sin mapa o sin etapa jugable, Sacsayhuamán.
function stageConfigFor(i) {
  const s = MAP && MAP.stages && MAP.stages[i];
  return (s && STAGES[s.id]) || STAGES[STAGE_ORDER[i]] || STAGES.sacsayhuaman;
}
function loadStage(i) {
  STAGE_CONFIG = stageConfigFor(i);
  END = STAGE_CONFIG.length;
  piles = STAGE_CONFIG.piles;
  ARENA_PILE = piles.length - 1;
  // Copia: los tramos colgantes (rope) cambian de altura durante la partida.
  platforms = STAGE_CONFIG.platforms.map((p) => ({ ...p }));
  // El techo de cada casa del refugio también se pisa.
  (STAGE_CONFIG.houses || []).forEach((h, i) => platforms.push({ x: h.x, y: HOUSE.y, w: h.w, house: i }));
  gaps = STAGE_CONFIG.gaps || [];
  lands = [];
  let x = 0;
  for (const g of [...gaps, { x: END, w: 0 }]) {
    lands.push({ x, w: g.x - x });
    x = g.x + g.w;
  }
  BG_OPTS.levelLength = END;
  BG_OPTS.stage = STAGE_CONFIG.id;
}
// Piedra lanzada desde lo alto: si los pies del héroe están más de `above` px sobre el suelo
// (salto o terraza), la piedra sale con algo de caída y la gravedad la baja hacia los enemigos.
// Apunta con suavidad al enemigo visible más cercano de abajo (arcVy); sin objetivo cae por defecto.
const STONE_ARC = { above: 20, vy: 90, gravity: 1200, minReach: 30, maxReach: 420, maxVy: 700 };
// Movimiento del héroe: aceleración/frenado cortos (no instantáneos), tiempo de coyote, salto
// almacenado y altura variable (soltar pronto = salto corto). La altura máxima no cambia.
const MOVE = {
  speed: 230,
  accel: 1900, // en el suelo: ~0,12 s hasta la velocidad máxima
  decel: 2600, // frenado al soltar
  turn: 3400, // cambio de sentido
  air: 0.72, // control en el aire (factor)
  jump: 510,
  cut: 210, // al soltar el salto mientras sube, la subida se corta a esta velocidad
  coyote: 0.1,
  buffer: 0.12,
};
// Cámara: el héroe arranca en el centro-izquierda (~35 % del ancho) con mirada hacia
// delante; nunca queda bajo la cruceta táctil. Mirando atrás, el encuadre se desliza suave.
const START_X = 340,
  LEFT_WALL = 96, // ni volviendo al inicio queda el héroe bajo la cruceta (≥10 % del ancho)
  CAM = { lead: 340, back: 500, ease: 2.2 };
// Sensación de golpe: congelado breve (hit-stop) y sacudida pequeña (sin «reducir movimiento»).
let hitStop = 0,
  shakeT = 0,
  shakeMag = 0;
function kick(stop, mag, dur) {
  hitStop = Math.max(hitStop, stop);
  if (reducedMotion()) return;
  shakeMag = shakeT > 0 ? Math.max(shakeMag, mag) : mag;
  shakeT = Math.max(shakeT, dur);
}
function followCam(dt) {
  const target = player.face < 0 ? CAM.back : CAM.lead;
  world.camLead += (target - world.camLead) * Math.min(1, dt * CAM.ease);
  cam = Math.max(0, Math.min(END - W, player.x - world.camLead));
}
function snapCam() {
  world.camLead = CAM.lead;
  cam = Math.max(0, Math.min(END - W, player.x - CAM.lead));
}
// Narración ligera: rótulos cortos que no detienen el juego (Enter o un toque los omiten).
const STORY = {
  intro: [
    { who: "CUSCO, 1536", text: "Hace un siglo, tu pueblo chanka cercó el Cusco. Hoy vuelves, al lado de Manco Inca." },
    { who: "TU LLAMA", text: "Yo cargo las piedras, Anku; tú las lanzas. Si fallas… escupo yo." },
  ],
  boss: [
    { who: "CAPITÁN", text: "Los incas vencieron a tu pueblo, chanka. ¡Pelea con nosotros!" },
    { who: "ANKU", text: "Mis abuelos cargaron estas piedras. No las cargaré para ti." },
    { who: "TU LLAMA", text: "Yo tampoco. Y eso que cargar es lo mío." },
  ],
  ollantaytambo_intro: [
    { who: "OLLANTAYTAMBO, 1537", text: "Hernando Pizarro sube por el valle con su caballería. Manco Inca espera en los andenes." },
    { who: "ILLARI, GUARDIANA DEL AGUA", text: "Cánsalo en el llano, Anku. Del río me encargo yo." },
    { who: "TU LLAMA", text: "Desde arriba tus piedras caen solas. Yo me quedo abajo, por si acaso." },
  ],
  ollantaytambo_boss: [
    { who: "HERNANDO PIZARRO", text: "Mi hermano Juan cayó en el Cusco. ¡Tambo no me detendrá!" },
    { who: "ANKU", text: "Un caballo no sube andenes. Yo sí." },
  ],
  laconvencion_intro: [
    { who: "AMAYBAMBA, 1537", text: "Manco Inca se retira hacia Vitcos y se lleva a la gente del valle, quiera o no." },
    { who: "ILLARI, GUARDIANA DEL AGUA", text: "Hay que cruzar el río, Anku. Las sogas ceden con tu peso: no te detengas." },
    { who: "TU LLAMA", text: "Yo lo cruzo de un salto. Tú, deja el mote para después." },
  ],
  laconvencion_boss: [
    { who: "CAPITANA DE AMAYBAMBA", text: "Un Inca trajo a mis abuelos a la fuerza. Otro mató a mi curaca en este puente." },
    { who: "ANKU", text: "Conozco esa cuenta. Detrás de mí viene gente que solo quiere vivir." },
    { who: "CAPITANA DE AMAYBAMBA", text: "Entre ellos se llevan a los míos. De aquí no pasa nadie." },
  ],
  laconvencion_half: [
    { who: "ILLARI, GUARDIANA DEL AGUA", text: "¡Anku, los jinetes ya bajan por la quebrada! ¡La gente tiene que cruzar!" },
    { who: "TU LLAMA", text: "Ella cuida a su pueblo. Nosotros también. Qué mal puente para conversar." },
  ],
  vilcabamba_intro: [
    { who: "VILCABAMBA, HACIA 1539", text: "Manco Inca tiene aquí su refugio. Una expedición entra a quemarlo, casa por casa." },
    { who: "ILLARI, GUARDIANA DEL AGUA", text: "Súbete a los techos, Anku: pisando el ichu se apaga el fuego." },
    { who: "TU LLAMA", text: "Yo también apago. Con lo que tengo." },
  ],
  vilcabamba_mid: [
    { who: "MANCO INCA", text: "Un chanka, Anco Huallu, entró en la selva para no obedecer al Inca. Nadie lo sacó." },
    { who: "ANKU", text: "¿Y nosotros, Manco? ¿Resistimos o solo nos escondemos?" },
  ],
  vilcabamba_boss: [
    { who: "ARTILLERO", text: "Tres meses arrastrando este cañón por el barro. Algo tengo que derribar." },
    { who: "ANKU", text: "Ahí adentro hay niños." },
    { who: "ARTILLERO", text: "Pues que salgan. A mí me pagan por casa." },
  ],
  vilcabamba_half: [
    { who: "ARTILLERO", text: "¡Antorchas, conmigo! ¡Al techo que queda!" },
    { who: "TU LLAMA", text: "Entran en una selva mojada y se empeñan en prenderla." },
  ],
  callao_intro: [
    { who: "EL CALLAO, UN DÍA QUE NO EXISTIÓ", text: "Esto nunca pasó: pueblos antes rivales bajan al mar a quemar dos galeones." },
    { who: "ILLARI, GUARDIANA DEL AGUA", text: "Cada almenara es una pregunta, Anku. Enciéndela y vendrá quien quiera venir." },
    { who: "TU LLAMA", text: "Tanta agua y no se puede beber. Qué falta de educación." },
  ],
  callao_illari: [
    { who: "ILLARI, GUARDIANA DEL AGUA", text: "La gente del agua responde. ¡Abran la estacada!" },
  ],
  callao_capitana: [
    { who: "CAPITANA DE AMAYBAMBA", text: "No vengo por Manco. Vengo para que a nadie más se lo lleven lejos de su tierra." },
    { who: "ANKU", text: "Con eso basta." },
  ],
  callao_joven: [
    { who: "MENSAJERO DE MANCO", text: "El Inca no lo ordena. Esta vez lo pide." },
    { who: "ANKU", text: "Entonces sí. Vamos juntos." },
  ],
  callao_boss: [
    { who: "ARMADOR", text: "¿Quién crees que pagó al capitán y al artillero? Todos me deben." },
    { who: "ANKU", text: "Aquí nadie te debe nada." },
    { who: "ARMADOR", text: "Entonces me lo cobraré en gente." },
  ],
  callao_ship0: [
    { who: "ANTÓN, MARINERO ESCLAVIZADO", text: "¡La bodega está vacía! Los de abajo ya soltamos los botes. ¡Quémala!" },
    { who: "ANKU", text: "¿Qué pides a cambio?" },
    { who: "ANTÓN, MARINERO ESCLAVIZADO", text: "A ti, nada. El bote es nuestro y el rumbo también." },
  ],
  callao_ship1: [
    { who: "ARMADOR", text: "¡El «San Avaricio» no! ¡Todavía lo debo entero!" },
    { who: "TU LLAMA", text: "Con ese nombre, normal." },
  ],
  flood: [
    { who: "MANCO INCA", text: "¡Ahora, Illari! ¡Que el río baje a la llanura!" },
    { who: "TU LLAMA", text: "Dicen que las llamas nacimos en una laguna. Yo no sé nadar. El caballo tampoco." },
  ],
};
// Al empezar la etapa y ante el jefe la conversación espera al jugador y todo lo demás se detiene, también
// el reloj de la partida. En pleno combate no detiene nada: cada frase dura lo que se tarda en leerla.
const WAITS = /(^|_)(intro|boss)$/,
  WALK = new Set(["KeyA", "KeyD", "ArrowLeft", "ArrowRight"]),
  STORY_GUARD = 0.2, // un doble toque no se come la frase siguiente (s)
  bossSeen = new Set(); // etapas cuyo jefe ya se presentó en esta sesión: al reintentar no se repite
function readTime(text) {
  return 1.5 + text.length / 12;
}
function tell(key) {
  world.story = { lines: STORY[key], i: 0, t: 0, wait: WAITS.test(key) };
  if (world.story.wait) holdActions();
}
function talking() {
  return !!(state === "playing" && world && world.story && world.story.wait && !world.outro);
}
// Solo andar sigue pulsado durante la conversación: saltar, lanzar o recargar piden soltar y volver a pulsar.
function holdActions() {
  for (const k of [...keys])
    if (!WALK.has(k)) {
      swallowed.add(k);
      keys.delete(k);
    }
}
function skipStory() {
  if (!world || !world.story || world.outro) return false;
  if (world.story.wait) {
    holdActions();
    if (world.bossTold) bossSeen.add(STAGE_CONFIG.id);
  }
  world.story = null;
  return true;
}
// Una pulsación, una frase.
function advanceStory() {
  const st = world && world.story;
  if (!st || world.outro) return false;
  if (st.t < STORY_GUARD) return true;
  st.t = 0;
  return ++st.i < st.lines.length || skipStory();
}
function updateStory(dt) {
  const st = world.story;
  if (st && (st.t += dt) >= readTime(st.lines[st.i].text)) advanceStory();
}
// Contexto de audio solo con el sonido activado (todos los efectos pasan por aquí).
function audioCtx() {
  if (!sound) return null;
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    return audio;
  } catch {
    return null;
  }
}
function tone(freq = 350) {
  const a = audioCtx();
  if (!a) return;
  try {
    const o = a.createOscillator(),
      g = a.createGain();
    o.connect(g);
    g.connect(a.destination);
    o.frequency.value = freq;
    g.gain.setValueAtTime(0.04, a.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + 0.12);
    o.start();
    o.stop(a.currentTime + 0.12);
  } catch {}
}
// Efectos sintetizados de la llama (Web Audio, sin archivos): «¡ptuá!», «¡plaf!», recarga y
// la queja del capitán. Respetan el botón de sonido como tone().
let noiseBuf = null;
function noiseSrc(a) {
  if (!noiseBuf) {
    const n = Math.floor(a.sampleRate * 0.5);
    noiseBuf = a.createBuffer(1, n, a.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = a.createBufferSource();
  s.buffer = noiseBuf;
  return s;
}
function env(g, t, peak, attack, end) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + end);
}
function sfx(name) {
  const a = audioCtx();
  if (!a) return;
  try {
    const t = a.currentTime,
      out = a.destination;
    if (name === "spit") {
      // «Pt»: chasquido agudo que cae rápido…
      const o = a.createOscillator(),
        g = a.createGain();
      o.type = "triangle";
      o.frequency.setValueAtTime(1100, t);
      o.frequency.exponentialRampToValueAtTime(320, t + 0.07);
      env(g, t, 0.05, 0.004, 0.09);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.1);
      // …y «uá» húmedo: ruido filtrado que burbujea (modulado a ~30 Hz).
      const n = noiseSrc(a),
        f = a.createBiquadFilter(),
        g2 = a.createGain(),
        wob = a.createGain(),
        lfo = a.createOscillator(),
        depth = a.createGain();
      f.type = "bandpass";
      f.Q.value = 2.5;
      f.frequency.setValueAtTime(2000, t + 0.03);
      f.frequency.exponentialRampToValueAtTime(650, t + 0.3);
      env(g2, t + 0.03, 0.09, 0.015, 0.3);
      lfo.type = "square";
      lfo.frequency.value = 31;
      depth.gain.value = 0.45;
      wob.gain.value = 0.55;
      lfo.connect(depth).connect(wob.gain);
      n.connect(f).connect(g2).connect(wob).connect(out);
      n.start(t + 0.03);
      n.stop(t + 0.33);
      lfo.start(t);
      lfo.stop(t + 0.33);
    } else if (name === "splat") {
      // «¡Plaf!»: más grave y húmedo que el golpe seco de una piedra.
      const n = noiseSrc(a),
        f = a.createBiquadFilter(),
        g = a.createGain(),
        o = a.createOscillator(),
        g2 = a.createGain();
      f.type = "lowpass";
      f.frequency.setValueAtTime(1200, t);
      f.frequency.exponentialRampToValueAtTime(180, t + 0.2);
      env(g, t, 0.12, 0.006, 0.21);
      n.connect(f).connect(g).connect(out);
      n.start(t);
      n.stop(t + 0.22);
      o.frequency.setValueAtTime(240, t);
      o.frequency.exponentialRampToValueAtTime(70, t + 0.18);
      env(g2, t, 0.07, 0.005, 0.19);
      o.connect(g2).connect(out);
      o.start(t);
      o.stop(t + 0.2);
    } else if (name === "recharge") {
      // Discreto: se oye cada 6 s en combate.
      const o = a.createOscillator(),
        g = a.createGain();
      o.type = "sine";
      o.frequency.setValueAtTime(660, t);
      o.frequency.exponentialRampToValueAtTime(990, t + 0.08);
      env(g, t, 0.018, 0.01, 0.11);
      o.connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.12);
    } else if (name === "grumble") {
      // Queja caricaturesca del capitán («¡Mal-di-ta lla-ma!»): voz de sierra con un formante.
      const o = a.createOscillator(),
        f = a.createBiquadFilter(),
        g = a.createGain();
      o.type = "sawtooth";
      f.type = "bandpass";
      f.frequency.value = 850;
      f.Q.value = 3;
      g.gain.setValueAtTime(0.0001, t);
      [200, 235, 185, 260, 165].forEach((hz, i) => {
        const s = t + i * 0.12;
        o.frequency.setValueAtTime(hz, s);
        o.frequency.linearRampToValueAtTime(hz * (i === 3 ? 1.25 : 0.9), s + 0.1);
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(0.06, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.11);
      });
      o.connect(f).connect(g).connect(out);
      o.start(t);
      o.stop(t + 0.62);
    }
  } catch {}
}
function reset() {
  loadStage(curStage);
  const selected = COMPETITION ? COMPETITION.getDifficulty() : difficultyId;
  difficultyId = Object.hasOwn(DIFFICULTIES, selected) ? selected : "inka";
  difficulty = DIFFICULTIES[difficultyId];
  // El ranking del servidor solo cuenta la etapa I.
  if (COMPETITION && STAGE_CONFIG.ranked) COMPETITION.begin(difficultyId);
  player = {
    x: START_X,
    y: GROUND - 58,
    w: 28,
    h: 58,
    vx: 0,
    vy: 0,
    coyote: 0,
    jumpBuf: 0,
    jumpHeld: false,
    jumping: false,
    on: null, // terraza o tramo que pisa
    gap: null, // cañón que tiene debajo
    hp: MAX_HP,
    ammo: MAX_AMMO,
    fire: difficulty.fire,
    bola: MAX_BOLA,
    kb: 0,
    melee: 0,
    face: 1,
    cool: 0,
    inv: 0,
    swept: false, // la protección actual viene del río
    ground: true,
    anim: "idle",
    animT: 0,
    throwT: 0,
    flash: 0,
    weapon: "J", // última arma usada (resaltada en el HUD): J huaraca, K fuego, L boleadora
  };
  shots = [];
  particles = [];
  score = 0;
  hitStop = shakeT = 0;
  world = {
    time: 0,
    llama: START_X - 80,
    checkpoint: START_X,
    camLead: CAM.lead,
    story: null,
    bossTold: false,
    cpPile: -1,
    deaths: 0,
    loads: LLAMA_LOADS,
    eHeld: false,
    arenaReloads: ARENA_RELOADS,
    kills: 0,
    shots: 0,
    hits: 0,
    llamaHits: 0,
    optionalCompleted: false,
    // Escupitajo: cargas, progreso de la siguiente (s), pausa entre escupitajos, orden en
    // curso, si el jugador lo usó en esta vida y si ya hubo rescate automático en la partida.
    spitCharges: SPIT.max,
    spitRecharge: 0,
    spitCool: 0,
    spitHeld: false,
    spitPending: null,
    spitUsed: false,
    spitRescueUsed: false,
    tip: null, // aviso contextual { text, t }
    speech: [], // globos de diálogo { e, text, t }
    flood: null, // Ollantaytambo: inundación de la llanura { t }
    waves: [], // La Convención: ondas que recorren el tablero del puente { x, v, hit }
    safeX: START_X, // última orilla pisada: allí devuelve el río
    shieldTip: false,
    houses: makeHouses(), // Vilcabamba: casas del refugio
    embers: [], // brasas en el suelo { x, t }
    fell: -1, // casa cuya quema hizo caer el refugio
    ...makePort(), // El Callao: fogatas, almenaras, galeones y toneles
  };
  fx = [];
  llamaS = { anim: "idle", animT: 0, face: 1, prev: world.llama, spitT: 9, react: "", reactT: 0, still: 0 };
  enemies = [];
  // Cada enemigo es [x, tipo]; con solo la x se alternan perro, arcabucero y piquero.
  STAGE_CONFIG.enemies.forEach((spec, i) => {
    const [x, type] = Array.isArray(spec) ? spec : [spec, i % 3];
    enemies.push(newEnemy(x, type, 1 + (i % 2)));
  });
  const B = STAGE_CONFIG.boss;
  enemies.push({
    x: STAGE_CONFIG.bossX,
    y: GROUND - B.h,
    w: B.w,
    h: B.h,
    hurtPad: B.hurtPad || 0,
    hp: B.hp,
    max: B.hp,
    type: B.type,
    cool: 1.5,
    home: STAGE_CONFIG.bossX,
    dead: false,
    ...animFields(),
  });
  snapCam();
  tell(STORY[STAGE_CONFIG.id + "_intro"] ? STAGE_CONFIG.id + "_intro" : "intro");
  state = "playing";
  overlay.style.display = "none";
  restartBtn.hidden = true;
}
function newEnemy(x, type, cool) {
  const F = FOES[type];
  return {
    x,
    y: GROUND - F.h,
    w: F.w,
    h: F.h,
    // El cuerpo del perro es bajo, pero recibe impactos en la misma franja vertical que
    // los demás enemigos (48 px) para que piedras y escupitajos sigan acertándole.
    hurtPad: F.hurtPad,
    hp: F.hp || 3,
    type,
    cool,
    home: x,
    dead: false,
    ...animFields(),
  };
}
// Revivir en la última apacheta activada: los enemigos derrotados siguen derrotados,
// los vivos vuelven a su puesto (el jefe conserva el daño recibido, salvo en la apacheta
// de la arena: allí recupera hasta el 60 %) y la munición sube a un mínimo razonable.
function respawn() {
  world.deaths++;
  world.arenaReloads = ARENA_RELOADS;
  Object.assign(player, {
    x: world.checkpoint,
    y: GROUND - player.h,
    vx: 0,
    vy: 0,
    jumpBuf: 0,
    jumping: false,
    kb: 0,
    hp: MAX_HP,
    ammo: Math.max(player.ammo, RESPAWN_AMMO),
    fire: Math.max(player.fire, RESPAWN_FIRE),
    bola: Math.max(player.bola, RESPAWN_BOLA),
    cool: 0.3,
    inv: RESPAWN_INV,
    swept: false,
    ground: true,
    throwT: 0,
    flash: 0,
    melee: 0,
    face: 1,
  });
  restartAnim(player, "idle");
  resetRaids();
  resetPort();
  for (const e of enemies) {
    if (e.dead) continue;
    e.air = false;
    e.x = e.home;
    e.y = GROUND - e.h;
    e.cool = 1.2;
    e.stun = 0;
    e.wind = 0;
    e.lunge = 0;
    e.flash = 0;
    e.aggro = false;
    e.alert = 0;
    e.hitDone = false;
    e.spat = 0;
    e.huff = 0;
    // En la apacheta de la arena, el capitán recupera el aliento: hasta el 60 % de su vida
    // (si tenía más, la conserva). En las demás apachetas conserva el daño recibido.
    if (isBoss(e) && world.cpPile === ARENA_PILE)
      e.hp = Math.max(e.hp, Math.min(FOES[e.type].cap ? FOES[e.type].cap(e) : e.max, Math.ceil(e.max * BOSS_RESPAWN_HP)));
    e.mode = "";
    e.lvx = 0;
    restartAnim(e, "");
  }
  shots = [];
  particles = [];
  world.llama = player.x - 80;
  // La llama reaparece con todos sus escupitajos. El rescate automático no se repite.
  Object.assign(world, {
    spitCharges: SPIT.max,
    spitRecharge: 0,
    spitCool: 0,
    spitPending: null,
    spitUsed: false,
    tip: null,
    speech: [],
  });
  world.waves = [];
  world.embers = [];
  world.safeX = player.x;
  player.on = player.gap = null;
  STAGE_CONFIG.platforms.forEach((p, i) => (platforms[i].y = p.y));
  llamaS.prev = world.llama;
  llamaS.react = "";
  llamaS.reactT = 0;
  restartAnim(llamaS, "idle");
  hitStop = shakeT = 0;
  world.story = null;
  snapCam();
  state = "playing";
  overlay.style.display = "none";
  restartBtn.hidden = true;
  spawnFx("dust", "puff", player.x + player.w / 2, player.y + player.h - 6);
}
function animFields() {
  return {
    anim: "",
    animT: 0,
    face: -1,
    flash: 0,
    fvx: 0,
    fvy: 0,
    rot: 0,
    spin: 0,
    gone: false,
    stun: 0,
    wind: 0,
    lunge: 0,
    lvx: 0,
    shotN: 0,
    pat: "",
    wdir: -1,
    pdir: -1, // piquero: sentido de la patrulla
    hitDone: false, // piquero: la estocada en curso ya hirió
    aggro: false, // perro: ya vio al héroe
    alert: 0, // perro: segundos de alerta restantes antes de correr
    spat: 0, // escupitajo en la cara (s restantes de la mancha)
    huff: 0, // indignación tras el escupitajo
    spatOnce: false, // capitán: ya hizo su reacción especial
  };
}
// Cambia de animación solo si es distinta (reinicia el temporizador de la acción).
function setAnim(o, a) {
  if (o.anim !== a) {
    o.anim = a;
    o.animT = 0;
  }
}
function restartAnim(o, a) {
  o.anim = a;
  o.animT = 0;
}
function animDur(kind, anim, fallback) {
  return SP && SP.duration ? SP.duration(kind, anim) || fallback : fallback;
}
// Efectos de arte (hit_spark, dust, muzzle_flash): x,y = centro del efecto.
function spawnFx(kind, anim, x, y, face = 1) {
  if (!SP) return;
  fx.push({ kind, anim, x, y, t: 0, face, dur: animDur(kind, anim, 0.3) });
}
function updateFx(dt) {
  let n = 0;
  for (const f of fx) {
    f.t += dt;
    if (f.t < f.dur) fx[n++] = f;
  }
  fx.length = n;
  for (const e of enemies) {
    if (!e.dead || e.gone) continue;
    e.animT += dt;
    e.flash -= dt;
    if (isBoss(e)) continue; // los jefes tienen su propia escena (updateOutro)
    if (FOES[e.type].yields) {
      withdraw(e, dt);
      continue;
    }
    e.x += e.fvx * dt;
    e.y += e.fvy * dt;
    e.fvy += 900 * dt;
    e.rot += e.spin * dt;
    if (e.y > H + 100 || e.x + e.w < cam - 150 || e.x > cam + W + 150) e.gone = true;
  }
}
const restartBtn = document.querySelector("#restart");
function show(title, message, label, restart = false) {
  document.querySelector("#title").textContent = title;
  document.querySelector("#message").textContent = message;
  document.querySelector("#start").textContent = label;
  restartBtn.hidden = !restart;
  overlay.style.display = "flex";
}
document.querySelector("#start").onclick = (e) => {
  e?.currentTarget?.blur?.();
  if (state === "paused") {
    state = "playing";
    overlay.style.display = "none";
  } else if (state === "lost") respawn();
  else if ((state === "menu" || state === "won") && openMap(state === "won")) return;
  else reset();
};
restartBtn.onclick = (e) => {
  e?.currentTarget?.blur?.();
  reset();
};
document.querySelector("#sound").onclick = (e) => {
  toggleSound();
  e?.currentTarget?.blur?.(); // el foco no se queda en el botón (Espacio = saltar)
};
function toggleSound() {
  sound = !sound;
  if (!UI) document.querySelector("#sound").textContent = "Sonido: " + (sound ? "sí" : "no");
  tone();
}
function pause() {
  if (state === "playing") {
    state = "paused";
    holdKeys();
    if (!UI) show("Un respiro en el camino", "Tu expedición te espera.", "Continuar →");
  } else if (state === "paused") {
    state = "playing";
    overlay.style.display = "none";
  }
}
// Teclas usadas en el mapa y en los menús: se ignoran (incluidas sus repeticiones) hasta
// soltarlas, para que la tecla que confirma no dispare ni salte al empezar el nivel.
const swallowed = new Set();
const ENTER = ["Enter", "NumpadEnter"],
  ACTIVATE = [...ENTER, "Space"];
function onControl(e) {
  const el = e.target;
  return !!(el && el.closest && el.closest("button, input, select, textarea, a"));
}
addEventListener("keydown", (e) => {
  if (e.target && e.target.closest && e.target.closest("input, select, textarea")) return;
  if (state === "map") {
    // Con el foco en un botón (p. ej. «Sonido»), Enter/Espacio son del botón.
    if (onControl(e) && ACTIVATE.includes(e.code)) {
      if (!e.repeat) swallowed.add(e.code);
      else e.preventDefault(); // sin autorrepetición sobre el botón
      return;
    }
    if (!e.repeat || e.code.startsWith("Arrow")) {
      if (mapKey(e.code)) {
        e.preventDefault();
        swallowed.add(e.code);
        if (UI) UI.sync(); // el foco sigue a la etapa ya, no en el próximo frame
      }
    } else if (swallowed.has(e.code)) e.preventDefault();
    return;
  }
  // Enter/Espacio sobre un botón enfocado activan solo ese botón (también jugando).
  if (onControl(e) && ACTIVATE.includes(e.code)) {
    if (!e.repeat) swallowed.add(e.code);
    else e.preventDefault();
    return;
  }
  if (state !== "playing") {
    if (state === "paused" && (e.code === "KeyP" || e.code === "Escape")) {
      e.preventDefault();
      if (!e.repeat) pause();
      return;
    }
    // Flechas: mover el foco por el menú; Enter: activar la opción principal.
    if (UI && UI.menuKey && UI.menuKey(e.code, e.repeat)) {
      e.preventDefault();
      swallowed.add(e.code);
      return;
    }
    // Fuera del juego ninguna tecla llega a `keys`: queda retenida hasta soltarla, así una
    // tecla mantenida en un menú no dispara ni salta al empezar o reanudar.
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code))
      e.preventDefault();
    swallowed.add(e.code);
    return;
  }
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code))
    e.preventDefault();
  if (swallowed.has(e.code)) return;
  if ((e.code === "KeyP" || e.code === "Escape") && !e.repeat) {
    pause();
    if (state === "paused") return; // la tecla de pausa no queda «pulsada» en el juego
  }
  const next = ENTER.includes(e.code) && !e.repeat && advanceStory(),
    skip = e.code === "KeyX" && !e.repeat && !e.ctrlKey && !e.metaKey && (skipStory() || skipOutro(true));
  if (next || skip || (talking() && !WALK.has(e.code))) return void swallowed.add(e.code);
  keys.add(e.code);
});
// Al salir de «playing», las teclas pulsadas pasan a retenidas (no se reactivan al volver).
function holdKeys() {
  for (const k of keys) swallowed.add(k);
  keys.clear();
}
addEventListener("keyup", (e) => {
  swallowed.delete(e.code);
  keys.delete(e.code);
});
addEventListener("blur", () => {
  keys.clear();
  swallowed.clear();
  if (state === "playing") pause();
});
// Controles en pantalla: barra de botones (escritorio) y mandos táctiles superpuestos (cruceta,
// botón de disparo y fila de armas). Todos alimentan el mismo `keys` que el teclado.
function selectWeapon(w) {
  if (state !== "playing" || !player || !["J", "K", "L"].includes(w)) return false;
  if (player.weapon !== w) tone(520);
  player.weapon = w;
  return true;
}
// Táctil: un solo botón de arma que rota huaraca → fuego → boleadora (salta las vacías).
function nextWeapon(p) {
  if (!p) return "J";
  const order = ["J", "K", "L"],
    i = order.indexOf((p && p.weapon) || "J");
  for (let n = 1; n <= 3; n++) {
    const w = order[(i + n) % 3];
    if (w === "J" || (w === "K" && p.fire > 0) || (w === "L" && p.bola > 0)) return w;
  }
  return "J";
}
// Mantener pulsado: la tecla se elige al tocar (pick) y se suelta al levantar el dedo.
// Mientras se pulsa, el mando queda opaco (en reposo es translúcido: ver style.css).
function holdControl(b, pick) {
  let held = null;
  const release = () => {
    if (held) {
      keys.delete(held);
      swallowed.delete(held);
    }
    held = null;
    b.classList?.remove("is-pressed");
  };
  b.onpointerdown = (e) => {
    e.preventDefault();
    if (state === "map") return void (b.dataset.key && mapKey(b.dataset.key));
    if (state !== "playing" || talking()) return; // en menús y diálogos, los toques no se acumulan como teclas
    const k = pick();
    if (!k) return;
    b.setPointerCapture?.(e.pointerId);
    release();
    held = k;
    keys.add(k);
    b.classList?.add("is-pressed");
  };
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = release;
}
// Cruceta: cada dedo (pointerId) aporta sus teclas; deslizar el pulgar cambia de dirección.
function bindPad(el) {
  const held = new Map();
  // Cada dedo aporta sus teclas; solo se sueltan las que ya no aporta ningún dedo.
  const set = (id, ks) => {
    const before = new Set([...held.values()].flat());
    if (ks.length) held.set(id, ks);
    else held.delete(id);
    const now = new Set([...held.values()].flat());
    for (const k of before)
      if (!now.has(k)) {
        keys.delete(k);
        swallowed.delete(k);
      }
    // Lo retenido por un diálogo (arriba = saltar) no vuelve al mover el pulgar: hay que soltarlo.
    for (const k of now) if (!before.has(k) || WALK.has(k)) keys.add(k);
    const dir = [...now].join(" ");
    if (el.dataset && el.dataset.dir !== dir) el.dataset.dir = dir;
  };
  const at = (e) => {
    const r = el.getBoundingClientRect();
    return padKeys(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2), r.width / 2);
  };
  el.onpointerdown = (e) => {
    e.preventDefault();
    const ks = at(e);
    if (state === "map") return void (ks[0] && mapKey(ks[0]));
    if (state !== "playing") return;
    el.setPointerCapture?.(e.pointerId);
    set(e.pointerId, ks);
  };
  el.onpointermove = (e) => {
    if (held.has(e.pointerId) || (e.buttons && state === "playing" && el.hasPointerCapture?.(e.pointerId)))
      set(e.pointerId, state === "playing" ? at(e) : []);
  };
  el.onpointerup = el.onpointercancel = el.onlostpointercapture = (e) => set(e.pointerId, []);
}
document.querySelectorAll("[data-key]").forEach((b) =>
  holdControl(b, () => {
    // En el modo táctil se ve solo el arma elegida: tocarla pasa a la siguiente.
    if (b.dataset.weapon && controlLayout(viewport()) === "touch") return void selectWeapon(nextWeapon(player));
    return b.dataset.key;
  }),
);
// Activación sin puntero (lector de pantalla, teclado: click con detail 0): elige el arma.
document.querySelectorAll("[data-weapon][data-key]").forEach((b) => {
  b.onclick = (e) => {
    if (!e || e.detail !== 0) return;
    // En táctil solo se ve el arma elegida: activarla (lector de pantalla) pasa a la siguiente.
    selectWeapon(controlLayout(viewport()) === "touch" ? nextWeapon(player) : b.dataset.weapon);
  };
});
document.querySelectorAll("[data-fire]").forEach((b) => holdControl(b, () => fireKey(player)));
document.querySelectorAll("[data-pad]").forEach(bindPad);
function burst(x, y, color, n = 12) {
  for (let i = 0; i < n; i++)
    addParticle({
      x,
      y,
      vx: (Math.random() - 0.5) * 240,
      vy: -Math.random() * 230,
      t: 0.6,
      life: 0.6,
      s: 3 + Math.random() * 3,
      color,
    });
}
// Piedra de fuego: llamarada al impactar (sube, sin gravedad) y unas brasas que caen.
function flame(x, y) {
  for (let i = 0; i < 14; i++)
    addParticle({ x: x + (Math.random() - 0.5) * 14, y, vx: (Math.random() - 0.5) * 160, vy: -60 - Math.random() * 160, t: 0.35 + Math.random() * 0.25, life: 0.6, g: -120, drag: 3, s: 5 + Math.random() * 6, color: i % 3 ? "#ff7b1c" : "#ffc93c" });
  burst(x, y, "#f6d24c", 6);
}
// Daño al héroe. srcX = centro horizontal de lo que golpea (empuje en sentido contrario).
// Fuera de "playing" no hace nada: si el jefe cae en el mismo frame, gana la victoria.
// La derrota se resuelve al final de update() (ver resolveDeath).
function hit(srcX, push = 260) {
  if (state !== "playing" || world.outro || player.inv > 0 || player.hp <= 0) return false;
  player.hp--;
  player.inv = 1.5;
  player.swept = false;
  player.flash = 0.12;
  player.throwT = 0;
  player.melee = 0;
  const pc = player.x + player.w / 2;
  const away = srcX == null ? -player.face : pc >= srcX ? 1 : -1;
  player.kb = away * push;
  if (player.ground) {
    player.vy = -240;
    player.ground = false;
  }
  player.vx = 0;
  restartAnim(player, player.hp <= 0 ? "dead" : "hurt");
  burst(player.x, player.y, "#e9b25f");
  kick(0.05, 6, 0.22);
  tone(130);
  // La llama gira la cabeza hacia el guerrero, sorprendida.
  llamaReact("surprise", 0.6, pc >= world.llama + 18 ? 1 : -1);
  return true;
}
function resolveDeath() {
  if (state !== "playing" || world.outro || player.hp > 0) return;
  state = "lost";
  holdKeys();
  show(
    "El camino aún te necesita",
    "Vuelves a la última apacheta con piedras de reserva. Los caídos no se levantan.",
    "Continuar desde la apacheta →",
    true,
  );
}
function win() {
  if (state !== "playing") return;
  state = "won";
  holdKeys();
  if (world && player) {
    world.tip = null;
    world.speech = [];
    if (llamaS.anim !== "celebrate")
      llamaReact("celebrate", 999, player.x + player.w / 2 >= world.llama + 18 ? 1 : -1);
  }
  if (COMPETITION && STAGE_CONFIG.ranked) COMPETITION.finish({
    completed: true, kills: world.kills, shots: world.shots, hits: world.hits,
    llamaHits: world.llamaHits, deaths: world.deaths,
    optionalCompleted: world.optionalCompleted, durationMs: Math.round(world.time * 1000),
  });
  score += Math.max(0, 500 - world.deaths * 100) + Math.max(0, 300 - Math.floor(world.time));
  const withMap = mapReady();
  if (withMap) saveProgress(Math.max(mapS.progress, curStage + 1));
  show(
    STAGE_CONFIG.winTitle || "¡El paso es nuestro!",
    "Modalidad " + difficulty.name + ". Abriste el camino junto a tu llama. Quipu: " +
      score +
      (withMap || curStage > 0 ? STAGE_CONFIG.winText : " puntos. Esta es la primera etapa de CHANKAS."),
    withMap ? "Ver el mapa →" : "Jugar otra vez →",
    withMap,
  );
}
// ---------------------------------------------------------------------------
// Caída del capitán. Al llegar a 0 PV la partida sigue en "playing" unos segundos con una
// escena corta: golpe congelado con destello, el morrión sale volando, el capitán gira
// mareado, cae de espaldas con polvo y estrellitas, y el héroe celebra con dos saltitos.
// Sin control ni daño, los proyectiles desaparecen, los soldados que quedan huyen y el
// reloj de la partida no avanza (la duración y la puntuación se fijan al derrotarlo).
// Al terminar llama a win(), que muestra «¡El paso es nuestro!» como siempre.
// Tiempos en segundos de escena; con «reducir movimiento» corre OUTRO.fast veces más
// rápido, sin sacudidas, sin destellos y sin giros.
const OUTRO = {
  stop: 0.3, // golpe congelado: destello blanco y sacudida
  topple: 1.1, // empieza a caer de espaldas
  land: 1.6, // contra el suelo: polvo, sacudida y estrellitas
  cheer: 1.8, // «¡VICTORIA!» y saltitos del héroe
  end: 3.2, // aparece la tarjeta de victoria
  fast: 1.6, // con «reducir movimiento»: 3,2 s → 2 s
  drop: 24, // cuánto baja el centro del capitán al quedar tumbado
};
function startOutro(e) {
  const toward = player.x + player.w / 2 >= e.x + e.w / 2 ? 1 : -1;
  world.outro = {
    t: 0,
    boss: e,
    toward,
    back: -toward,
    x0: e.x,
    y0: e.y,
    helm: null,
    landed: false,
    hops: 0,
    shake: 0,
  };
  world.tip = null;
  world.speech.length = 0;
  world.spitPending = null;
  // Las balas en vuelo se deshacen en polvo; nadie recibe más daño.
  for (const s of shots) if (!s.good) spawnFx("dust", "puff", s.x + 4, s.y + 10);
  shots.length = 0;
  for (const o of enemies)
    if (!o.dead && o !== e) {
      o.flee = 1;
      o.wind = 0;
      o.lunge = 0;
      o.stun = 0;
      o.face = o.x + o.w / 2 >= player.x + player.w / 2 ? 1 : -1;
      setAnim(o, o.type === 0 ? "run" : "walk");
    }
  Object.assign(player, { hp: Math.max(player.hp, 1), inv: 0, kb: 0, throwT: 0, melee: 0, flash: 0 });
  e.face = toward;
  e.rot = 0;
  e.anim = "hurt";
  e.animT = 0;
  e.flash = 1;
  tone(90);
}
function outroEnd() {
  return STAGE_CONFIG.outroEnd || OUTRO.end;
}
function outroDone() {
  return !!(world && world.outro && world.outro.t >= outroEnd());
}
// En las escenas con diálogo, Enter o un toque pasan a la frase siguiente; X u «Omitir», a la parte siguiente.
function skipOutro(all) {
  const o = world && world.outro;
  if (!o || !STAGE_CONFIG.outroEnd || o.t < 1) return false;
  // Tras la última, a la tarjeta.
  const said = { laconvencion: YIELD, vilcabamba: STAY, callao: FAREWELL }[STAGE_CONFIG.id] || [];
  o.t = [...(all ? [] : said.map((l) => l[0])), ...(STAGE_CONFIG.chapters || [])].find((c) => c > o.t) || outroEnd();
  return true;
}
function updateOutro(dt) {
  const o = world.outro,
    e = o.boss,
    quick = reducedMotion();
  const enter = ENTER.some((k) => keys.has(k));
  if (enter && !o.held) skipOutro(); // una pulsación, una frase
  o.held = enter;
  // «Reducir movimiento» acorta la caída, no el tiempo para leer un diálogo.
  o.t += dt * (quick && (!STAGE_CONFIG.outroEnd || o.t < 1) ? OUTRO.fast : 1);
  const t = o.t;
  o.shake = Math.max(0, o.shake - dt);
  if (t < OUTRO.stop) {
    // Golpe congelado: todo quieto, el capitán parpadea en blanco.
    e.flash = quick || Math.floor(t * 20) % 2 === 0 ? 1 : 0;
    if (!quick) o.shake = OUTRO.stop - t;
    return;
  }
  if (FOES[e.type].outro) FOES[e.type].outro(o, e, dt, t);
  else {
    if (!o.helm) {
      e.flash = 0;
      restartAnim(e, "dizzy");
      tone(1200);
      spawnFx("hit_spark", "burst", e.x + e.w / 2, e.y + 4);
      o.helm = {
        x: e.x + e.w / 2 + e.face * 2,
        y: e.y + 2,
        vx: o.back * 170,
        vy: -560,
        rot: 0,
        spin: o.back * 13,
        bounces: 0,
        rock: 0,
      };
    }
    updateHelm(o.helm, dt);
    if (t < OUTRO.topple) {
      // Mareado: se tambalea y da vueltas sobre sí mismo (sin giros con movimiento reducido).
      const k = t - OUTRO.stop;
      e.x = o.x0 + Math.sin(k * 14) * 3;
      if (!quick && k < 0.48) e.face = Math.floor(k / 0.08) % 2 ? -o.toward : o.toward;
      else e.face = o.toward;
    } else if (t < OUTRO.land) {
      // Cae de espaldas: arco corto (parábola, como con gravedad) mientras gira 90°.
      const p = (t - OUTRO.topple) / (OUTRO.land - OUTRO.topple);
      e.face = o.toward;
      if (e.anim !== "ko") restartAnim(e, "ko");
      e.rot = o.back * (Math.PI / 2) * p * p;
      e.x = o.x0 + o.back * 54 * p;
      e.y = o.y0 + OUTRO.drop * p - 36 * 4 * p * (1 - p);
    } else {
      if (!o.landed) {
        o.landed = true;
        e.rot = o.back * (Math.PI / 2);
        e.x = o.x0 + o.back * 54;
        e.y = o.y0 + OUTRO.drop;
        for (let i = -1; i <= 1; i++) spawnFx("dust", "puff", e.x + e.w / 2 + i * 34, GROUND - 2, i || 1);
        burst(e.x + e.w / 2, GROUND - 8, "#d6c5a3", 14);
        if (!quick) o.shake = 0.28;
        tone(70);
        llamaReact("celebrate", 999, e.x + e.w / 2 >= world.llama + 18 ? 1 : -1);
      }
      // Rebote corto contra el suelo.
      const q = (t - OUTRO.land) / 0.22;
      e.y = o.y0 + OUTRO.drop - (q < 1 ? 7 * Math.sin(Math.PI * q) : 0);
    }
  }
  // Los soldados que quedan huyen y se desvanecen.
  for (const f of enemies)
    if (f.flee > 0) {
      f.flee = Math.max(0, f.flee - dt * 1.3);
      f.x += f.face * 230 * dt;
      f.animT += dt;
      if (f.flee <= 0) f.gone = true;
    }
  // Héroe sin control: termina su caída, mira al capitán y celebra con dos saltitos.
  player.animT += dt;
  player.flash -= dt;
  player.face = o.look || (e.x + e.w / 2 >= player.x + player.w / 2 ? 1 : -1);
  const wasGround = player.ground;
  if (player.ground && t >= OUTRO.cheer + o.hops * 0.55 && o.hops < 2) {
    o.hops++;
    player.vy = -360;
    player.ground = false;
    spawnFx("dust", "puff", player.x + player.w / 2, player.y + player.h - 6);
    tone(620 + o.hops * 160);
  }
  fallPlayer(dt, wasGround);
  setAnim(player, player.ground ? "idle" : player.vy < 0 ? "jump" : "fall");
  followLlama(dt);
  updateParticles(dt);
  updateLlama(dt);
  updateFx(dt);
  followCam(dt);
  if (outroDone()) win();
}
// Morrión suelto: vuela girando, rebota una vez y queda en el suelo balanceándose.
function updateHelm(h, dt) {
  if (h.bounces >= 2) {
    h.rock += dt;
    h.rot = Math.sin(h.rock * 9) * 0.35 * Math.exp(-h.rock * 2.5);
    return;
  }
  h.vy += 1500 * dt;
  h.x += h.vx * dt;
  h.y += h.vy * dt;
  h.rot += h.spin * dt;
  const floor = GROUND - 9;
  if (h.y < floor || h.vy < 0) return;
  h.y = floor;
  h.bounces++;
  spawnFx("dust", "puff", h.x, GROUND - 2);
  tone(h.bounces === 1 ? 900 : 760);
  if (h.bounces === 1) {
    h.vy = -260;
    h.vx *= 0.45;
    h.spin *= 0.6;
  } else {
    h.vx = 0;
    h.rock = 0;
    h.rot = 0;
  }
}
// Sacudida de pantalla (px) durante la escena; nula con «reducir movimiento».
function outroShake() {
  const o = world && world.outro;
  if (!o || o.shake <= 0 || reducedMotion() || state !== "playing") return [0, 0];
  const a = Math.min(4, 4 * o.shake * 4);
  return [Math.round(Math.sin(o.t * 97) * a), Math.round(Math.cos(o.t * 71) * a * 0.6)];
}
// Sacudida corta de los golpes (amplitud que decae; nada con «reducir movimiento»).
function hitShake() {
  if (shakeT <= 0 || state !== "playing" || reducedMotion()) return [0, 0];
  const a = shakeMag * Math.min(1, shakeT / 0.12);
  return [Math.round((Math.random() * 2 - 1) * a), Math.round((Math.random() * 2 - 1) * a * 0.6)];
}
// Morrión en vuelo y estrellitas sobre el capitán tumbado (coordenadas del mundo).
function drawOutro() {
  const o = world && world.outro;
  if (!o) return;
  const h = o.helm;
  if (h) {
    if (SP) {
      resetSpr();
      SPR.rotation = h.rot;
      sprite("morion", "spin", 0, h.x - 20, h.y - 10, 40, 20, o.back);
    } else rect(h.x - 14, h.y - 6, 28, 12, "#b4b3a2");
  }
  if (!o.landed) return;
  const e = o.boss,
    hx = e.x + e.w / 2 + o.back * 32,
    hy = GROUND - 46,
    spin = reducedMotion() ? 0 : renderT * 5;
  for (let i = 0; i < 3; i++) {
    const a = spin + (i * Math.PI * 2) / 3,
      sx = Math.round(hx + Math.cos(a) * 20),
      sy = Math.round(hy + Math.sin(a) * 6);
    rect(sx - 4, sy - 1, 10, 4, "#0B080D");
    rect(sx - 1, sy - 4, 4, 10, "#0B080D");
    rect(sx - 3, sy, 8, 2, "#F2C14E");
    rect(sx, sy - 3, 2, 8, "#F2C14E");
    rect(sx, sy, 2, 2, "#FFF5B8");
  }
}
// Destello del golpe final y «¡VICTORIA!» en grande (coordenadas de pantalla).
function drawOutroScreen() {
  const o = world && world.outro;
  if (!o || state !== "playing") return;
  const quick = reducedMotion();
  if (!quick && o.t < 0.09) {
    ctx.globalAlpha = 0.45;
    rect(0, 0, W, H, "#FFF5DC");
    ctx.globalAlpha = 1;
  }
  if (STAGE_CONFIG.chapters) drawFinale();
  if (o.t < OUTRO.cheer) return;
  const cheer = STAGE_CONFIG.cheer || "¡VICTORIA!",
    // Si después hay diálogo, el grito se retira para dejarlo leer.
    out = STAGE_CONFIG.outroEnd ? Math.max(0, Math.min(1, (3.3 - o.t) * 3)) : 1,
    k = quick ? 1 : Math.min(1, (o.t - OUTRO.cheer) / 0.18),
    sc = quick ? 1 : 1.5 - 0.5 * k;
  if (STAGE_CONFIG.outroEnd && !out) return drawNotice(COARSE && COARSE.matches ? "Toca para seguir" : "Enter: seguir", inFinale() ? 484 : NOTICE_Y, "#A39B90");
  ctx.save();
  ctx.globalAlpha = k * out;
  ctx.translate(W / 2, 170);
  ctx.scale(sc, sc);
  ctx.font = "96px 'Jersey 10', 'Pixelify Sans', ui-monospace, monospace"; // como los títulos
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "miter";
  ctx.fillStyle = "#0B080D";
  ctx.fillText(cheer, 5, 6);
  ctx.lineWidth = 6;
  ctx.strokeStyle = "#0B080D";
  ctx.strokeText(cheer, 0, 0);
  ctx.fillStyle = "#A8301F";
  ctx.fillText(cheer, 0, 3);
  ctx.fillStyle = "#F2C14E";
  ctx.fillText(cheer, 0, 0);
  ctx.restore();
}
// Macana: golpe corto de respaldo cuando la manta está vacía (el jefe siempre es vencible).
const MELEE = { reach: 50, damage: 1, cool: 0.42 };
function melee() {
  if (player.cool > 0) return;
  player.cool = MELEE.cool;
  player.weapon = "J";
  player.melee = 0.16;
  restartAnim(player, "throw");
  player.throwT = animDur("hero", "throw", 0.3);
  const box = meleeBox();
  let hitAny = false;
  for (const e of enemies)
    if (!e.dead && hitsEnemy(box, e)) {
      hitAny = true;
      damageEnemy(e, MELEE.damage, player.face * 300, box.x + box.w / 2, box.y + 20);
      if (state !== "playing") break;
    }
  tone(hitAny ? 180 : 420);
}
function meleeBox() {
  const cx = player.x + player.w / 2;
  return {
    x: player.face > 0 ? cx : cx - MELEE.reach,
    y: player.y + 6,
    w: MELEE.reach,
    h: player.h - 10,
  };
}
// Boleadora: tiro en arco, pocas unidades, aturde (no mata de un golpe).
function throwBola() {
  if (player.cool > 0 || player.bola <= 0) return;
  player.bola--;
  world.shots++;
  player.cool = 0.5;
  player.weapon = "L";
  restartAnim(player, "throw");
  player.throwT = animDur("hero", "throw", 0.3);
  shots.push({
    x: player.x + 14,
    y: player.y + 18,
    vx: player.face * 430,
    vy: -180,
    w: 16,
    h: 16,
    life: 1.6,
    good: true,
    damage: 1,
    bola: true,
  });
  tone(380);
}
function damageEnemy(e, dmg, vx, fxX, fxY, spark = "hit_spark") {
  if (FOES[e.type].floor) dmg = Math.max(0, Math.min(dmg, e.hp - FOES[e.type].floor(e)));
  e.hp -= dmg;
  e.flash = 0.12;
  spawnFx(spark, "burst", fxX, fxY);
  if (e.hp > 0) kick(dmg >= 3 ? 0.06 : 0.035, dmg >= 3 ? 4 : 2, 0.12);
  else if (!isBoss(e)) kick(0.075, 5, 0.2); // el jefe tiene su propia escena
  if (e.hp <= 0) {
    if (e.raid) world.houses[e.raid.h].down[e.raid.i] = true;
    e.dead = true;
    e.wind = 0;
    defeat(e, vx);
    score += isBoss(e) ? 1000 : 100;
    if (!FOES[e.type].yields) burst(e.x, e.y, "#d6c5a3", 22);
    tone(700);
    if (isBoss(e)) startOutro(e);
    // De vez en cuando (una de cada dos victorias) la llama levanta la cabeza, orgullosa.
    else if (world.kills++ % 2 === 0) llamaReact("proud", 0.9);
  } else if (FOES[e.type].half && !e.halved && e.hp <= e.max / 2) {
    e.halved = true;
    FOES[e.type].half(e);
  }
}
function shoot(fire) {
  if (!fire && player.ammo <= 0) return melee();
  if (player.cool > 0 || player.ammo <= 0 || (fire && player.fire <= 0)) return;
  player.ammo--;
  world.shots++;
  if (fire) player.fire--;
  player.weapon = fire ? "K" : "J";
  player.cool = fire ? 0.65 : 0.24;
  restartAnim(player, "throw");
  player.throwT = animDur("hero", "throw", 0.3);
  // Desde lo alto (en el aire o sobre una terraza) la piedra cae en arco hacia los de abajo;
  // desde el suelo sigue recta a la altura del pecho, como siempre.
  const arc = player.y + player.h < GROUND - STONE_ARC.above;
  shots.push({
    x: player.x + 14,
    y: player.y + 23,
    vx: player.face * 620,
    vy: arc ? arcVy(player.x + 14, player.y + 23) : fire ? -70 : 0,
    life: 1.4,
    good: true,
    damage: fire ? 5 : 1,
    fire,
    arc,
  });
  tone(fire ? 220 : 520);
}
// Caída de la piedra lanzada desde lo alto: apunta al pecho del enemigo visible más cercano
// que esté delante y debajo (ayuda suave, con tope); sin objetivo, una caída por defecto.
function arcVy(x, y) {
  let best = null;
  for (const e of enemies) {
    if (e.dead || e.mode === "aboard" || !onScreen(e)) continue;
    const dx = (e.x + e.w / 2 - x) * player.face;
    if (dx < STONE_ARC.minReach || dx > STONE_ARC.maxReach || e.y + e.h / 2 <= y) continue;
    if (!best || dx < best.dx) best = { dx, e };
  }
  if (!best) return STONE_ARC.vy;
  const t = best.dx / 620,
    drop = best.e.y + best.e.h / 2 - (y + 4);
  return Math.max(-200, Math.min(STONE_ARC.maxVy, (drop - 0.5 * STONE_ARC.gravity * t * t) / t));
}
function overlap(a, b) {
  return a.x < b.x + b.w && a.x + (a.w || 8) > b.x && a.y < b.y + b.h && a.y + (a.h || 8) > b.y;
}
// Impacto de proyectil aliado: como overlap(), pero con la zona de impacto ampliada hacia arriba.
function hitsEnemy(s, e) {
  const top = e.y - (e.hurtPad || 0);
  return s.x < e.x + e.w && s.x + (s.w || 8) > e.x && s.y < e.y + e.h && s.y + (s.h || 8) > top;
}
// Enemigo visible en la ventana de cámara (con margen interior) y a distancia de tiro.
function canFire(e) {
  return onScreen(e) && Math.abs(e.x + e.w / 2 - (player.x + player.w / 2)) < FIRE_RANGE;
}
function onScreen(e) {
  return e.x + e.w > cam + FIRE_MARGIN && e.x < cam + W - FIRE_MARGIN;
}
function arenaLive() {
  return enemies.some((e) => isBoss(e) && !e.dead);
}
function nearPile() {
  return piles.findIndex((x) => Math.abs(player.x - x) < 85);
}
function nearLlama() {
  return Math.abs(player.x + player.w / 2 - (world.llama + 18)) < LLAMA_RANGE;
}
// Recarga desde las alforjas: +LLAMA_REFILL piedras (con tope) y una carga menos.
function llamaReload() {
  if (!nearLlama() || world.loads <= 0 || player.ammo >= MAX_AMMO) return false;
  player.ammo = Math.min(MAX_AMMO, player.ammo + difficulty.refill);
  world.loads--;
  tone(600);
  spawnFx("dust", "puff", world.llama + 18, GROUND - 40);
  return true;
}
// ---------------------------------------------------------------------------
// Escupitajo de la llama. Pulsar H (o el botón táctil) ordena un escupitajo; mantenerla no
// repite. La carga se gasta al dar la orden (con objetivo válido) y el proyectil sale
// SPIT.lead s después, cuando la llama termina de inflar los cachetes.
function rechargeLlamaSpit(dt) {
  if (world.spitCharges >= SPIT.max) {
    world.spitRecharge = 0;
    return;
  }
  world.spitRecharge += dt;
  if (world.spitRecharge >= SPIT.recharge) {
    world.spitCharges++;
    world.spitRecharge = world.spitCharges < SPIT.max ? world.spitRecharge - SPIT.recharge : 0;
    sfx("recharge");
  }
}
function canLlamaSpit() {
  return (
    state === "playing" &&
    player.hp > 0 &&
    world.spitCharges > 0 &&
    world.spitCool <= 0 &&
    !world.spitPending
  );
}
const LLAMA_MID = 18; // centro de la llama respecto a world.llama
// Boca de la llama mirando en el sentido dir (la cabeza va delante y arriba).
function llamaMouth(dir) {
  return { x: world.llama + LLAMA_MID + dir * 30, y: GROUND - 84 - llamaHop() };
}
// ¿Hay un obstáculo sólido entre x0 y x1 a la altura del escupitajo?
function spitBlocked(x0, x1) {
  const a = Math.min(x0, x1),
    b = Math.max(x0, x1);
  return SOLIDS.some((s) => s.x < b && s.x + s.w > a && s.y < GROUND - 30 && s.y + s.h > GROUND - 90);
}
// Altura de la cara de cada enemigo (adonde apunta el escupitajo).
function faceY(e) {
  return e.y + FOES[e.type].face[1];
}
function faceX(e) {
  const f = e.face >= 0 ? 1 : -1;
  return e.x + e.w / 2 + f * FOES[e.type].face[0];
}
// Enemigo vivo y visible más cercano a la llama (distancia al borde), sin obstáculos.
function findLlamaTarget() {
  const lx = world.llama + LLAMA_MID;
  let best = null,
    bestD = Infinity;
  for (const e of enemies) {
    if (e.dead || e.mode === "aboard" || !onScreen(e)) continue;
    const d = Math.max(0, e.x - lx, lx - (e.x + e.w));
    if (d > SPIT.range || d >= bestD) continue;
    const dir = e.x + e.w / 2 >= lx ? 1 : -1;
    if (spitBlocked(llamaMouth(dir).x, e.x + e.w / 2)) continue;
    best = e;
    bestD = d;
  }
  return best;
}
// Da la orden de escupir. auto = rescate automático (no cuenta como uso del jugador).
function activateLlamaSpit(auto = false) {
  if (!canLlamaSpit()) return false;
  const target = burningNearLlama() || findLlamaTarget();
  if (!target) return false; // sin objetivo no se gasta la carga
  const dir = target.x + target.w / 2 >= world.llama + LLAMA_MID ? 1 : -1;
  world.spitCharges--;
  world.spitCool = SPIT.gap;
  world.spitPending = { t: SPIT.lead, target, dir };
  if (!auto) world.spitUsed = true;
  llamaS.face = dir; // gira hacia el objetivo…
  llamaS.react = "";
  llamaS.reactT = 0;
  restartAnim(llamaS, "spit"); // …levanta la cabeza e infla los cachetes
  llamaS.spitT = 0;
  return true;
}
// Sale el escupitajo: arco corto desde la boca hasta la cara del objetivo.
function releaseLlamaSpit(p) {
  const m = llamaMouth(p.dir),
    e = p.target,
    alive = e && !e.dead;
  const tx = alive ? e.x + e.w / 2 : m.x + p.dir * SPIT.range,
    ty = !alive ? m.y + 30 : e.house ? e.y : faceY(e);
  const t = Math.max(0.12, Math.abs(tx - m.x) / SPIT.speed);
  shots.push({
    x: m.x - 6,
    y: m.y - 5,
    w: 12,
    h: 10,
    vx: p.dir * SPIT.speed,
    vy: (ty - m.y - 0.5 * SPIT.gravity * t * t) / t,
    life: t + 0.3,
    good: true,
    damage: SPIT.damage,
    spit: true,
    house: e && e.house,
  });
  sfx("spit");
  for (let i = 0; i < 4; i++)
    particles.push({
      x: m.x,
      y: m.y,
      vx: p.dir * (60 + Math.random() * 90),
      vy: -40 - Math.random() * 80,
      t: 0.3,
      color: i % 2 ? "#c3eaa8" : "#79b46b",
    });
}
function updateLlamaSpit(dt) {
  world.spitCool -= dt;
  rechargeLlamaSpit(dt);
  const pressed = keys.has("KeyH") && !world.spitHeld;
  world.spitHeld = keys.has("KeyH");
  if (pressed && !activateLlamaSpit() && world.spitCharges > 0 && !world.spitPending)
    llamaReact("look", 0.6); // sin nadie a quien escupir: mira alrededor (no gasta carga)
  tryAutomaticLlamaRescue();
  const p = world.spitPending;
  if (p && (p.t -= dt) <= 0) {
    world.spitPending = null;
    releaseLlamaSpit(p);
  }
}
// Salpicadura verde (partículas + efecto de arte) y «¡plaf!».
function splash(x, y, n = 10) {
  for (let i = 0; i < n; i++)
    particles.push({
      x,
      y,
      vx: (Math.random() - 0.5) * 220,
      vy: -Math.random() * 200,
      t: 0.45,
      color: i % 3 ? "#c3eaa8" : "#79b46b",
    });
  sfx("splat");
}
// Impacto en un enemigo: 1 de daño, aturdimiento corto (sin acumularse), retroceso,
// mancha en la cara y reacción cómica. El capitán reacciona a lo grande la primera vez.
function applySpitImpact(e, s) {
  world.llamaHits++;
  const dir = s.vx >= 0 ? 1 : -1;
  e.face = -dir; // mira hacia la llama
  const x = faceX(e),
    y = faceY(e);
  splash(x, y);
  const boss = isBoss(e),
    first = boss && !e.spatOnce;
  damageEnemy(e, SPIT.damage, s.vx, x, y, "splat");
  if (e.dead || state !== "playing") return;
  e.stun = Math.max(e.stun, boss ? (first ? SPIT.bossFirstStun : SPIT.bossStun) : SPIT.stun);
  e.wind = 0;
  e.lunge = 0;
  e.spat = SPIT.splat;
  e.huff = e.stun + SPIT.huff;
  if (e.mode !== "charge") e.x += dir * (boss ? 6 : 10); // retrocede un poco
  if (FOES[e.type].modes) e.mode = "recover";
  restartAnim(e, "spat");
  if (first) {
    e.spatOnce = true;
    say(e, FOES[e.type].spatLine, 1.8);
    sfx("grumble");
    llamaReact("proud", 1.4); // la llama levanta la cabeza, orgullosa
  } else if (!boss && e.type !== 0) say(e, "¡Puaj!", 0.8);
}
function say(e, text, t) {
  world.speech = world.speech.filter((b) => b.e !== e);
  world.speech.push({ e, text, t });
}
// Rescate automático: si el jugador llega al capitán sin haber escupido en esta vida, la
// llama escupe una vez sola y enseña la habilidad. Solo una vez por partida.
const COARSE =
  typeof window.matchMedia === "function" ? window.matchMedia("(pointer: coarse)") : null;
function rescueTip() {
  return COARSE && COARSE.matches
    ? "¡Tu llama también sabe defenderse! Toca el botón LLAMA para ayudarla"
    : "¡Tu llama también sabe defenderse! Pulsa H para ayudarla";
}
function tryAutomaticLlamaRescue() {
  if (world.spitRescueUsed || world.spitUsed || !canLlamaSpit()) return false;
  if (player.x < piles[ARENA_PILE]) return false; // aún no llegó al enfrentamiento final
  const boss = enemies.find((e) => isBoss(e) && !e.dead);
  if (!boss || findLlamaTarget() !== boss || !activateLlamaSpit(true)) return false;
  world.spitRescueUsed = true;
  world.tip = { text: rescueTip(), t: 4.5 };
  return true;
}
// Gestos de la llama (sorpresa, orgullo, celebración…): secundarios, nunca cortan un escupitajo.
function llamaReact(anim, dur, face) {
  if (!world || !llamaS) return;
  const spitting = llamaS.anim === "spit" && llamaS.spitT < animDur("llama", "spit", 0.5);
  llamaS.react = anim;
  llamaS.reactT = dur;
  if (spitting) return;
  if (face) llamaS.face = face;
  restartAnim(llamaS, anim);
}
function update(dt) {
  // Escena de la caída del capitán: sin control ni reloj de partida (ver updateOutro).
  if (world.outro) return updateOutro(dt);
  if (talking()) {
    // Todo espera a que el jugador termine de leer; solo respiran el héroe y su llama.
    world.story.t += dt;
    llamaS.animT += dt;
    if (player.anim === "idle") player.animT += dt;
    return;
  }
  world.time += dt;
  updateStory(dt);
  if (!world.bossTold && player.x > piles[ARENA_PILE] - 60 && arenaLive()) {
    world.bossTold = true;
    if (world.houses.length) world.tip = null; // el aviso de la última casa no tapa el diálogo
    if (!bossSeen.has(STAGE_CONFIG.id))
      tell(STORY[STAGE_CONFIG.id + "_boss"] ? STAGE_CONFIG.id + "_boss" : "boss");
  }
  if (world.flood) world.flood.t += dt;
  updateWaves(dt);
  updateHouses(dt);
  updatePort(dt);
  if (state !== "playing") return; // cayó el refugio
  if (!world.optionalCompleted && overlap(player, STAGE_CONFIG.optional)) {
    world.optionalCompleted = true;
    score += 300;
    player.fire += 1;
    world.tip = { text: STAGE_CONFIG.optionalTip, t: 4 };
    tone(850);
  }
  player.cool -= dt;
  player.inv -= dt;
  player.animT += dt;
  player.throwT -= dt;
  player.flash -= dt;
  player.melee -= dt;
  const wasGround = player.ground;
  let direction =
    (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0) -
    (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0);
  if (player.hp <= 0) direction = 0;
  // Aceleración y frenado cortos: arranque ágil sin patinar ni frenar en seco.
  const rate = !direction ? MOVE.decel : player.vx * direction < 0 ? MOVE.turn : MOVE.accel;
  // En el agua de la llanura inundada el héroe avanza más despacio.
  const wade = inWater(player) ? RIDER.heroWade : 1;
  player.vx = approach(player.vx, direction * MOVE.speed * wade, rate * (player.ground ? 1 : MOVE.air) * dt);
  const wall = rightWall();
  player.x = Math.max(LEFT_WALL, Math.min(wall, player.x + (player.vx + player.kb) * dt));
  if ((player.x <= LEFT_WALL && player.vx < 0) || (player.x >= wall && player.vx > 0)) player.vx = 0;
  player.kb *= Math.max(0, 1 - 7 * dt);
  if (Math.abs(player.kb) < 5) player.kb = 0;
  if (direction) player.face = direction;
  // Salto: se guarda la pulsación (buffer) y vale un instante tras dejar el borde (coyote).
  const jumpDown = keys.has("Space") || keys.has("ArrowUp") || keys.has("KeyW");
  if (jumpDown && !player.jumpHeld) player.jumpBuf = MOVE.buffer;
  player.jumpHeld = jumpDown;
  player.coyote = player.ground ? MOVE.coyote : player.coyote - dt;
  if (player.jumpBuf > 0 && player.coyote > 0 && player.hp > 0) {
    player.vy = -MOVE.jump;
    player.ground = false;
    player.jumping = true;
    player.jumpBuf = player.coyote = 0;
    spawnFx("dust", "puff", player.x + player.w / 2, player.y + player.h - 6);
    tone(300);
  }
  player.jumpBuf -= dt;
  // Soltar pronto = salto corto.
  if (player.jumping && !jumpDown && player.vy < -MOVE.cut) player.vy = -MOVE.cut;
  fallPlayer(dt, wasGround);
  if (keys.has("KeyJ")) shoot(false);
  if (keys.has("KeyK")) shoot(true);
  if (keys.has("KeyL")) throwBola();
  const pi = nearPile();
  if (pi >= 0 && pi > world.cpPile && !raidBefore(piles[pi])) {
    // Apacheta nueva: se convierte en el punto de reaparición (bandera izada).
    world.cpPile = pi;
    world.checkpoint = piles[pi];
    world.loads = LLAMA_LOADS; // la llama repone sus alforjas en la apacheta
    tone(620);
    spawnFx("dust", "puff", piles[pi] + 5, GROUND - 6);
  }
  const ePressed = keys.has("KeyE") && !world.eHeld;
  world.eHeld = keys.has("KeyE");
  if (pi === ARENA_PILE && arenaLive()) {
    // En la arena, con el capitán vivo, la apacheta recarga una sola vez por vida y con
    // una pulsación (no se puede mantener E para piedras y boleadoras infinitas).
    if (ePressed && world.arenaReloads > 0) {
      world.arenaReloads--;
      player.ammo = MAX_AMMO;
      player.bola = Math.max(player.bola, MAX_BOLA);
      tone(600);
    }
  } else if (keys.has("KeyE") && pi >= 0) {
    player.ammo = MAX_AMMO;
    player.bola = Math.max(player.bola, MAX_BOLA);
  } else if (ePressed) llamaReload();
  followLlama(dt);
  if (player.hp > 0) updateLlamaSpit(dt);
  if (world.tip && (world.tip.t -= dt) <= 0) world.tip = null;
  for (const b of world.speech) b.t -= dt;
  world.speech = world.speech.filter((b) => b.t > 0 && !b.e.dead);
  for (const e of enemies) {
    if (e.dead) continue;
    // Los estados temporales corren aunque el enemigo esté fuera de la ventana de activación.
    e.stun -= dt;
    e.spat -= dt;
    e.huff -= dt;
    if (Math.abs(e.x - player.x) > 850 && !e.raid) {
      e.wind = 0; // un ataque pendiente no se dispara al volver
      e.lunge = 0;
      continue;
    }
    const dir = player.x > e.x ? 1 : -1;
    e.cool -= dt * difficulty.attacks;
    e.animT += dt;
    e.flash -= dt;
    const touching = overlap(player, e) && !hiddenFoe(e) && e.mode !== "aboard";
    if (e.stun > 0) {
      // Aturdido (boleadora o escupitajo): ni se mueve ni ataca (sí hace daño al tocarlo).
      e.wind = 0;
      e.lunge = 0;
      if (e.mode === "charge" || (e.mode && FOES[e.type].stops)) e.mode = "recover";
      if (e.air) scoutFall(e, dt);
      if (e.anim !== "spat") setAnim(e, isBoss(e) ? "hurt" : "stunned");
    } else if (!raidMarch(e, dt)) FOES[e.type].update(e, dir, dt, touching);
    if (gaps.length) keepOnLand(e);
    if (touching && hit(e.x + e.w / 2, e.mode === "charge" ? 420 : isBoss(e) ? 340 : 260) && e.type === 0) {
      // El perro que muerde se aparta un rato (no encadena mordiscos).
      e.cool = DOG.sated;
      e.lunge = 0;
      e.wind = 0;
    }
  }
  for (const s of shots) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    if (s.arc) {
      s.vy += STONE_ARC.gravity * dt;
      // Contra el suelo se rompe en polvo (no sigue rodando por debajo de los enemigos).
      if (s.y + 8 > (overGap(s.x, 8) ? H : GROUND)) {
        s.life = 0;
        if (s.fire) flame(s.x + 4, GROUND - 6);
        else burst(s.x, GROUND - 4, "#c9b58a", 4);
        continue;
      }
    }
    if (world.fires.length) {
      if (s.good) igniteStone(s);
      if (portHit(s)) continue;
    }
    if (s.fire) {
      if (!s.arc && !s.guided) s.vy += 200 * dt;
      // Estela de brasas (barata: una partícula corta por fotograma como mucho).
      if (s.good && Math.random() < 0.7)
        addParticle({ x: s.x + 4, y: s.y + 4, vx: -s.vx * 0.06 + (Math.random() - 0.5) * 30, vy: -30 - Math.random() * 40, t: 0.28, life: 0.28, g: -40, s: 3 + Math.random() * 3, color: Math.random() < 0.5 ? "#ffc93c" : "#ff7b1c" });
    }
    // Una piedra lanzada desde un tramo hundido se rompe contra la orilla.
    if (s.good && gaps.length && s.y > GROUND + 4 && !overGap(s.x, 8)) {
      s.life = 0;
      burst(s.x, s.y, "#c9b58a", 4);
      continue;
    }
    if (s.lob && lobStep(s, dt)) continue;
    if (s.bola) {
      s.vy += 700 * dt;
      if (s.y > GROUND - 6) s.life = 0;
    }
    if (s.spit) {
      s.vy += SPIT.gravity * dt;
      if (s.house && overlap(s, roofBox(s.house))) {
        s.life = 0;
        douse(s.house, HOUSE.spit);
        splash(s.x + s.w / 2, s.y, 8);
        continue;
      }
      // Contra el suelo o un obstáculo sólido: se aplasta ahí (no lo atraviesa).
      if (s.y + s.h > GROUND || SOLIDS.some((o) => overlap(s, o))) {
        s.life = 0;
        splash(s.x + s.w / 2, Math.min(s.y + s.h / 2, GROUND - 4), 6);
        continue;
      }
    }
    s.life -= dt;
    if (s.life <= 0) continue;
    if (s.good) {
      if (!s.spit && world.houses.length && knockTorch(s)) continue;
      for (const e of enemies)
        if (!e.dead && e.mode !== "aboard" && hitsEnemy(s, e)) {
          s.life = 0;
          if (s.spit) {
            applySpitImpact(e, s);
            break;
          }
          if (FOES[e.type].blocks && FOES[e.type].blocks(e, s)) break;
          world.hits++;
          if (s.fire) flame(s.x + 4, s.y + 4);
          else burst(s.x, s.y, "#eddb9c", 5);
          if (s.bola) {
            e.stun = isBoss(e) ? 0.7 : 2;
            e.wind = 0;
            e.lunge = 0;
            restartAnim(e, isBoss(e) ? "hurt" : "stunned");
          }
          damageEnemy(e, s.damage, s.vx, s.x + 4, s.y + 4);
          break;
        }
    } else if (overlap(s, player)) {
      s.life = 0;
      hit(s.x - s.vx, 160);
    }
  }
  shots = shots.filter((s) => s.life > 0);
  updateParticles(dt);
  updateLlama(dt);
  heroAnim(direction);
  updateFx(dt);
  followCam(dt);
  resolveDeath();
}
function approach(v, target, step) {
  return v < target ? Math.min(target, v + step) : Math.max(target, v - step);
}
// Partículas: polvo, chispas y brasas (tamaño, gravedad y vida propios; con tope).
const MAX_PARTICLES = 180;
function updateParticles(dt) {
  let n = 0;
  for (const p of particles) {
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += (p.g ?? 700) * dt;
    if (p.drag) p.vx *= Math.max(0, 1 - p.drag * dt);
    if ((p.t -= dt) > 0) particles[n++] = p;
  }
  particles.length = n;
}
function addParticle(p) {
  if (particles.length < MAX_PARTICLES) particles.push(p);
}
// Derrota: nube de polvo y estrellitas de caricatura (sin sangre).
function puff(x, y, big = false) {
  const n = big ? 14 : 9;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.random() * 0.4;
    const v = 70 + Math.random() * 90;
    addParticle({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6 - 30, t: 0.45 + Math.random() * 0.25, life: 0.7, g: -40, drag: 4, s: 6 + Math.random() * 6, color: i % 2 ? "#e8dcc0" : "#cdbd99" });
  }
  for (let i = 0; i < (big ? 6 : 4); i++)
    addParticle({ x, y: y - 10, vx: (Math.random() - 0.5) * 220, vy: -180 - Math.random() * 140, t: 0.6, life: 0.6, g: 520, s: 4, color: i % 2 ? "#f6d24c" : "#fff5b8", star: true });
}
// ---------------------------------------------------------------------------
// Cañones y puentes de sogas (etapa III; sin `gaps` nada de esto actúa).
const ROPE = {
  sink: 58, // px/s que baja un tramo con peso
  rise: 90, // px/s que recupera al soltarlo
  max: 100, // más abajo ya se está en el río
  river: 84, // px bajo el suelo a los que el agua arrastra al héroe
  step: 14, // desnivel que se salva andando al llegar a la orilla
};
// Cañón que queda entero bajo un cuerpo de ancho w (en el borde aún se pisa tierra).
function overGap(x, w) {
  for (const g of gaps) if (x >= g.x && x + w <= g.x + g.w) return g;
  return null;
}
function updateRopes(dt) {
  platforms.forEach((p, i) => {
    if (!p.rope) return;
    const y0 = STAGE_CONFIG.platforms[i].y,
      loaded = player.on === p;
    p.y = loaded ? Math.min(y0 + ROPE.max, p.y + ROPE.sink * dt) : Math.max(y0, p.y - ROPE.rise * dt);
    if (loaded && player.vy >= 0) player.y = p.y - player.h; // el tramo lo lleva consigo
  });
}
// El río lo arrastra: un corazón y vuelta a la última orilla pisada. Solo perdona a quien cae
// protegido por otro golpe o recién reaparecido: su propio rescate no protege de volver a caer,
// o tirarse una y otra vez daría invulnerabilidad sin fin.
function riverSweep() {
  if (player.swept) player.inv = 0;
  splashWater(player.x + player.w / 2, GROUND + ROPE.river, 16);
  tone(110);
  hit(null);
  Object.assign(player, { x: world.safeX, y: GROUND - player.h, vx: 0, vy: 0, kb: 0, on: null, gap: null, ground: true, jumping: false });
  player.inv = Math.max(player.inv, 1.5);
  player.swept = true;
}
function splashWater(x, y, n) {
  for (let i = 0; i < n; i++)
    addParticle({ x: x + (Math.random() - 0.5) * 24, y, vx: (Math.random() - 0.5) * 160, vy: -120 - Math.random() * 200, t: 0.6, life: 0.6, s: 3 + Math.random() * 3, color: i % 3 ? "#8bbde2" : "#ffffff" });
}
// Orilla segura dentro de la tierra firme que contiene x (null si x está sobre un cañón).
function shoreX(x, w) {
  const l = lands.find((q) => x + w / 2 >= q.x && x + w / 2 <= q.x + q.w);
  return l ? Math.max(l.x + 8, Math.min(l.x + l.w - w - 8, x)) : null;
}
// Los enemigos no salen de la tierra firme de su puesto.
function keepOnLand(e) {
  const l = lands.find((q) => e.home >= q.x && e.home <= q.x + q.w);
  if (l) e.x = Math.max(l.x + 4, Math.min(l.x + l.w - e.w - 4, e.x));
}
// La llama espera en la orilla y cruza cada cañón de un salto.
function followLlama(dt) {
  let to = player.x - 80;
  const g = gaps.find((q) => to + LLAMA_MID > q.x - 26 && to + LLAMA_MID < q.x + q.w + 26);
  if (g) to = player.x > g.x + g.w ? g.x + g.w + 26 - LLAMA_MID : g.x - 26 - LLAMA_MID;
  // Volviendo atrás en la salida, la llama se adelanta: si no, se le pondría encima al héroe.
  if (player.x < START_X) to += Math.min(0, player.vx) / 3;
  world.llama += (to - world.llama) * dt * 3;
}
function llamaHop() {
  const c = world.llama + LLAMA_MID,
    g = gaps.find((q) => c > q.x - 20 && c < q.x + q.w + 20);
  return g ? Math.sin((Math.PI * (c - g.x + 20)) / (g.w + 40)) * Math.min(120, 40 + g.w * 0.2) : 0;
}
// Gravedad del héroe y apoyo en el suelo o en una terraza (polvo al aterrizar).
function fallPlayer(dt, wasGround) {
  if (gaps.length) {
    updateRopes(dt);
    // Por debajo del borde, las paredes del cañón no dejan volver andando a la orilla.
    const g = player.gap;
    if (g && player.y + player.h > GROUND + ROPE.step) {
      const x = Math.max(g.x, Math.min(g.x + g.w - player.w, player.x));
      if (x !== player.x) player.vx = player.kb = 0;
      player.x = x;
    }
    player.gap = overGap(player.x, player.w);
  }
  const old = player.y + player.h;
  player.vy += 1250 * dt;
  player.y += player.vy * dt;
  player.ground = false;
  let floor = player.gap ? Infinity : GROUND;
  player.on = null;
  for (const p of platforms)
    if (
      player.x + player.w > p.x &&
      player.x < p.x + p.w &&
      old <= p.y + 2 &&
      player.y + player.h >= p.y &&
      player.vy >= 0 &&
      p.y < floor
    ) {
      floor = p.y;
      player.on = p;
    }
  if (player.y + player.h >= floor) {
    player.y = floor - player.h;
    player.vy = 0;
    player.ground = true;
    player.jumping = false;
    if (!wasGround) spawnFx("dust", "puff", player.x + player.w / 2, player.y + player.h - 6);
    if (gaps.length && floor === GROUND) world.safeX = shoreX(player.x, player.w) ?? world.safeX;
  }
  // También a quien se quedó quieto sobre un tramo ya hundido.
  if (player.gap && player.y + player.h > GROUND + ROPE.river) riverSweep();
}
// Perro alano: corre hacia el héroe y muerde con una embestida corta (sin balas).
// Solo se activa al verse en pantalla (tras un instante de «alerta»), se agacha antes de
// embestir (wind) y, si muerde, se aparta un rato: quien sigue caminando pierde como mucho
// un corazón con él.
const DOG = {
  speed: 70,
  range: 150,
  notice: 0.7, // alerta al entrar en pantalla antes de correr
  wind: 0.28, // agachado antes de embestir
  lunge: 0.36,
  lungeV: 400,
  cool: 1.3,
  sated: 2.6, // tras morder: pausa larga antes de volver a embestir
};
function updateDog(e, dir, dt, touching) {
  if (e.lunge > 0) {
    e.lunge -= dt;
    e.x += e.lvx * dt;
    return;
  }
  if (e.wind > 0) {
    // Preparación visible: agachado (primer fotograma de 'lunge'), sin moverse.
    e.wind -= dt;
    e.face = e.wdir;
    e.animT = 0;
    if (e.wind > 0) return;
    e.lunge = DOG.lunge;
    e.lvx = e.wdir * DOG.lungeV * difficulty.speed;
    e.cool = DOG.cool + DOG.lunge;
    e.animT = 1 / 8; // salta al fotograma del salto
    spawnFx("dust", "puff", e.x + e.w / 2, e.y + e.h - 4);
    tone(240);
    return;
  }
  if (!e.aggro) {
    // Quieto (sentado) hasta verse en pantalla; luego un instante de alerta.
    setAnim(e, "idle");
    if (!canFire(e)) return;
    e.aggro = true;
    e.alert = DOG.notice;
    e.face = dir;
    return;
  }
  if (e.alert > 0) {
    // Alerta: mira al héroe sin moverse ni atacar.
    e.alert -= dt;
    e.face = dir;
    setAnim(e, "idle");
    return;
  }
  if (e.cool > DOG.cool + DOG.lunge) {
    // Recién ha mordido: se aparta trotando antes de volver a la carga.
    e.face = -dir;
    e.x -= dir * 60 * dt;
    setAnim(e, "run");
    return;
  }
  e.face = dir;
  const dx = Math.abs(e.x + e.w / 2 - (player.x + player.w / 2));
  if (e.cool <= 0 && dx < DOG.range && canFire(e) && player.hp > 0) {
    e.wind = DOG.wind;
    e.wdir = dir;
    restartAnim(e, "lunge");
    return;
  }
  // Tras morder se queda un instante quieto (ventana para contraatacar).
  if (!touching && e.cool < DOG.cool - 0.45) e.x += dir * DOG.speed * difficulty.speed * dt;
  if (e.anim !== "lunge" || e.animT > animDur("perro", "lunge", 0.375)) setAnim(e, "run");
}
// Piquero: cuerpo a cuerpo con la pica (sin balas). Patrulla; al ver al héroe se acerca,
// anuncia la estocada echando la pica atrás (PIQ.wind) y la lanza con un alcance largo
// por delante. Se puede saltar por encima o interrumpir con la boleadora.
const PIQ = {
  aggro: 320, // distancia (centros) a la que deja de patrullar
  speed: 62,
  patrol: 85, // semiancho de la patrulla alrededor de su puesto
  leash: 240, // no persigue más allá de su puesto ± leash
  reach: 64, // alcance de la pica por delante del cuerpo
  wind: 0.35, // retroceso visible antes de la estocada
  thrust: 0.3, // duración de la estocada
  active: [0.05, 0.24], // ventana con daño dentro de la estocada
  cool: 1.4,
};
// Caja de daño de la pica: franja a la altura de la cintura del héroe, delante del cuerpo.
function thrustBox(e) {
  const d = e.wdir >= 0 ? 1 : -1;
  return { x: d > 0 ? e.x + e.w : e.x - PIQ.reach, y: e.y + e.h - 42, w: PIQ.reach, h: 20 };
}
function updatePiquero(e, dir, dt, touching) {
  if (e.lunge > 0) {
    // Estocada en curso: solo hiere una vez y dentro de su ventana activa.
    e.lunge -= dt;
    e.face = e.wdir;
    const t = PIQ.thrust - e.lunge;
    if (!e.hitDone && t >= PIQ.active[0] && t <= PIQ.active[1] && overlap(player, thrustBox(e))) {
      e.hitDone = true;
      hit(e.x + e.w / 2, 300);
    }
    if (e.lunge <= 0) e.cool = PIQ.cool;
    return;
  }
  if (e.wind > 0) {
    e.wind -= dt;
    e.face = e.wdir;
    e.animT = 0; // pica atrás (primer fotograma de 'thrust')
    if (e.wind > 0) return;
    e.lunge = PIQ.thrust;
    e.hitDone = false;
    e.animT = 0.1; // fotogramas de empuje
    tone(200);
    return;
  }
  const pc = player.x + player.w / 2,
    ec = e.x + e.w / 2;
  const gap = dir > 0 ? player.x - (e.x + e.w) : e.x - (player.x + player.w);
  if (player.hp > 0 && canFire(e) && Math.abs(pc - ec) < PIQ.aggro) {
    e.face = dir;
    if (e.cool <= 0 && gap < PIQ.reach - 14) {
      e.wind = PIQ.wind;
      e.wdir = dir;
      restartAnim(e, "thrust");
      return;
    }
    const nx = e.x + dir * PIQ.speed * difficulty.speed * dt;
    if (!touching && gap > PIQ.reach - 26 && Math.abs(nx - e.home) < PIQ.leash) {
      e.x = nx;
      setAnim(e, "walk");
    } else if (e.anim !== "thrust" || e.animT > animDur("piquero", "thrust", 0.4)) setAnim(e, "idle");
    return;
  }
  // Patrulla de ida y vuelta alrededor de su puesto.
  if (e.x < e.home - PIQ.patrol) e.pdir = 1;
  else if (e.x > e.home + PIQ.patrol) e.pdir = -1;
  e.x += e.pdir * 40 * dt;
  e.face = e.pdir;
  setAnim(e, "walk");
}
// Arcabucero: el único soldado que dispara balas.
function updateArcabucero(e, dir) {
  enemyAnim(e, dir);
  if (e.cool > 0 || !canFire(e)) return;
  e.cool = 1.8;
  e.face = dir;
  restartAnim(e, "fire");
  spawnFx("muzzle_flash", "burst", dir > 0 ? e.x + e.w + 6 : e.x - 6, e.y + 20, dir);
  shots.push({ x: e.x, y: e.y + 22, vx: dir * 240 * difficulty.projectiles, vy: 0, life: 3, good: false });
}
function updateCapitan(e, dir, dt, touching) {
  if (!touching && e.wind <= 0) e.x += dir * 45 * difficulty.speed * dt;
  enemyAnim(e, dir);
  updateBoss(e, dir, dt);
}
// Capitán: anuncia cada disparo (pose 'shoot' + destello + marca de altura) y alterna
// disparos altos (quedarse en el suelo) y bajos (saltar). Fase 2 con <50 % de vida.
function updateBoss(e, dir, dt) {
  const p2 = e.hp <= e.max / 2;
  if (e.wind > 0) {
    e.wind -= dt;
    e.face = e.wdir;
    if (e.wind > 0) return;
    if (!canFire(e)) {
      // Salió de cámara durante la preparación: se cancela (nunca dispara sin verse).
      e.cool = 0.4;
      setAnim(e, "walk");
      return;
    }
    const y = e.pat === "high" ? e.y + 22 : e.y + 55;
    spawnFx("muzzle_flash", "burst", e.wdir > 0 ? e.x + e.w + 6 : e.x - 6, y + 4, e.wdir);
    shots.push({
      x: e.wdir > 0 ? e.x + e.w - 8 : e.x,
      y,
      vx: e.wdir * (p2 ? 330 : 300) * difficulty.projectiles,
      vy: 0,
      life: 3,
      good: false,
    });
    e.cool = p2 ? 0.95 : 1.35;
    tone(160);
    return;
  }
  if (e.cool <= 0 && canFire(e)) {
    e.pat = BOSS_PATTERN[e.shotN++ % BOSS_PATTERN.length];
    e.wind = p2 ? BOSS_WIND_P2 : BOSS_WIND;
    e.wdir = dir;
    e.face = dir;
    restartAnim(e, "shoot");
  }
}
// ---------------------------------------------------------------------------
// Hernando Pizarro a caballo (etapa II). Trota hacia el héroe; de cerca da una lanzada (al
// frente, o hacia arriba si el héroe está en un andén justo encima); de lejos se encabrita
// («¡Santiago!», el grito de guerra castellano) y carga al galope. La carga se esquiva
// subiendo a un andén: el caballo no sube terrazas. Tras cada carga se detiene a resollar.
// Con la mitad de vida, Manco Inca inunda la llanura: el caballo ya no puede cargar y
// avanza despacio con el agua a las rodillas (el héroe también va más lento en el agua).
const RIDER = {
  trot: 70,
  gallop: 430,
  rear: 0.85, // aviso antes de la carga (s)
  rearP2: 0.7,
  recover: 1.1, // resuello tras la carga
  thrust: 0.5, // aviso de la lanzada
  reach: 74, // alcance de la lanza al frente
  wadeK: 0.45, // velocidad del caballo en el agua
  heroWade: 0.75,
  chargeCool: 2.4,
};
const FLOOD = { depth: 24, rise: 2.5, before: 220 };
function floodLevel() {
  return world && world.flood ? Math.min(FLOOD.depth, (world.flood.t / FLOOD.rise) * FLOOD.depth) : 0;
}
function floodX0() {
  return piles[ARENA_PILE] - FLOOD.before;
}
function inWater(o) {
  return floodLevel() > 6 && o.x + o.w > floodX0() && o.y + o.h >= GROUND - 2;
}
function startFlood(e) {
  world.flood = { t: 0 };
  tell("flood");
  if (e.mode === "charge" || e.mode === "rear") {
    e.mode = "recover";
    e.wind = RIDER.recover;
    e.lvx = 0;
  }
  tone(240);
}
function riderBounds(e) {
  return [piles[ARENA_PILE] + 40, END - 30 - e.w];
}
// Zona que hiere la lanza (pura: la usan la lógica y las pruebas).
function lanceBox(e, up) {
  if (up) return { x: e.x + e.w / 2 - 50, y: GROUND - 160, w: 100, h: 80 };
  const f = e.wdir >= 0 ? 1 : -1;
  return { x: f > 0 ? e.x + e.w - 10 : e.x + 10 - RIDER.reach, y: GROUND - 120, w: RIDER.reach, h: 80 };
}
function updateJinete(e, dir, dt) {
  const wet = floodLevel() > 6,
    p2 = e.hp <= e.max / 2,
    pc = player.x + player.w / 2,
    ec = e.x + e.w / 2,
    dx = pc - ec,
    high = player.y + player.h < GROUND - 40,
    [lo, hi] = riderBounds(e);
  switch (e.mode) {
    case "rear":
      e.wind -= dt;
      e.face = e.wdir;
      if (e.wind > 0) return;
      if (wet) return void (e.mode = "");
      e.mode = "charge";
      e.lvx = e.wdir * RIDER.gallop * difficulty.speed;
      restartAnim(e, "gallop");
      tone(110);
      return;
    case "charge": {
      e.face = e.lvx >= 0 ? 1 : -1;
      e.x += e.lvx * dt;
      if (Math.random() < dt * 14) spawnFx("dust", "puff", e.x + (e.face > 0 ? 10 : e.w - 10), GROUND - 4, -e.face);
      const past = e.face > 0 ? ec > pc + 170 : ec < pc - 170;
      if (e.x <= lo || e.x >= hi || past) {
        e.x = Math.max(lo, Math.min(hi, e.x));
        e.mode = "recover";
        e.wind = RIDER.recover;
        e.lvx = 0;
        restartAnim(e, "idle");
      }
      return;
    }
    case "recover":
      e.wind -= dt;
      setAnim(e, wet ? "wade" : "idle");
      if (e.wind <= 0) e.mode = "";
      return;
    case "thrust":
    case "thrustUp":
      e.wind -= dt;
      e.face = e.wdir;
      if (!e.hitDone && e.wind <= RIDER.thrust * 0.35) {
        e.hitDone = true;
        tone(200);
        if (overlap(player, lanceBox(e, e.mode === "thrustUp"))) hit(ec, 300);
      }
      if (e.wind <= -0.25) {
        e.mode = "";
        e.cool = Math.max(e.cool, p2 ? 0.8 : 1.1);
      }
      return;
  }
  e.face = dir;
  const front = Math.abs(dx) < e.w / 2 + RIDER.reach - 10;
  if (e.cool <= 0 && !high && front) {
    e.mode = "thrust";
    e.wind = RIDER.thrust * (wet ? 1.3 : 1);
    e.wdir = dir;
    e.hitDone = false;
    restartAnim(e, "thrust");
    return;
  }
  if (e.cool <= 0 && high && Math.abs(dx) < 70) {
    e.mode = "thrustUp";
    e.wind = RIDER.thrust * (wet ? 1.3 : 1);
    e.wdir = dir;
    e.hitDone = false;
    restartAnim(e, "thrustUp");
    return;
  }
  if (!wet && !high && e.cool <= 0 && Math.abs(dx) > 190 && canFire(e)) {
    e.mode = "rear";
    e.wind = p2 ? RIDER.rearP2 : RIDER.rear;
    e.wdir = dir;
    e.cool = RIDER.chargeCool;
    restartAnim(e, "rear");
    say(e, "¡Santiago!", 1.2);
    tone(150);
    return;
  }
  const moving = Math.abs(dx) > 40;
  if (moving) e.x += dir * RIDER.trot * difficulty.speed * (wet ? RIDER.wadeK : 1) * dt;
  e.x = Math.max(lo, Math.min(hi, e.x));
  setAnim(e, wet ? "wade" : moving ? "walk" : "idle");
}
// Aviso del jinete (puro): carga (dirección), lanzada al frente o hacia arriba.
function riderTelegraph(e) {
  if (!e || e.type !== 4 || e.dead || !["rear", "thrust", "thrustUp"].includes(e.mode) || !(e.wind > 0))
    return null;
  return { kind: e.mode === "rear" ? "charge" : e.mode, dir: e.wdir >= 0 ? 1 : -1, left: e.wind };
}
function drawAlertBalloon(bx, by) {
  bx = Math.round(bx);
  by = Math.round(by);
  rect(bx, by, 34, 42, "#E9B53B");
  rect(bx + 2, by + 2, 30, 38, "#0B080D");
  rect(bx + 12, by + 42, 10, 2, "#E9B53B");
  rect(bx + 14, by + 44, 6, 2, "#E9B53B");
  rect(bx + 16, by + 46, 2, 2, "#E9B53B");
  rect(bx + 13, by + 7, 8, 18, "#F2C14E");
  rect(bx + 13, by + 7, 2, 18, "#FFE79A");
  rect(bx + 13, by + 29, 8, 7, "#F2C14E");
}
function drawRiderTelegraph(e) {
  const tg = riderTelegraph(e);
  if (!tg) return;
  drawAlertBalloon(e.x + e.w / 2 - 17, e.y - 140);
  if (tg.kind === "thrustUp") {
    // Flecha hacia arriba sobre el jinete: la lanza alcanza el andén de encima.
    const x = Math.round(e.x + e.w / 2);
    rect(x - 4, GROUND - 205, 8, 34, "#0B080D");
    rect(x - 2, GROUND - 203, 4, 30, "#E9B53B");
    for (let i = 0; i < 4; i++) rect(x - 8 + i * 2, GROUND - 213 + i * 2, 16 - i * 4, 2, i < 3 ? "#E9B53B" : "#0B080D");
    return;
  }
  // Flecha en el suelo hacia donde va a cargar o a clavar la lanza.
  const d = tg.dir,
    len = tg.kind === "charge" ? 90 : 46,
    x0 = d > 0 ? e.x + e.w + 4 : e.x - 4,
    y = tg.kind === "charge" ? GROUND - 18 : GROUND - 82,
    lx = d > 0 ? x0 : x0 - len;
  rect(lx - 1, y - 3, len + 2, 8, "#0B080D");
  rect(lx, y - 1, len, 4, "#E9B53B");
  for (let i = 0; i < 4; i++) {
    const ax = d > 0 ? x0 + len + i * 2 : x0 - len - i * 2 - 2;
    rect(ax, y - 7 + i * 2, 2, 16 - i * 4, "#0B080D");
    if (i < 3) rect(ax, y - 5 + i * 2, 2, 12 - i * 4, "#E9B53B");
  }
}
// Sin sprites: caballo y jinete con rectángulos.
function drawRiderFallback(e) {
  const f = e.face >= 0 ? 1 : -1,
    x = e.x,
    y = e.y;
  rect(x + 6, y + 20, e.w - 12, 34, "#7e4b29");
  rect(f > 0 ? x + e.w - 20 : x, y - 6, 20, 30, "#7e4b29");
  for (const lx of [x + 12, x + 30, x + e.w - 40, x + e.w - 22]) rect(lx, y + 52, 8, 36, "#4a2a17");
  rect(x + 30, y + 16, 44, 14, "#bf3127");
  person(x + 36, y - 44, 3);
}
// Agua de la llanura inundada, por delante de las patas y los pies.
function drawFlood() {
  const lv = floodLevel();
  if (lv <= 0) return;
  const x0 = Math.max(floodX0(), cam - 10),
    x1 = Math.min(END, cam + W + 10);
  if (x1 <= x0) return;
  ctx.save();
  ctx.globalAlpha = 0.55;
  rect(x0, GROUND - lv, x1 - x0, lv + 6, "#2f6f8c");
  ctx.globalAlpha = 0.85;
  const ph = reducedMotion() ? 0 : Math.floor(renderT * 30) % 24;
  for (let x = Math.floor(x0 / 24) * 24 - ph; x < x1; x += 24)
    if (x >= x0) rect(x, GROUND - lv, 12, 2, "#9fd3e0");
  ctx.restore();
}
// Retirada de Hernando (escena final de la etapa II): se encabrita, grita la retirada y sale
// al galope lejos del héroe. Hernando no murió en Ollantaytambo: se retiró de noche.
function retreatStep(o, e, dt, t) {
  if (!o.fled) {
    o.fled = true;
    e.flash = 0;
    e.face = o.back;
    restartAnim(e, "rear");
    say(e, "¡Retirada! ¡Volvemos al Cusco!", 3);
    tone(110);
  }
  if (t < 1.0) return;
  if (e.anim !== "gallop") restartAnim(e, "gallop");
  e.x += o.back * 340 * dt;
  if (Math.random() < dt * 10) spawnFx("dust", "puff", e.x + e.w / 2 - o.back * 40, GROUND - 4, -o.back);
  if (!o.cheered && t >= OUTRO.land) {
    o.cheered = true;
    llamaReact("celebrate", 999, e.x + e.w / 2 >= world.llama + 18 ? 1 : -1);
  }
}
// ---------------------------------------------------------------------------
// Chachapoyas (etapa III). Pelean por su valle, con reglas claras y armas propias.
// Hondero: guarda la distancia y lanza piedras por alto a donde está el héroe. La marca del
// suelo dice dónde caerá cada una: basta con no quedarse quieto.
const LOB = { g: 900, time: 0.95, wind: 0.55, near: 190, range: 600, cool: 2.1, radius: 20 };
function lob(e, x, y) {
  const T = LOB.time / difficulty.projectiles,
    x0 = e.x + e.w / 2 - 4,
    y0 = e.y - 4;
  shots.push({
    x: x0, y: y0, vx: (x - 4 - x0) / T, vy: (y - 8 - y0) / T - 0.5 * LOB.g * T,
    life: T + 0.5, good: false, lob: true, tx: x, ty: y, t: 0, T,
  });
  tone(460);
}
// Punto del suelo bajo el héroe (el tramo o la terraza que pisa, si los hay).
function aimAtHero(e) {
  const f = floorUnder(player);
  lob(e, player.x + player.w / 2, f < H ? f : GROUND + 40);
}
// Avanza una piedra por alto; true si ya cayó.
function lobStep(s, dt) {
  s.vy += LOB.g * dt;
  s.t += dt;
  if (s.y + 8 < s.ty || s.vy < 0) return false;
  s.life = 0;
  if (s.torch) torchLands(s);
  else burst(s.tx, s.ty - 4, "#c9b58a", 7);
  tone(170);
  const feet = player.y + player.h;
  if (Math.abs(player.x + player.w / 2 - s.tx) < LOB.radius + player.w / 2 && Math.abs(feet - s.ty) < 26) hit(s.tx, 160);
  return true;
}
function drawLobMark(s) {
  // Paréntesis que se cierran sobre el punto de caída.
  const k = Math.min(1, s.t / s.T),
    r = Math.round(LOB.radius + 16 * (1 - k)),
    y = Math.round(s.ty);
  for (const d of [-1, 1]) {
    const x = s.tx + d * r;
    rect(x - 4, y - 13, 8, 15, "#0B080D");
    rect(x - 2, y - 11, 4, 11, "#F2C14E");
    rect(d < 0 ? x - 2 : x - 6, y - 3, 8, 4, "#F2C14E");
  }
  rect(s.tx - r + 4, y - 2, (r - 4) * 2, 3, k > 0.6 ? "#D8432F" : "#E9B53B");
}
function updateHondero(e, dir, dt) {
  const dx = Math.abs(player.x + player.w / 2 - e.x - e.w / 2);
  if (e.wind > 0) {
    e.wind -= dt;
    e.face = dir;
    if (e.wind > 0) return;
    if (canFire(e)) aimAtHero(e);
    e.cool = LOB.cool;
    restartAnim(e, "throw");
    return;
  }
  e.face = dir;
  if (e.anim === "throw" && e.animT < 0.3) return;
  if (e.cool <= 0 && canFire(e) && dx < LOB.range && player.hp > 0) {
    e.wind = LOB.wind;
    restartAnim(e, "sling");
    return;
  }
  // Si el héroe se acerca, retrocede sin alejarse demasiado de su puesto.
  if (canFire(e) && dx < LOB.near && Math.abs(e.x - dir * 4 - e.home) < 150) {
    e.x -= dir * 85 * difficulty.speed * dt;
    setAnim(e, "walk");
  } else setAnim(e, "idle");
}
// Guardián: la rodela para las piedras y las macanas de frente. Queda descubierto al atacar y
// justo después; también se le alcanza desde lo alto, por detrás o con fuego, boleadora o llama.
const GUARD = { speed: 58, aggro: 360, leash: 260, reach: 58, wind: 0.5, thrust: 0.3, open: 1.1, cool: 0.9 };
function guardianOpen(e) {
  return e.stun > 0 || e.wind > 0 || e.lunge > 0 || e.mode === "open";
}
function guardianBlocks(e, s) {
  if (guardianOpen(e) || s.fire || s.bola || s.arc || s.vx * e.face >= 0) return false;
  spawnFx("hit_spark", "burst", e.x + e.w / 2 + e.face * 18, s.y + 4);
  tone(880);
  if (!world.shieldTip) {
    world.shieldTip = true;
    world.tip = { text: "La rodela para las piedras: salta y lánzalas desde arriba, o espera su ataque", t: 4.5 };
  }
  return true;
}
function guardianBox(e) {
  return { x: e.wdir > 0 ? e.x + e.w : e.x - GUARD.reach, y: e.y + 14, w: GUARD.reach, h: 20 };
}
function updateGuardian(e, dir, dt, touching) {
  if (e.lunge > 0) {
    e.lunge -= dt;
    if (!e.hitDone && e.lunge < GUARD.thrust - 0.05 && overlap(player, guardianBox(e))) {
      e.hitDone = true;
      hit(e.x + e.w / 2, 300);
    }
    if (e.lunge > 0) return;
    e.mode = "open";
    e.rest = GUARD.open;
    restartAnim(e, "open");
    return;
  }
  if (e.wind > 0) {
    e.wind -= dt;
    if (e.wind > 0) return;
    e.lunge = GUARD.thrust;
    e.hitDone = false;
    restartAnim(e, "thrust");
    tone(210);
    return;
  }
  if (e.mode === "open") {
    if ((e.rest -= dt) > 0) return setAnim(e, "open");
    e.mode = "";
    e.cool = GUARD.cool;
  }
  e.face = dir;
  const gap = dir > 0 ? player.x - (e.x + e.w) : e.x - (player.x + player.w);
  if (player.hp <= 0 || !canFire(e) || gap > GUARD.aggro) return setAnim(e, "idle");
  if (e.cool <= 0 && gap < GUARD.reach - 12) {
    e.wind = GUARD.wind;
    e.wdir = dir;
    restartAnim(e, "wind");
    return;
  }
  const nx = e.x + dir * GUARD.speed * difficulty.speed * dt;
  if (!touching && gap > GUARD.reach - 24 && Math.abs(nx - e.home) < GUARD.leash) {
    e.x = nx;
    setAnim(e, "walk");
  } else setAnim(e, "idle");
}
function drawGuardianGlint(e) {
  if (!(e.wind > 0) || (!reducedMotion() && Math.floor(e.wind * 16) % 2)) return;
  const x = e.x + e.w / 2 + e.wdir * 40,
    y = e.y + 16;
  rect(x - 5, y - 1, 10, 2, "#FFF5B8");
  rect(x - 1, y - 5, 2, 10, "#FFF5B8");
}
// Al ceder: deja el arma, se vuelve y se marcha hasta perderse de vista.
function withdraw(e, dt) {
  e.leave -= dt;
  if (e.leave < 1.15) {
    setAnim(e, "leave");
    e.x += e.face * 95 * dt;
    keepOnLand(e);
  }
  if (e.leave <= 0) e.gone = true;
}
// Capitana de Amaybamba (inventada). Alterna un golpe de lanza que manda ondas por el tablero del
// puente (saltarlas) y una lluvia de piedras (moverse); de cerca, estocada. A media vida las
// ondas van de dos en dos y descansa menos. No muere: baja la lanza.
const CAP = {
  speed: 78, keep: 250, near: 96, reach: 78,
  sling: 0.55, volley: 3, volleyP2: 4, gap: 0.38,
  raise: 0.8, second: 0.95, wave: 290,
  thrust: 0.5, rest: 1.1, restP2: 0.75,
};
function capitanaHalf(e) {
  tell("laconvencion_half");
  e.mode = "recover";
  e.wind = 1.2;
  tone(240);
}
function deckBounds() {
  return [STAGE_CONFIG.deck || 0, END];
}
function sendWaves(e) {
  const x = e.x + e.w / 2;
  for (const d of [-1, 1]) world.waves.push({ x: x + d * 30, v: d * CAP.wave * difficulty.projectiles, hit: false });
  spawnFx("dust", "puff", x + 20, GROUND - 4);
  kick(0, 4, 0.18);
  tone(90);
}
function updateWaves(dt) {
  if (!world.waves.length) return;
  const [lo, hi] = deckBounds(),
    pc = player.x + player.w / 2;
  for (const w of world.waves) {
    w.x += w.v * dt;
    if (!w.hit && Math.abs(pc - w.x) < 20 && player.y + player.h > GROUND - 12 && hit(w.x, 200)) w.hit = true;
  }
  world.waves = world.waves.filter((w) => w.x > lo && w.x < hi);
}
// Cuánto se levanta el tablero en x por las ondas (dibujo).
function deckLift(x) {
  let up = 0;
  if (world) for (const w of world.waves) {
    const d = Math.abs(x - w.x) / 34;
    if (d < 1) up = Math.max(up, 18 * (1 - d * d));
  }
  return up;
}
function thrustReach(e) {
  return { x: e.wdir > 0 ? e.x + e.w : e.x - CAP.reach, y: e.y + 14, w: CAP.reach, h: 26 };
}
function updateCapitana(e, dir, dt) {
  const p2 = e.hp <= e.max / 2,
    dx = Math.abs(player.x + player.w / 2 - e.x - e.w / 2),
    lo = deckBounds()[0] + 60,
    hi = END - 70 - e.w;
  e.wind -= dt;
  const rest = () => {
    e.mode = "recover";
    e.wind = (p2 ? CAP.restP2 : CAP.rest) / difficulty.attacks;
  };
  switch (e.mode) {
    case "recover":
      if (e.anim !== "plant" && e.anim !== "throw") setAnim(e, "idle");
      e.face = dir;
      if (e.wind <= 0) e.mode = "";
      return;
    case "sling":
      e.face = dir;
      if (e.wind > 0) return;
      aimAtHero(e);
      restartAnim(e, --e.left > 0 ? "sling" : "throw");
      e.wind = CAP.gap;
      if (e.left <= 0) rest();
      return;
    case "raise":
      if (e.wind > 0) return;
      sendWaves(e);
      restartAnim(e, "plant");
      if (--e.left <= 0) return rest();
      e.mode = "again";
      e.wind = CAP.second;
      return;
    case "again": // vuelve a levantar la lanza para la segunda onda
      if (e.wind < CAP.second - 0.25) setAnim(e, "raise");
      if (e.wind > 0) return;
      sendWaves(e);
      restartAnim(e, "plant");
      return rest();
    case "thrust":
      if (!e.hitDone && e.wind <= 0) {
        e.hitDone = true;
        restartAnim(e, "thrust");
        tone(200);
        if (overlap(player, thrustReach(e))) hit(e.x + e.w / 2, 320);
      }
      if (e.wind <= -0.25) rest();
      return;
  }
  e.face = dir;
  if (player.hp <= 0) return setAnim(e, "idle");
  if (dx < CAP.near && canFire(e)) {
    e.mode = "thrust";
    e.wind = CAP.thrust;
    e.wdir = dir;
    e.hitDone = false;
    restartAnim(e, "raise");
    return;
  }
  if (e.cool <= 0 && canFire(e)) {
    // Fuera del tablero (en la roca) las ondas no llegan: allí solo hay piedras.
    const wave = e.shotN++ % 2 === 0 && player.x > deckBounds()[0];
    e.mode = wave ? "raise" : "sling";
    e.wind = wave ? CAP.raise : CAP.sling;
    e.left = wave ? (p2 ? 2 : 1) : p2 ? CAP.volleyP2 : CAP.volley;
    e.cool = 0.6;
    restartAnim(e, e.mode);
    if (wave) tone(150);
    return;
  }
  // Busca su distancia: ni encima ni lejos.
  const move = dx > CAP.keep + 30 ? dir : dx < CAP.keep - 60 ? -dir : 0;
  e.x = Math.max(lo, Math.min(hi, e.x + move * CAP.speed * difficulty.speed * dt));
  setAnim(e, move ? "walk" : "idle");
}
// Aviso de la capitana (puro): piedras por alto, ondas del puente o estocada.
function capitanaTelegraph(e) {
  if (!e || e.type !== 7 || e.dead || !(e.wind > 0) || !["sling", "raise", "again", "thrust"].includes(e.mode)) return null;
  return { kind: e.mode === "again" ? "raise" : e.mode, dir: e.wdir >= 0 ? 1 : -1, left: e.wind };
}
function drawCapitanaTelegraph(e) {
  const tg = capitanaTelegraph(e);
  if (!tg) return;
  drawAlertBalloon(e.x + e.w / 2 - 17, e.y - 96);
  if (tg.kind === "sling") return; // las marcas del suelo dicen el resto
  for (const d of tg.kind === "thrust" ? [tg.dir] : [-1, 1]) drawAimArrow(e.x + e.w / 2 + d * 34, tg.kind === "thrust" ? e.y + 26 : GROUND - 9, d);
}
function drawAimArrow(x, y, d) {
  rect(d > 0 ? x : x - 44, y - 4, 44, 8, "#0B080D");
  rect(d > 0 ? x : x - 42, y - 2, 42, 4, "#E9B53B");
  for (let i = 0; i < 4; i++) rect(x + d * (44 + i * 2) - (d < 0 ? 2 : 0), y - 8 + i * 2, 2, 16 - i * 4, "#E9B53B");
}
// Final de la etapa III: baja la lanza, habla con Anku y vuelve con los suyos hacia Amaybamba
// mientras la gente cruza el puente en sentido contrario.
const YIELD = [[4.5, "anku", "Quien quiera volver, vuelve contigo."]];
function yieldStep(o, e, dt, t) {
  if (!o.fled) {
    o.fled = true;
    e.flash = 0;
    e.rot = 0;
    e.face = o.toward;
    e.y = o.y0;
    restartAnim(e, "yield");
    say(e, "¡Basta! Devuélveme a los míos.", 9);
    o.people = [];
  }
  if (!o.answer && t >= YIELD[0][0]) {
    o.answer = true;
    world.speech = [];
    say(player, YIELD[0][2], 9);
    ["illari", "madre", "anciano", "joven"].forEach((who, i) => o.people.push({ who, x: cam - 60 - i * 62 }));
  }
  if (o.answer) for (const p of o.people) p.x += 235 * dt;
  if (t < YIELD[0][0] + 0.8) return;
  setAnim(e, "leave");
  e.face = -1;
  e.x -= 105 * dt;
  if (!o.cheered) {
    o.cheered = true;
    llamaReact("celebrate", 999, 1);
  }
}
// La gente que espera en la roca (STAGE_CONFIG.waiting) y, al final, cruza.
function drawCrossing() {
  if (!SP || !STAGE_CONFIG.waiting) return;
  const o = world.outro;
  if (o && o.people && o.people.length) {
    for (const p of o.people) {
      shadow(p.x + 15, GROUND - 1, 18, 0.24);
      resetSpr();
      sprite("gente", p.who + "_walk", o.t + p.x * 0.01, p.x, GROUND - 52, 30, 52, 1);
    }
    return;
  }
  // Solo llegan a la roca cuando el héroe ya tomó el paso (jefe avisado).
  if (!world.bossTold) return;
  for (const [who, x] of STAGE_CONFIG.waiting) {
    if (x < cam - 60 || x > cam + W) continue;
    shadow(x + 15, GROUND - 1, 18, 0.24);
    resetSpr();
    sprite("gente", who + "_idle", renderT + x, x, GROUND - 52, 30, 52, 1);
  }
}
// ---------------------------------------------------------------------------
// El refugio de Vilcabamba (etapa IV; sin `houses` nada de esto actúa). Los antorcheros van a por
// las casas, no a por el héroe. El fuego crece solo: se apaga pisando el techo o con un escupitajo.
// Una casa a salvo cura un corazón; con dos casas quemadas cae el refugio.
const HOUSE = {
  y: 346, // cumbrera: se llega de un salto desde el suelo
  burntY: 396, // lo que queda en pie
  near: 330, // distancia a la que empieza el asalto
  torch: 0.2, // fuego que añade cada antorcha (de 0 a 1)
  grow: 0.022, // por segundo, mientras arde
  stamp: 0.42, // por segundo, pisándolo
  spit: 0.45,
  lost: 2, // casas quemadas con las que cae el refugio
  bonus: 150,
};
function makeHouses() {
  return (STAGE_CONFIG.houses || []).map((c, i) => ({
    ...c, i, roof: platforms.find((p) => p.house === i), state: "calm", fire: 0, t: 0, called: !c.late, out: [], down: [],
  }));
}
function roofBox(h) {
  return { x: h.x - 8, y: h.roof.y - 14, w: h.w + 16, h: 44 };
}
function tipHouse(text) {
  world.tip = { text, t: 4.5 };
}
// Una casa bajo asalto antes de x: hasta resolverla no vale una apacheta más adelantada.
function raidBefore(x) {
  return world.houses.some((h) => h.state === "raid" && h.x < x);
}
function updateHouses(dt) {
  for (const h of world.houses) {
    if (h.state === "calm" && player.x > h.x - HOUSE.near) {
      h.state = "raid";
      h.fire = h.lit || 0;
      if (h.i === 0) tipHouse("¡Antorchas! Sube al techo para apagarlo, o que escupa tu llama");
      else if (!h.late) tipHouse("¡Otro asalto! Defiende la casa");
    }
    if (h.state !== "raid") continue;
    if (h.called) {
      h.t += dt;
      h.raid.forEach(([at, side, type], i) => {
        if (h.t < at || h.out[i] || h.down[i]) return;
        h.out[i] = true;
        // Entran siempre por fuera de la pantalla.
        const mid = h.x + h.w / 2,
          x = side > 0 ? Math.max(mid + 520, cam + W + 30) : Math.min(mid - 520, cam - 60);
        const e = newEnemy(x, type, 0.6);
        e.raid = { h: h.i, i };
        enemies.push(e);
      });
    }
    if (h.fire > 0) {
      h.fire += HOUSE.grow * difficulty.attacks * dt;
      if (Math.random() < dt * 14 * h.fire)
        addParticle({ x: h.x + Math.random() * h.w, y: h.roof.y - 8, vx: 10, vy: -50 - Math.random() * 50, t: 0.7, life: 0.7, g: -30, s: 4, color: Math.random() < 0.5 ? "#ff7b1c" : "#5b5651" });
      if (player.on === h.roof && player.hp > 0) {
        douse(h, HOUSE.stamp * dt);
        if (Math.random() < dt * 16) addParticle({ x: player.x + Math.random() * player.w, y: h.roof.y - 4, vx: (Math.random() - 0.5) * 60, vy: -70, t: 0.5, life: 0.5, g: -60, s: 5, color: "#e6e6ea" });
      }
      if (h.fire >= 1) burnHouse(h);
      if (state !== "playing") return;
    } else if (!h.late && h.raid.every((_, i) => h.down[i])) saveHouse(h);
  }
  const pc = player.x + player.w / 2;
  for (const b of world.embers) {
    b.t -= dt;
    if (Math.abs(pc - b.x) < 26 && player.y + player.h > GROUND - 6) hit(b.x, 160);
  }
  world.embers = world.embers.filter((b) => b.t > 0);
}
function douse(h, amount) {
  if (h.fire <= 0 || h.state !== "raid") return;
  h.fire -= amount;
  if (h.fire > 0) return;
  h.fire = 0;
  tone(640);
  for (let i = 0; i < 8; i++) addParticle({ x: h.x + (i + 0.5) * (h.w / 8), y: h.roof.y, vx: 0, vy: -50, t: 0.7, life: 0.7, g: -40, s: 7, color: "#e6e6ea" });
}
function saveHouse(h) {
  h.state = "safe";
  h.fire = 0;
  score += HOUSE.bonus;
  const heal = player.hp > 0 && player.hp < MAX_HP;
  if (heal) player.hp++;
  tipHouse("¡Casa a salvo! +" + HOUSE.bonus + " quipu" + (heal ? " y la gente te cura un corazón" : ""));
  tone(820);
  houseDone(h);
}
function burnHouse(h) {
  h.state = "lost";
  h.fire = 0;
  h.roof.y = HOUSE.burntY;
  kick(0, 5, 0.3);
  tone(80);
  puff(h.x + h.w / 2, HOUSE.y + 40, true);
  if (world.houses.filter((o) => o.state === "lost").length >= HOUSE.lost) return loseRefuge(h);
  tipHouse("Una casa quemada. La gente salió a tiempo, pero no pueden caer dos");
  houseDone(h);
}
// Tras la segunda casa, Manco y Anku se hacen la pregunta de la etapa.
function houseDone(h) {
  if (h.i === 1 && STORY[STAGE_CONFIG.id + "_mid"]) tell(STAGE_CONFIG.id + "_mid");
}
function loseRefuge(h) {
  world.fell = h.i;
  state = "lost";
  holdKeys();
  show(
    "El refugio arde",
    "Se quemaron dos casas. La gente salió a tiempo, pero sin techo no hay refugio. Vuelves a la última apacheta para defender la última de nuevo.",
    "Continuar desde la apacheta →",
    true,
  );
}
// Al reaparecer, el asalto en curso empieza otra vez, sin los que ya cayeron.
function resetRaids() {
  for (const h of world.houses) {
    if (h.state !== "raid" && h.i !== world.fell) continue;
    Object.assign(h, { state: "calm", fire: 0, t: 0, out: [] });
    h.roof.y = HOUSE.y;
    enemies = enemies.filter((e) => e.dead || !e.raid || e.raid.h !== h.i);
  }
  world.fell = -1;
}
// Casa que arde cerca de la llama: escupe al techo si no tiene a nadie encima.
function burningNearLlama() {
  const c = world.llama + LLAMA_MID;
  for (const h of world.houses) {
    if (h.fire <= 0 || Math.max(h.x - c, c - h.x - h.w, 0) > SPIT.range) continue;
    if (enemies.some((e) => !e.dead && !isBoss(e) && Math.abs(e.x + e.w / 2 - c) < 100)) continue;
    const x = Math.max(h.x + 20, Math.min(h.x + h.w - 40, c + (h.x + h.w / 2 > c ? 60 : -60)));
    return { house: h, x, y: h.roof.y + 4, w: 20, h: 20 };
  }
  return null;
}
// Antorchero: corre hacia la casa y le tira antorchas al techo. Sin casa que quemar, va a por el
// héroe. Una piedra bien puesta derriba la antorcha en el aire.
const TORCH = { speed: 138, stand: 92, wind: 0.75, cool: 2.4, keep: 240, embers: 1.7 };
// Los demás del asalto (perro, piquero) entran hacia la casa hasta dar con el héroe: nadie se queda
// esperando fuera de la pantalla.
function raidMarch(e, dt) {
  const h = e.raid && world.houses[e.raid.h];
  if (!h || h.state !== "raid" || e.type === 8 || Math.abs(player.x - e.x) < 380) return false;
  const off = h.x + h.w / 2 - e.x - e.w / 2;
  if (Math.abs(off) < 60) return false;
  e.face = Math.sign(off);
  e.x += e.face * TORCH.speed * difficulty.speed * dt;
  setAnim(e, e.type === 0 ? "run" : "walk");
  return true;
}
function throwTorch(e, h) {
  if (h) lob(e, h.x + 24 + Math.random() * (h.w - 48), h.roof.y);
  else aimAtHero(e);
  Object.assign(shots[shots.length - 1], { torch: true, house: h });
}
function torchLands(s) {
  flame(s.tx, s.ty - 6);
  if (s.house && s.house.state === "raid") s.house.fire = Math.max(0.01, s.house.fire + HOUSE.torch * difficulty.speed);
  else if (s.ty >= GROUND - 4) world.embers.push({ x: s.tx, t: TORCH.embers });
}
function knockTorch(s) {
  for (const o of shots)
    if (o.torch && o.life > 0 && Math.abs(o.x - s.x) < 20 && Math.abs(o.y - s.y) < 22) {
      o.life = s.life = 0;
      flame(o.x, o.y);
      world.hits++;
      tone(760);
      return true;
    }
  return false;
}
function updateAntorchero(e, dir, dt) {
  const own = e.raid && world.houses[e.raid.h],
    h = own && own.state === "raid" ? own : null,
    c = e.x + e.w / 2;
  if (e.wind > 0) {
    e.wind -= dt;
    if (e.wind > 0) return;
    if (h || canFire(e)) throwTorch(e, h);
    e.cool = TORCH.cool;
    restartAnim(e, "throw");
    return;
  }
  if (e.anim === "throw" && e.animT < 0.35) return;
  const mid = h ? h.x + h.w / 2 : player.x + player.w / 2,
    side = c >= mid ? 1 : -1,
    to = mid + side * (h ? h.w / 2 + TORCH.stand : TORCH.keep),
    off = to - c;
  e.face = -side;
  if (Math.abs(off) > (h ? 6 : 50)) {
    e.x += Math.sign(off) * Math.min(Math.abs(off), TORCH.speed * difficulty.speed * dt);
    e.face = Math.sign(off);
    return setAnim(e, "walk");
  }
  setAnim(e, "idle");
  if (e.cool <= 0 && player.hp > 0 && (h || canFire(e))) {
    e.wind = TORCH.wind;
    restartAnim(e, "raise");
  }
}
// Ojeador: espera en una mata (dos ojos entre las hojas), la sacude antes de saltar y corre a
// esconderse a la otra. Escondido no hiere, pero una piedra o la llama lo sacan de ahí.
const SCOUT = { see: 180, rustle: 0.55, vy: 430, vx: 330, run: 210, hide: 1.4, apart: 230 };
function scoutHidden(e) {
  return !e.dead && !(e.stun > 0) && (!e.mode || e.mode === "rustle");
}
function hiddenFoe(e) {
  const f = FOES[e.type].hidden;
  return !!f && f(e);
}
function scoutFall(e, dt) {
  e.vy += 1250 * dt;
  e.y += e.vy * dt;
  if (e.y < GROUND - e.h) return false;
  e.y = GROUND - e.h;
  e.air = false;
  spawnFx("dust", "puff", e.x + e.w / 2, GROUND - 6);
  return true;
}
function scoutFlee(e) {
  const far = Math.abs(player.x - e.home) >= Math.abs(player.x - e.home - SCOUT.apart);
  e.spot = far ? e.home : e.home + SCOUT.apart;
  e.mode = "run";
}
function updateOjeador(e, dir, dt) {
  e.seen = e.seen ?? e.hp;
  const dx = player.x + player.w / 2 - e.x - e.w / 2;
  if (e.air) {
    e.x += e.lvx * dt;
    if (scoutFall(e, dt)) scoutFlee(e);
    return;
  }
  if (e.mode === "run") {
    const off = e.spot - e.x;
    e.seen = e.hp;
    if (Math.abs(off) < 5) {
      e.x = e.spot;
      e.mode = "";
      e.cool = SCOUT.hide;
      return;
    }
    e.face = Math.sign(off);
    e.x += e.face * Math.min(Math.abs(off), SCOUT.run * difficulty.speed * dt);
    return setAnim(e, "run");
  }
  e.face = dir;
  if (e.mode === "rustle") {
    e.wind -= dt;
    if (e.wind > 0) return;
    e.mode = "leap";
    e.air = true;
    e.vy = -SCOUT.vy;
    e.lvx = Math.max(-SCOUT.vx, Math.min(SCOUT.vx, dx / ((2 * SCOUT.vy) / 1250)));
    restartAnim(e, "leap");
    tone(260);
    return;
  }
  if (e.mode === "leap" || e.hp < e.seen) return scoutFlee(e); // descubierto
  if (!canFire(e) || player.hp <= 0) return;
  if (!e.warned && Math.abs(dx) < 320) {
    e.warned = true;
    llamaReact("surprise", 0.9, e.x > world.llama ? 1 : -1); // la llama lo huele antes
  }
  if (e.cool <= 0 && Math.abs(dx) < SCOUT.see) {
    e.mode = "rustle";
    e.wind = SCOUT.rustle;
    tone(170);
  }
}
// Artillero (jefe, inventado): empuja un falconete. Alterna una bala rasa (saltarla o subirse al
// techo) y ollas de fuego por alto, la primera siempre a la casa. Después recarga: es el momento.
const GUN = {
  speed: 46, near: 88, reach: 74, turn: 0.45, shove: 0.5,
  aim: 0.95, aimP2: 0.75, second: 0.65, ball: 430, recoil: 22,
  mortar: 0.75, pots: 3, potsP2: 4, gap: 0.42, rest: 1.5, restP2: 1.05, y: 30,
};
function artilleroHalf(e) {
  tell("vilcabamba_half");
  e.mode = "recover";
  e.wind = 1.3;
  for (const h of world.houses) if (h.late) h.called = true;
  tone(240);
}
function shoveBox(e) {
  return { x: e.wdir > 0 ? e.x + e.w : e.x - GUN.reach, y: e.y + 10, w: GUN.reach, h: 34 };
}
function gunShot(e, anim) {
  e.gun = anim;
  e.gunT = 0;
  restartAnim(e, "fire");
  kick(0, 4, 0.16);
  tone(80);
}
function updateArtillero(e, dir, dt) {
  const p2 = e.hp <= e.max / 2,
    own = world.houses.find((q) => q.late),
    dx = Math.abs(player.x + player.w / 2 - e.x - e.w / 2),
    lo = own ? own.x + own.w + 110 : 60,
    hi = END - 90 - e.w;
  e.wind -= dt;
  e.gunT = (e.gunT || 0) + dt;
  const go = (mode, wind, anim) => {
      e.mode = mode;
      e.wind = wind;
      restartAnim(e, anim);
    },
    rest = () => {
      e.mode = "recover";
      e.wind = (p2 ? GUN.restP2 : GUN.rest) / difficulty.attacks;
    };
  switch (e.mode) {
    case "recover":
      if (e.anim !== "fire" || e.animT > 0.4) setAnim(e, "reload");
      if (e.wind <= 0) e.mode = "";
      return;
    case "turn":
      if (e.wind > 0) return;
      e.face = dir;
      e.mode = "";
      return;
    case "aim":
      if (e.wind > 0) return;
      shots.push({ x: e.x + e.w / 2 + e.face * 60 - 8, y: GROUND - GUN.y, w: 16, h: 16, vx: e.face * GUN.ball * difficulty.projectiles, vy: 0, life: 2.6, good: false, ball: true });
      gunShot(e, "fire");
      e.x = Math.max(lo, Math.min(hi, e.x - e.face * GUN.recoil));
      if (--e.left > 0) e.wind = GUN.second;
      else rest();
      return;
    case "mortar": {
      if (e.wind > 0) return;
      const h = e.first && own && own.state === "raid" ? own : null;
      e.first = false;
      throwTorch(e, h);
      gunShot(e, "upfire");
      e.wind = GUN.gap;
      if (--e.left <= 0) rest();
      return;
    }
    case "shove":
      if (!e.hitDone && e.wind <= 0) {
        e.hitDone = true;
        restartAnim(e, "shove");
        tone(200);
        if (overlap(player, shoveBox(e))) hit(e.x + e.w / 2, 360);
      }
      if (e.wind <= -0.3) rest();
      return;
  }
  if (player.hp <= 0) return setAnim(e, "idle");
  if (dir !== e.face) return go("turn", GUN.turn, "walk");
  if (dx < GUN.near && canFire(e)) {
    e.wdir = dir;
    e.hitDone = false;
    return go("shove", GUN.shove, "raise");
  }
  if (e.cool <= 0 && canFire(e)) {
    const ball = e.shotN++ % 2 === 0;
    e.cool = 0.6;
    e.first = true;
    e.wdir = e.face;
    e.left = ball ? (p2 ? 2 : 1) : p2 ? GUN.potsP2 : GUN.pots;
    tone(150);
    return ball ? go("aim", p2 ? GUN.aimP2 : GUN.aim, "aim") : go("mortar", GUN.mortar, "raise");
  }
  const move = dx > 380 ? dir : dx < 230 ? -dir : 0;
  e.x = Math.max(lo, Math.min(hi, e.x + move * GUN.speed * difficulty.speed * dt));
  setAnim(e, move ? "walk" : "idle");
}
// Aviso del artillero (puro): bala rasa, ollas por alto o empujón.
function artilleroTelegraph(e) {
  if (!e || e.type !== 10 || e.dead || !(e.wind > 0) || !["aim", "mortar", "shove"].includes(e.mode)) return null;
  return { kind: e.mode, dir: e.wdir >= 0 ? 1 : -1, left: e.wind };
}
function drawGun(e, anim, t, x) {
  if (!SP) return rect(x + 6, GROUND - 28, 48, 18, "#b48b1d");
  resetSpr();
  sprite("falconete", anim, t, x, GROUND - 36, 60, 36, e.face);
}
function drawArtillero(e) {
  const busy = e.gun && e.gunT < 0.34;
  drawGun(e, busy ? e.gun : e.mode === "mortar" ? "up" : "idle", busy ? e.gunT : 0, e.x + e.w / 2 + e.face * 32 - 30);
  const tg = artilleroTelegraph(e);
  if (!tg) return;
  drawAlertBalloon(e.x + e.w / 2 - 17, e.y - 98);
  if (tg.kind === "mortar") return; // las marcas dicen dónde cae cada olla
  drawAimArrow(e.x + e.w / 2 + tg.dir * (tg.kind === "aim" ? 70 : 34), tg.kind === "aim" ? GROUND - 22 : e.y + 24, tg.dir);
}
// Final de la etapa IV: el cañón se hunde en el barro y el artillero se marcha. Illari ofrece
// quedarse; Anku recuerda a Anco Huallu y elige volver. No hay bifurcación: es su decisión.
const STAY = [
  [5.2, "illari", "Aquí nadie nos encontrará, Anku. Quédate."],
  [10.4, "anku", "Anco Huallu se quedó en la selva para ser libre."],
  [16, "anku", "Yo quiero serlo sin esconderme. Vuelvo."],
  [21, "llama", "Ya decía yo que descansábamos demasiado."],
];
function stayOrGo(o, e, dt, t) {
  if (!o.fled) {
    o.fled = true;
    e.flash = 0;
    e.rot = 0;
    e.y = o.y0;
    e.face = o.toward;
    o.gun = e.x + e.w / 2 + e.face * 32 - 30;
    o.gunFace = e.face;
    o.said = 0;
    restartAnim(e, "yield");
    say(e, "¡Se hundió el cañón! Ahí se los dejo.", 9);
    for (const h of world.houses) if (h.state === "raid") saveHouse(h);
    world.tip = null;
    world.embers = [];
  }
  if (t >= 3.6) {
    setAnim(e, "leave");
    e.face = 1;
    e.x += 210 * dt;
    if (!o.left) {
      o.left = true;
      o.look = -1; // Anku se vuelve hacia la gente del refugio
      const x = player.x - 150;
      o.people = ["illari", "madre", "joven", "anciano"].map((who, i) => ({ who, x: x - 330 - i * 50, to: x - i * 46, y: GROUND - 52, w: 30, h: 52 }));
      llamaReact("celebrate", 1.6, -1);
    }
  }
  if (!o.people) return;
  for (const p of o.people) p.x = Math.min(p.to, p.x + 210 * dt);
  while (o.said < STAY.length && t >= STAY[o.said][0]) {
    const [, who, text] = STAY[o.said++];
    world.speech = [];
    say(who === "illari" ? o.people[0] : who === "anku" ? player : { x: world.llama, y: GROUND - 84, w: 36, h: 84 }, text, 9);
    if (who === "anku") o.look = o.said === 3 ? 1 : -1; // al decidir, mira hacia el camino
  }
}
// Casas, fuego de los techos, brasas, matas de los ojeadores y gente a salvo.
function drawHouses() {
  if (!world) return;
  for (const h of world.houses) {
    if (h.x + h.w < cam - 40 || h.x > cam + W + 40) continue;
    const y = h.roof.y,
      burnt = h.state === "lost";
    if (BG && BG.drawHouse) BG.drawHouse(ctx, h.x, HOUSE.y, h.w, GROUND - HOUSE.y, Math.round(cam), burnt, h.i);
    else rect(h.x, y, h.w, GROUND - y, burnt ? "#3a3133" : "#a57b4a");
    if (h.fire > 0) {
      if (BG && BG.drawFire) BG.drawFire(ctx, h.x + 6, y + 6, h.w - 12, h.fire, renderT, reducedMotion());
      else rect(h.x, y - 12, h.w * h.fire, 12, "#ff7b1c");
    }
  }
  for (const b of world.embers) {
    ctx.globalAlpha = Math.min(1, b.t * 3);
    if (BG && BG.drawFire) BG.drawFire(ctx, b.x - 24, GROUND + 3, 48, 0.45, renderT, reducedMotion());
    else rect(b.x - 24, GROUND - 10, 48, 10, "#ff7b1c");
    ctx.globalAlpha = 1;
  }
}
function drawRefuge() {
  if (!world.houses.length) return; // solo en las etapas con casas
  const o = world.outro;
  if (o && o.gun != null) drawGun({ face: o.gunFace }, "sunk", 0, o.gun);
  if (SP) {
    for (const h of world.houses) {
      if (h.state !== "safe" || h.late || h.x + h.w < cam || h.x > cam + W) continue;
      ["madre", h.i % 2 ? "anciano" : "joven"].forEach((who, i) => drawPerson(who + (who === "joven" ? "_walk" : "_idle"), who === "joven" ? 0 : renderT + i, h.x + 34 + i * (h.w - 100), i ? -1 : 1));
    }
    if (o && o.people) for (const p of o.people) drawPerson(p.who + (p.x < p.to || p.who === "joven" ? "_walk" : "_idle"), p.x < p.to ? o.t + p.to * 0.01 : p.who === "joven" ? 0 : o.t, p.x, 1);
  }
  for (const e of enemies) {
    if (e.type !== 9) continue;
    for (const x of [e.home, e.home + SCOUT.apart]) {
      if (x < cam - 60 || x > cam + W + 30) continue;
      const here = !e.dead && e.x === x && hiddenFoe(e);
      if (SP) {
        resetSpr();
        SPR.flash = here && e.flash > 0;
        sprite("mata", here ? (e.mode === "rustle" ? "shake" : "eyes") : "idle", renderT, x, GROUND - 48, 30, 48, 1);
      } else rect(x - 12, GROUND - 34, 54, 34, here && e.mode === "rustle" ? "#5d8a3c" : "#35602f");
    }
  }
}
function drawPerson(anim, t, x, face) {
  shadow(x + 15, GROUND - 1, 18, 0.24);
  resetSpr();
  sprite("gente", anim, t, x, GROUND - 52, 30, 52, face);
}
// Barra de fuego sobre cada casa que arde y flecha en el borde si queda fuera de la pantalla.
function drawHouseAlerts() {
  if (world.outro) return;
  for (const h of world.houses) {
    if (h.state !== "raid" || h.fire <= 0) continue;
    const c = h.x + h.w / 2,
      x = Math.round(Math.max(cam + 70, Math.min(cam + W - 70, c))),
      out = x !== Math.round(c),
      y = 256; // por encima de quien pisa el techo
    rect(x - 42, y - 2, 84, 14, "#0B080D");
    rect(x - 40, y, 80, 10, "#3a2a20");
    rect(x - 40, y, Math.round(80 * Math.min(1, h.fire)), 10, h.fire > 0.6 ? "#D8432F" : "#ff9e49");
    if (!out) continue;
    const d = c > x ? 1 : -1;
    for (let i = 0; i < 8; i++) rect(x + d * (48 + i * 2) - (d < 0 ? 2 : 0), y - 5 + i, 2, 20 - i * 2, "#F2C14E");
    // casita sobre la barra
    for (let i = 0; i < 6; i++) rect(x - 2 - i * 2, y - 24 + i * 2, 4 + i * 4, 2, "#E9B53B");
    rect(x - 9, y - 12, 18, 8, "#F2E6CC");
  }
}
// ---------------------------------------------------------------------------
// El Callao (etapa V; sin `fires` nada de esto actúa). Una piedra que cruza una fogata se enciende y
// busca la almenara apagada (o la vela del galeón) que tenga delante. Cada almenara llama a un
// pueblo antes rival, que abre la estacada. Los aguadores apagan la fogata un rato.
const PORT = {
  seek: 700, // alcance de la piedra encendida
  speed: 620,
  damage: 3,
  out: 5, // segundos que la fogata tarda en rebrotar tras el agua
  wet: 2.6, // tras cada piedra en la vela, desde el galeón mojan la fogata del muelle
  gate: 150, // altura de la estacada
  open: 1.1, // segundos que tarda en hundirse
  deckY: 372, // cubierta de los galeones
  shipY: 220,
  shipH: 250,
  blast: 96, // radio del tonel sobre los enemigos
  blastHero: 58,
  rescueAmmo: 8,
};
function makePort() {
  const c = STAGE_CONFIG;
  return {
    fires: (c.fires || []).map((f) => ({ base: GROUND, ...f, out: 0 })),
    signals: (c.signals || []).map((s, i) => ({ ...s, i, lit: false, open: 0, px: s.gate + 330 })),
    ships: (c.ships || []).map((s, i) => ({ ...s, i, burn: 0, sink: 0, told: false })),
    barrels: [],
    portTip: false,
  };
}
// Estacada cerrada más cercana: hasta ahí se camina.
function rightWall() {
  const g = world.signals.find((s) => s.open < 1);
  return Math.min(END - 40, g ? g.gate - player.w - 4 : Infinity);
}
function shipsBurnt() {
  return world.ships.filter((s) => s.burn >= 1).length;
}
function sailBox(s) {
  return { x: s.x + s.w * 0.52 - 48, y: 244, w: 96, h: 108 };
}
// Galeón que toca quemar: solo mientras el armador manda desde su cubierta.
function shipInPlay() {
  return enemies.some((e) => !e.dead && e.mode === "aboard") ? world.ships.find((s) => s.burn < 1) : null;
}
function fireTargets() {
  const list = world.signals.filter((s) => !s.lit).map((s) => ({ signal: s, x: s.x - 20, y: s.y - 24, w: 40, h: 34 })),
    ship = shipInPlay();
  if (ship) list.push({ ship, ...sailBox(ship) });
  for (const b of world.barrels) list.push({ barrel: b, x: b.x, y: b.y, w: b.w, h: b.h });
  return list;
}
// Al cruzar la llama, la piedra se enciende y se endereza hacia el blanco más cercano de delante.
function igniteStone(s) {
  if (s.lit || s.spit || s.bola || s.ally) return;
  const f = world.fires.find((q) => q.out <= 0 && overlap(s, { x: q.x - 18, y: q.base - 66, w: 36, h: 66 }));
  if (!f) return;
  Object.assign(s, { lit: true, fire: true, damage: Math.max(s.damage, PORT.damage) });
  flame(f.x, s.y);
  tone(300);
  const dir = Math.sign(s.vx) || 1;
  let best = null;
  for (const t of fireTargets()) {
    const dx = (t.x + t.w / 2 - s.x) * dir;
    if (dx > 30 && dx < PORT.seek && (!best || dx < best.dx)) best = { dx, t };
  }
  if (!best) return;
  const b = best.t,
    dy = b.y + b.h / 2 - 4 - s.y,
    d = Math.hypot(best.dx, dy);
  Object.assign(s, { guided: true, arc: false, vx: (dir * best.dx * PORT.speed) / d, vy: (dy * PORT.speed) / d, life: d / PORT.speed + 0.25 });
}
// Piedra encendida contra almenaras, velas y toneles; piedras y balas contra la estacada cerrada.
function portHit(s) {
  const wall = world.signals.find((q) => q.open < 1 && s.x + 8 > q.gate && s.x < q.gate + 36 && s.y > GROUND - PORT.gate);
  if (wall) {
    s.life = 0;
    burst(s.x, s.y, "#c9b58a", 4);
    return true;
  }
  if (!s.good || !s.fire) return false;
  const t = fireTargets().find((q) => overlap(s, q));
  if (!t) return false;
  s.life = 0;
  world.hits++;
  flame(s.x + 4, s.y + 4);
  if (t.signal) lightSignal(t.signal);
  else if (t.ship) burnSail(t.ship);
  else explodeBarrel(t.barrel);
  return true;
}
function lightSignal(s) {
  s.lit = true;
  score += 200;
  player.fire++;
  tone(760);
  kick(0.04, 3, 0.2);
  tell("callao_" + s.ally);
  allyVolley();
}
function wetPier(t) {
  const f = world.fires[world.fires.length - 1];
  f.out = Math.max(f.out, t);
  splashWater(f.x, f.base - 10, 14);
}
function burnSail(s) {
  s.burn = Math.min(1, s.burn + s.bite + 0.001);
  kick(0.04, 4, 0.2);
  tone(90);
  if (s.burn < 1) {
    wetPier(PORT.wet);
    return void (world.tip = { text: "¡Prende! Mojaron la fogata: espera a que rebrote", t: 2.5 });
  }
  score += 300;
  world.tip = { text: "«" + s.name + "» arde: ¡el armador vuelve al muelle!", t: 3.5 };
  allyVolley();
}
// Los aliados tiran desde fuera de la pantalla contra quien esté a la vista (menos el jefe).
function allyVolley() {
  for (const e of enemies) {
    if (e.dead || isBoss(e) || !onScreen(e)) continue;
    for (let i = 0; i < 3; i++)
      shots.push({ x: e.x + e.w / 2 - 154 - i * 22, y: e.y - 250 - i * 38, vx: 300, vy: 520, life: 1.2, good: true, ally: true, damage: 1 });
  }
}
function rollBarrel(e, v) {
  world.barrels.push({ x: e.x + e.w / 2 - 14 + e.face * 26, y: GROUND - 28, w: 28, h: 28, v: e.face * v * difficulty.projectiles, t: 0 });
  tone(120);
}
function explodeBarrel(b) {
  if (b.gone) return;
  b.gone = true;
  const c = b.x + b.w / 2;
  flame(c, b.y + 8);
  flame(c, b.y + 20);
  puff(c, b.y + 6, true);
  kick(0.05, 6, 0.3);
  tone(60);
  for (const e of enemies)
    if (!e.dead && e.mode !== "aboard" && Math.abs(e.x + e.w / 2 - c) < PORT.blast) damageEnemy(e, PORT.damage, e.x > c ? 420 : -420, e.x + e.w / 2, e.y + 20);
  if (Math.abs(player.x + player.w / 2 - c) < PORT.blastHero && player.y + player.h > GROUND - 80) hit(c, 320);
}
function updatePort(dt) {
  if (!world.fires.length) return;
  for (const f of world.fires) {
    if (f.lift) f.base = f.lift[0] + (f.lift[1] - f.lift[0]) * (0.5 - 0.5 * Math.cos((world.time * Math.PI * 2) / f.every));
    f.out = Math.max(0, f.out - dt);
    if (f.out > 0 && Math.random() < dt * 9) addParticle({ x: f.x + (Math.random() - 0.5) * 20, y: f.base - 10, vx: 8, vy: -45, t: 0.8, life: 0.8, g: -20, s: 6, color: "#a7a9b0" });
  }
  if (!world.portTip && player.x > world.fires[0].x - 380) {
    world.portTip = true;
    world.tip = { text: "Lanza a través de la fogata: la piedra se enciende y busca la almenara", t: 6 };
  }
  for (const s of world.signals) if (s.lit && s.open < 1) s.open = Math.min(1, s.open + dt / PORT.open);
  moveAllies(dt);
  for (const b of world.barrels) {
    b.x += b.v * dt;
    b.t += dt;
    const c = b.x + b.w / 2;
    if (world.fires.some((f) => f.out <= 0 && f.base > GROUND - 24 && Math.abs(f.x - c) < 18)) explodeBarrel(b);
    else if (world.signals.some((s) => s.open < 1 && c > s.gate - 4 && c < s.gate + 40)) explodeBarrel(b);
    else if (overlap(player, { x: b.x + 4, y: b.y + 4, w: b.w - 8, h: b.h - 4 }) && hit(c, 280)) b.gone = true;
    if (c < cam - 120 || c > END + 60 || b.t > 9) b.gone = true;
  }
  world.barrels = world.barrels.filter((b) => !b.gone);
}
// Los aliados salen a la estacada que abren y, con las tres señales, acompañan al muelle.
function moveAllies(dt) {
  const all = world.signals.every((s) => s.lit);
  for (const s of world.signals) {
    if (!s.lit) continue;
    const to = all && player.x > s.gate ? STAGE_CONFIG.camp + s.i * 46 : s.gate + 70,
      off = to - s.px;
    s.go = Math.abs(off) > 3 ? Math.sign(off) : 0;
    s.px += s.go * Math.min(Math.abs(off), 250 * dt);
  }
}
function resetPort() {
  world.barrels = [];
  enemies = enemies.filter((e) => e.dead || !e.extra);
}
// Aguador: su blanco es la fogata, no el héroe. Avisa levantando el balde y vuelve a llenarlo. Sin
// fuego que apagar, moja a quien se acerque: empuja, pero no hiere.
const WATER = { speed: 120, range: 560, stand: 46, wind: 0.8, refill: 3.6, near: 100 };
function updateAguador(e, dir, dt) {
  const c = e.x + e.w / 2,
    f = world.fires.find((q) => q.out <= 0 && Math.abs(q.x - e.home) < WATER.range && Math.abs(q.x - player.x) < 620);
  if (e.wind > 0) {
    e.wind -= dt;
    if (e.wind > 0) return;
    restartAnim(e, "throw");
    e.cool = WATER.refill;
    if (e.fire && Math.abs(e.fire.x - c) < WATER.stand + 30) {
      e.fire.out = PORT.out;
      splashWater(e.fire.x, e.fire.base - 10, 14);
      tone(200);
    } else {
      const wet = { x: e.face > 0 ? e.x + e.w : e.x - 70, y: e.y, w: 70, h: e.h };
      splashWater(c + e.face * 50, e.y + 20, 10);
      if (player.inv <= 0 && overlap(player, wet)) player.kb = e.face * 460;
    }
    return;
  }
  if (e.anim === "throw" && e.animT < 0.4) return;
  const full = e.cool <= 0;
  let to = e.home;
  if (full && f) {
    const side = c >= f.x ? 1 : -1;
    to = f.x + side * WATER.stand - e.w / 2;
    if (Math.abs(to - e.x) < 8 && canFire(e)) {
      e.face = -side;
      e.fire = f;
      e.wind = WATER.wind / difficulty.attacks;
      return restartAnim(e, "raise");
    }
  } else if (full && Math.abs(player.x - e.x) < WATER.near && player.hp > 0) {
    e.face = dir;
    e.fire = null;
    e.wind = WATER.wind / difficulty.attacks;
    return restartAnim(e, "raise");
  }
  const off = to - e.x;
  if (Math.abs(off) < 4) {
    e.face = dir;
    return setAnim(e, "idle");
  }
  e.face = Math.sign(off);
  e.x += e.face * Math.min(Math.abs(off), WATER.speed * difficulty.speed * dt);
  setAnim(e, "walk");
}
// Tonelero: hace rodar toneles de pólvora. Se saltan, o se vuelan con una piedra encendida o si
// pasan por una fogata; la explosión alcanza también a los suyos.
const COOPER = { range: 560, wind: 0.75, cool: 2.8, roll: 215, near: 130 };
function updateTonelero(e, dir, dt) {
  const dx = Math.abs(player.x - e.x);
  if (e.wind > 0) {
    e.wind -= dt;
    if (e.wind > 0) return;
    if (canFire(e)) rollBarrel(e, COOPER.roll);
    e.cool = COOPER.cool;
    return restartAnim(e, "throw");
  }
  if (e.anim === "throw" && e.animT < 0.4) return;
  e.face = dir;
  if (e.cool <= 0 && canFire(e) && dx < COOPER.range && player.hp > 0) {
    e.wind = COOPER.wind;
    return restartAnim(e, "raise");
  }
  if (dx < COOPER.near && Math.abs(e.x - dir * 4 - e.home) < 140) {
    e.x -= dir * 80 * difficulty.speed * dt;
    return setAnim(e, "walk");
  }
  setAnim(e, "idle");
}
// Armador (jefe, inventado): pagó todas las expediciones anteriores. Tres tramos de vida; entre uno y
// otro sube a un galeón, donde no se le alcanza hasta que arde la vela.
const OWNER = {
  hp: 3, // tramos
  speed: 78, near: 250, wind: 0.62, dash: 560, dashT: 0.34, reach: 40, again: 0.42,
  whistle: 0.8, roll: 0.7, turn: 0.35, rest: [1.6, 1.35, 1.1], volley: 2.9, crew: 6.5,
  plan: [["wind", "whistle"], ["wind", "roll", "whistle"], ["wind", "roll", "wind", "whistle"]],
};
function armadorFloor(e) {
  return Math.ceil((e.max * (OWNER.hp - 1 - shipsBurnt())) / OWNER.hp);
}
function armadorCap(e) {
  return Math.ceil((e.max * (OWNER.hp - shipsBurnt())) / OWNER.hp);
}
function lungeBox(e) {
  return { x: e.wdir > 0 ? e.x + e.w : e.x - OWNER.reach, y: e.y + 14, w: OWNER.reach, h: 28 };
}
// Andanada: balas por alto con marca en el suelo y hueco entre ellas.
function broadside(e, n, hot) {
  const ship = world.ships.find((s) => s.burn < 1) || world.ships[world.ships.length - 1],
    pc = player.x + player.w / 2,
    from = { x: ship.x + ship.w / 2, y: PORT.deckY - 30, w: 0, h: 0 };
  for (let i = 0; i < n; i++) {
    lob(from, Math.max(60, Math.min(END - 20, pc + (i - (n - 1) / 2) * 96)), GROUND);
    Object.assign(shots[shots.length - 1], hot ? { torch: true } : { ball: true });
  }
  kick(0, 4, 0.2);
  tone(70);
}
function crewman(side) {
  const e = newEnemy(Math.max(60, Math.min(END - 40, side > 0 ? cam + W + 20 : cam - 50)), 11, 0);
  e.extra = true;
  e.home = world.fires[world.fires.length - 1].x + side * 190;
  enemies.push(e);
}
function boardShip(e) {
  const ship = world.ships.find((s) => s.burn < 1);
  puff(e.x + e.w / 2, e.y + 20);
  Object.assign(e, { mode: "aboard", x: ship.x + ship.w * 0.24, y: PORT.deckY - e.h, wind: 2, stun: 0, crew: 1.5, side: 1 });
  world.barrels = [];
  wetPier(PORT.wet);
  world.arenaReloads = Math.max(1, world.arenaReloads);
  if (!ship.told) tell("callao_ship" + ship.i);
  ship.told = true;
  world.tip = { text: "Desde ahí manda la andanada. ¡Prende la vela a través de la fogata!", t: 5 };
}
function updateAboard(e, dt) {
  const n = shipsBurnt(),
    ship = world.ships.find((s) => s.burn < 1);
  if (!ship || e.hp > armadorFloor(e)) {
    // Ardió su galeón: salta al muelle, aturdido.
    e.x = Math.max(STAGE_CONFIG.deck + 180, Math.min(END - 120, e.x + 40));
    e.y = GROUND - e.h;
    e.mode = "recover";
    e.wind = 2.2;
    e.shotN = 0;
    puff(e.x + e.w / 2, e.y + 30);
    return restartAnim(e, "hurt");
  }
  e.face = player.x > e.x ? 1 : -1;
  e.crew -= dt;
  if (e.crew <= 0) {
    e.crew = OWNER.crew / difficulty.attacks;
    if (enemies.filter((q) => q.extra && !q.dead).length < 1 + n) crewman((e.side = -e.side));
  }
  e.wind -= dt;
  if (e.wind < OWNER.whistle && e.wind > 0) return setAnim(e, "whistle");
  if (e.wind > 0) return setAnim(e, "idle");
  if (player.hp > 0) broadside(e, 3);
  e.wind = OWNER.volley / difficulty.attacks;
}
function updateArmador(e, dir, dt) {
  // Sin una sola piedra, los aliados pasan una manta: nunca queda atascado.
  if (!player.ammo && !world.arenaReloads && !world.loads && !shots.some((s) => s.good)) {
    player.ammo = PORT.rescueAmmo;
    world.tip = { text: "Tus aliados te pasan piedras", t: 2.5 };
  }
  const n = shipsBurnt();
  if (e.mode === "aboard") return updateAboard(e, dt);
  if (n < world.ships.length && e.hp <= armadorFloor(e)) return boardShip(e);
  const dx = Math.abs(player.x + player.w / 2 - e.x - e.w / 2),
    lo = STAGE_CONFIG.deck + 60,
    hi = END - 60 - e.w,
    go = (mode, wind, anim) => {
      e.mode = mode;
      e.wind = wind;
      restartAnim(e, anim);
    },
    rest = () => go("recover", OWNER.rest[n] / difficulty.attacks, "idle");
  e.wind -= dt;
  switch (e.mode) {
    case "recover":
      if (e.wind <= 0) e.mode = "";
      return;
    case "turn":
      if (e.wind > 0) return;
      e.face = dir;
      e.mode = "";
      return;
    case "wind":
      if (e.wind > 0) return;
      e.hitDone = false;
      tone(210);
      return go("lunge", OWNER.dashT, "lunge");
    case "lunge":
      e.x = Math.max(lo, Math.min(hi, e.x + e.wdir * OWNER.dash * dt));
      if (!e.hitDone && overlap(player, lungeBox(e))) {
        e.hitDone = true;
        hit(e.x + e.w / 2, 320);
      }
      if (e.wind > 0) return;
      if (n > 0 && !e.twice) {
        e.twice = true; // desde el segundo tramo, encadena otra
        e.face = e.wdir = dir;
        return go("wind", OWNER.again + 0.1, "wind");
      }
      return rest();
    case "whistle":
      if (e.wind > 0) return;
      broadside(e, n > 1 ? 4 : 3, n > 1);
      return rest();
    case "roll":
      if (e.wind > 0) return;
      rollBarrel(e, COOPER.roll + 30);
      restartAnim(e, "throw");
      e.mode = "recover";
      e.wind = OWNER.rest[n] / difficulty.attacks;
      return;
  }
  if (player.hp <= 0) return setAnim(e, "idle");
  if (dir !== e.face) return go("turn", OWNER.turn, "idle");
  const plan = OWNER.plan[n],
    next = plan[e.shotN % plan.length];
  if (e.cool <= 0 && canFire(e) && (next !== "wind" || dx < OWNER.near)) {
    e.shotN++;
    e.wdir = dir;
    e.twice = false;
    tone(150);
    return go(next, OWNER[next] / Math.sqrt(difficulty.attacks), next === "roll" ? "raise" : next);
  }
  const move = dx > OWNER.near - 30 ? dir : dx < 110 ? -dir : 0;
  e.x = Math.max(lo, Math.min(hi, e.x + move * OWNER.speed * difficulty.speed * dt));
  setAnim(e, move ? "walk" : "idle");
}
// Aviso del armador (puro): estocada, andanada o tonel.
function armadorTelegraph(e) {
  if (!e || e.type !== 13 || e.dead || !(e.wind > 0) || !["wind", "whistle", "roll"].includes(e.mode)) return null;
  return { kind: e.mode, dir: e.wdir >= 0 ? 1 : -1, left: e.wind };
}
function drawArmador(e) {
  const tg = armadorTelegraph(e);
  if (!tg) return;
  drawAlertBalloon(e.x + e.w / 2 - 17, e.y - 94);
  if (tg.kind === "wind") drawAimArrow(e.x + e.w / 2 + tg.dir * 40, e.y + 28, tg.dir);
  if (tg.kind === "roll") drawAimArrow(e.x + e.w / 2 + tg.dir * 40, GROUND - 12, tg.dir);
}
// Final de la campaña. Diálogo, quipu con las cinco cuerdas y créditos: cada parte se omite por
// separado (STAGE_CONFIG.chapters). No anuncia ninguna etapa más.
const FAREWELL = [
  [4.6, "illari", "Rivales ayer, Anku."],
  [7.8, "capitana", "Aliados hoy. Mañana, cada cual a su valle."],
  [13, "anton", "Nosotros seguimos por mar. Sin amo."],
  [17.7, "anku", "Yo vuelvo a Andahuaylas. Hay mucho que contar."],
  [23.3, "llama", "Cuesta arriba. Cómo no."],
];
function farewell(o, e, dt, t) {
  for (const s of world.ships) s.sink = Math.min(PORT.shipH, s.sink + dt * (reducedMotion() ? 0 : 9));
  if (!o.fled) {
    o.fled = true;
    e.flash = 0;
    e.rot = 0;
    e.y = GROUND - e.h;
    e.face = o.toward;
    o.said = 0;
    restartAnim(e, "yield");
    say(e, "¡Mis barcos! ¡Mis cuentas!", 9);
    world.tip = null;
    world.embers = [];
    world.barrels = [];
    for (const s of world.ships) s.burn = 1;
    for (const f of world.fires) f.out = 0;
  }
  if (t >= 3.2) {
    setAnim(e, "leave");
    e.face = 1;
    e.x += 230 * dt;
    if (!o.people) {
      o.look = -1;
      const x = player.x,
        from = (i) => (world.signals[i] && world.signals[i].lit ? world.signals[i].px : x - 420 - i * 46);
      o.people = [
        { who: "illari", x: from(0), to: x - 130 }, { who: "capitana", x: from(1), to: x - 180 }, { who: "joven", x: from(2), to: x - 230 },
        { who: "madre", x: x - 560, to: x - 276 }, { who: "anton", x: x + 520, to: x + 78 },
      ].map((p) => ({ ...p, y: GROUND - 54, w: 32, h: 54, face: p.x < p.to ? 1 : -1 }));
      llamaReact("celebrate", 1.6, -1);
    }
  }
  if (!o.people) return;
  for (const p of o.people) p.x += Math.sign(p.to - p.x) * Math.min(Math.abs(p.to - p.x), 240 * dt);
  while (o.said < FAREWELL.length && t >= FAREWELL[o.said][0]) {
    const [, who, text] = FAREWELL[o.said++];
    world.speech = [];
    say(who === "anku" ? player : who === "llama" ? { x: world.llama, y: GROUND - 84, w: 36, h: 84 } : o.people.find((p) => p.who === who), text, 9);
    o.look = who === "anton" ? 1 : -1;
  }
  if (t >= STAGE_CONFIG.chapters[0]) world.speech = [];
}
// Quipu de la campaña y créditos (coordenadas de pantalla).
const CORDS = [["I", "Sacsayhuamán", "#E9B53B"], ["II", "Ollantaytambo", "#D8432F"], ["III", "La Convención", "#F2E6CC"], ["IV", "Vilcabamba", "#6F9A52"], ["V", "El Callao", "#5B86C4"]];
const CREDITS = [
  ["CHANKAS", 44, "#F2C14E"],
  ["Camino de resistencia", 24, "#F2E6CC"],
  ["Historia alternativa. Anku, su llama e Illari son inventados;", 21, "#F2E6CC"],
  ["Manco Inca y Hernando Pizarro existieron.", 21, "#F2E6CC"],
  ["Inspirada en la crónica de Pedro Cieza de León", 21, "#C9BFAE"],
  ["y en los estudios de María Rostworowski.", 21, "#C9BFAE"],
  ["Arte y sonidos originales.", 21, "#C9BFAE"],
  ["Gracias por caminar con Anku.", 24, "#F2C14E"],
];
function centered(text, y, size, color, font = "'Atkinson Hyperlegible', 'Segoe UI', sans-serif") {
  ctx.font = "bold " + size + "px " + font;
  const k = Math.min(1, (W - 60) / Math.max(1, ctx.measureText(text).width));
  ctx.save();
  ctx.translate(W / 2, y);
  ctx.scale(k, k);
  ctx.fillStyle = color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}
// Quipu y créditos a toda pantalla: la interfaz se aparta (data-scene).
function inFinale() {
  return !!(world && world.outro && STAGE_CONFIG.chapters && world.outro.t >= STAGE_CONFIG.chapters[0]);
}
function drawFinale() {
  const o = world.outro,
    [c1, c2] = STAGE_CONFIG.chapters,
    t = o.t - c1;
  // Amanece mientras hablan.
  const dawn = Math.max(0, Math.min(1, (o.t - 3) / 12));
  if (dawn > 0) {
    ctx.globalAlpha = 0.16 * dawn;
    rect(0, 0, W, H, "#ffb765");
    ctx.globalAlpha = 1;
  }
  if (t < 0) return;
  ctx.save();
  ctx.globalAlpha = 0.93 * Math.min(1, t * 2);
  rect(0, 0, W, H, "#16121A");
  ctx.globalAlpha = Math.min(1, t * 2);
  ctx.textAlign = "center";
  if (o.t < c2) {
    centered("Las cinco cuerdas", 74, 44, "#F2C14E", "'Pixelify Sans', ui-monospace, monospace");
    rect(150, 112, 660, 10, "#0B080D");
    rect(152, 114, 656, 6, "#C9A26B");
    CORDS.forEach(([roman, name, color], i) => {
      const x = 216 + i * 132,
        k = reducedMotion() ? 1 : Math.max(0, Math.min(1, (t - 0.5 - i * 0.7) / 0.6)),
        len = Math.round(150 * k);
      if (!len) return;
      rect(x - 5, 118, 10, len + 4, "#0B080D");
      rect(x - 3, 118, 6, len + 2, color);
      if (k < 1) return;
      for (let n = 0; n <= i; n++) {
        rect(x - 9, 150 + n * 22, 18, 14, "#0B080D");
        rect(x - 7, 152 + n * 22, 14, 10, color);
      }
      ctx.fillStyle = "#F2E6CC";
      ctx.font = "bold 20px 'Atkinson Hyperlegible', 'Segoe UI', sans-serif";
      ctx.fillText(roman, x, 300);
      ctx.font = "17px 'Atkinson Hyperlegible', 'Segoe UI', sans-serif";
      ctx.fillText(name, x, 324);
    });
    if (t > 1.2) {
      centered("Anku anuda la quinta. Ya puede contarlo en Andahuaylas.", 380, 25, "#F2E6CC");
      centered("La marcha al Callao, sus barcos y esta victoria nunca ocurrieron.", 422, 23, "#E9B53B");
      centered("Los pueblos que cargaron, resistieron y eligieron, sí existieron.", 454, 23, "#E9B53B");
    }
  } else {
    let y = 84;
    for (const [text, size, color] of CREDITS) {
      centered(text, y, size, color);
      y += size + (size === 24 ? 42 : 24);
    }
  }
  ctx.restore();
}
// Detrás del suelo: galeones y estacadas (al hundirse, los tapa el agua o la arena).
function drawPortBack(camR) {
  if (!world || !world.fires.length) return;
  for (const s of world.ships) {
    const y = PORT.shipY + s.sink,
      burnt = s.burn >= 1;
    if (BG && BG.drawShip) BG.drawShip(ctx, s.x, y, s.w, PORT.shipH, camR, burnt, s.i);
    else rect(s.x, PORT.deckY + s.sink, s.w, 100, burnt ? "#2e1f15" : "#66472c");
    if (s.burn <= 0) continue;
    const b = sailBox(s);
    fireAt(b.x + 6, b.y + b.h + s.sink, b.w - 12, burnt ? 1 : s.burn);
    if (burnt) fireAt(s.x + 30, PORT.deckY + 6 + s.sink, s.w - 60, 0.9);
  }
  for (const s of world.signals) {
    if (s.open >= 1) continue;
    const y = GROUND - PORT.gate + s.open * (PORT.gate + 6);
    if (BG && BG.drawPalisade) BG.drawPalisade(ctx, s.gate, y, 36, PORT.gate);
    else rect(s.gate, y, 36, GROUND - y, "#66472c");
  }
}
function fireAt(x, y, w, k) {
  if (BG && BG.drawFire) BG.drawFire(ctx, x, y, w, k, renderT, reducedMotion());
  else rect(x, y - 24 * k, w, 24 * k, "#ff7b1c");
}
// Almenaras, fogatas y aliados.
function drawPort() {
  if (!world || !world.fires.length) return;
  for (const s of world.signals) {
    if (s.x < cam - 80 || s.x > cam + W + 80) continue;
    for (const d of [-1, 1]) for (let y = s.y; y < GROUND; y += 8) rect(s.x + d * (6 + (y - s.y) * 0.1) - 3, y, 7, 9, y % 48 < 8 ? "#d6c766" : "#4a3220");
    for (let y = s.y + 44; y < GROUND - 10; y += 44) rect(s.x - 8 - (y - s.y) * 0.1, y, 16 + (y - s.y) * 0.2, 5, "#66472c");
    if (s.lit) fireAt(s.x - 20, s.y - 6, 40, 1);
    if (SP) {
      resetSpr();
      sprite("cesta", "idle", 0, s.x - 20, s.y - 20, 40, 26, 1);
    } else rect(s.x - 18, s.y - 16, 36, 20, "#596779");
    if (!s.lit && Math.abs(s.x - player.x) < 620) for (const d of [-1, 1]) {
      rect(s.x + d * 34 - 2, s.y - 34, 4, 44, "#E9B53B");
      for (const y of [s.y - 34, s.y + 6]) rect(d < 0 ? s.x - 34 : s.x + 24, y, 10, 4, "#E9B53B");
    }
  }
  for (const f of world.fires) {
    if (f.x < cam - 60 || f.x > cam + W + 60) continue;
    if (f.lift) {
      rect(f.x - 3, 96, 6, GROUND - 96, "#2e1f15"); // cabria del puerto
      rect(f.x - 1, 96, 2, f.base - 96, "#c9a26b");
      rect(f.x - 26, f.base - 6, 52, 8, "#0B080D");
      rect(f.x - 24, f.base - 4, 48, 4, "#86603a");
    }
    if (f.out <= 0) fireAt(f.x - 20, f.base - 4, 40, 1);
    if (SP) {
      resetSpr();
      sprite("fogata", "idle", 0, f.x - 22, f.base - 16, 44, 16, 1);
    } else rect(f.x - 20, f.base - 10, 40, 10, "#5c3a1b");
  }
}
function drawAlly(who, x, moving, face, t) {
  shadow(x + 16, GROUND - 1, 18, 0.24);
  if (!SP) return rect(x + 6, GROUND - 48, 20, 48, "#2db3a3");
  resetSpr();
  if (who === "capitana") sprite("capitana", moving ? "walk" : "idle", t, x, GROUND - 58, 34, 58, face);
  else if (who === "anton") sprite("anton", moving ? "walk" : "idle", t, x, GROUND - 52, 30, 52, face);
  else sprite("gente", who + (moving || who === "joven" ? "_walk" : "_idle"), moving || who !== "joven" ? t : 0, x, GROUND - 52, 30, 52, face);
}
function drawAllies() {
  if (!world.fires.length) return;
  const o = world.outro;
  if (o && o.people) {
    for (const p of o.people) {
      const go = Math.abs(p.to - p.x) > 2;
      drawAlly(p.who, p.x, go, go ? p.face : p.who === "anton" ? -1 : 1, renderT);
    }
    return;
  }
  for (const s of world.signals) if (s.lit) drawAlly(s.ally, s.px, !!s.go, s.go || (player.x > s.px ? 1 : -1), renderT + s.i);
  for (const b of world.barrels)
    if (SP) {
      resetSpr();
      sprite("tonel", "roll", b.t, b.x, b.y, 28, 28, b.v < 0 ? -1 : 1);
    } else rect(b.x, b.y, 28, 28, "#7e4b29");
}
// Estado del aviso del jefe (puro, lo usan el dibujo y las pruebas): altura del disparo
// ('high' = quédate en el suelo, 'low' = salta), y del cañón, sentido y tiempo restante.
function bossTelegraph(e) {
  if (!e || e.type !== 3 || e.dead || !(e.wind > 0)) return null;
  return {
    height: e.pat === "high" ? "high" : "low",
    y: e.pat === "high" ? e.y + 22 : e.y + 55,
    dir: e.wdir >= 0 ? 1 : -1,
    left: e.wind,
  };
}
// Arcabucero y capitán (el perro y el piquero animan en su propia actualización).
function enemyAnim(e, dir) {
  if (e.type === 3 && e.wind > 0) return; // preparando disparo: mantiene la pose
  const busy = e.animT < animDur(FOES[e.type].kind, e.anim, 0.4);
  e.face = dir;
  if (e.anim === FOES[e.type].attack && busy) return;
  if (e.type === 1) setAnim(e, e.cool > 0.6 ? "reload" : "aim");
  else if (Math.abs(e.x + e.w / 2 - (player.x + player.w / 2)) < 90) {
    if (e.anim !== "slash" || !busy) restartAnim(e, "slash");
  } else setAnim(e, "walk");
}
// Enemigo derrotado: sale volando girando (sin sangre); el capitán se arrodilla.
function defeat(e, vx) {
  const side = vx >= 0 ? 1 : -1;
  e.animT = 0;
  e.anim = FOES[e.type].fall;
  e.flash = 0.12;
  if (FOES[e.type].yields) {
    e.leave = 1.6;
    e.anim = "yield";
    e.face = e.x >= player.x ? 1 : -1; // se va por su lado, sin dar la espalda a los suyos
    e.rot = 0;
    return spawnFx("dust", "puff", e.x + e.w / 2, e.y + e.h - 6);
  }
  e.fvx = side * (380 + Math.random() * 100);
  e.fvy = -520 - Math.random() * 80;
  e.spin = side * (9 + Math.random() * 4);
  spawnFx("dust", "puff", e.x + e.w / 2, e.y + e.h - 6);
  puff(e.x + e.w / 2, e.y + e.h / 2, isBoss(e));
}
function heroAnim(direction) {
  let a;
  if (player.hp <= 0) a = "dead";
  else if (player.inv > 1.2) a = "hurt";
  else if (player.throwT > 0) a = "throw";
  else if (!player.ground) a = player.vy < 0 ? "jump" : "fall";
  else a = direction || Math.abs(player.vx) > 60 ? "run" : "idle";
  setAnim(player, a);
}
function updateLlama(dt) {
  const v = dt > 0 ? (world.llama - llamaS.prev) / dt : 0;
  llamaS.prev = world.llama;
  llamaS.animT += dt;
  llamaS.spitT += dt;
  llamaS.reactT -= dt;
  if (llamaS.anim === "spit" && llamaS.spitT < animDur("llama", "spit", 0.5)) return;
  // Gestos breves (sorpresa, orgullo…); caminar para seguir al guerrero los interrumpe.
  const speed = Math.abs(v);
  if (llamaS.react && llamaS.reactT > 0 && speed <= 150) return setAnim(llamaS, llamaS.react);
  llamaS.react = "";
  if (speed > 5) llamaS.face = v > 0 ? 1 : -1;
  if (speed > 12) {
    llamaS.still = 0;
    return setAnim(llamaS, speed > 150 ? "run" : "walk");
  }
  // Quieta: preocupada si al guerrero le queda poca vida; si no, de vez en cuando mira
  // alrededor y mueve las orejas (4 s quieta → 2,5 s mirando).
  llamaS.still += dt;
  if (llamaS.still > 6.5) llamaS.still = 0;
  if (player.hp > 0 && player.hp <= 2) setAnim(llamaS, "worry");
  else setAnim(llamaS, llamaS.still > 4 ? "look" : "idle");
}
function rect(x, y, w, h, c) {
  ctx.fillStyle = c;
  ctx.fillRect(Math.round(x), Math.round(y), w, h);
}
function mountain(x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w * 0.46, y - h);
  ctx.lineTo(x + w, y);
  ctx.fill();
}
function person(x, y, type, frame = 0) {
  const hero = type === -1,
    boss = type === 3,
    scale = boss ? 1.5 : 1;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(scale, scale);
  rect(5, 7, 22, 14, hero ? "#bd855d" : "#afaaa0");
  rect(3, 0, 26, 9, hero ? "#da694d" : "#6f8589");
  rect(8, -4, 14, 5, hero ? "#e5ba64" : "#8b9b99");
  rect(4, 22, 25, 24, hero ? "#b94437" : "#53676c");
  rect(5, 31, 23, 6, hero ? "#e8b953" : "#9eadaa");
  rect(1, 24, 7, 22, hero ? "#c99166" : "#758486");
  rect(27, 25, 7, 19, hero ? "#c99166" : "#758486");
  rect(7, 46, 8, 12 + frame, "#312d2c");
  rect(21, 46, 8, 12 - frame, "#312d2c");
  if (hero) {
    rect(-3, 23, 10, 22, "#d2a769");
    rect(0, 25, 4, 15, "#8a5f4a");
    rect(32, 30, 17, 3, "#dfd0a8");
  } else rect(30, 30, type === 0 ? 8 : 24, 4, "#b4b3a2");
  ctx.restore();
}
function sprite(kind, anim, t, x, y, w, h, facing) {
  SPR.facing = facing;
  SPR.w = w;
  SPR.h = h;
  return SP.draw(ctx, kind, anim, t, x, y, SPR);
}
function resetSpr() {
  SPR.fill = 1;
  SPR.flash = false;
  SPR.alpha = 1;
  SPR.rotation = 0;
  SPR.active = false;
  SPR.outline = null;
}
function drawLegacyBackground() {
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, "#274c5a");
  grad.addColorStop(1, "#a4b6a2");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);
  rect(730 - cam * 0.05, 70, 48, 48, "#f0d38a");
  for (let i = -1; i < 12; i++)
    mountain(i * 290 - ((cam * 0.15) % 290), 330, 390, 210 + (i % 3) * 40, "#456a71");
  for (let i = -1; i < 13; i++)
    mountain(i * 240 - ((cam * 0.3) % 240), 400, 320, 170 + (i % 2) * 60, "#65817a");
  for (let i = -1; i < 15; i++) {
    let x = i * 160 - ((cam * 0.55) % 160);
    rect(x, 350, 150, 15, "#839078");
    rect(x + 18, 365, 132, 16, "#697d65");
    rect(x + 35, 381, 115, 20, "#506d5d");
  }
}
function drawLegacyGround() {
  rect(0, GROUND, END, 100, "#716748");
  rect(0, GROUND, END, 8, "#c2b17d");
  for (let i = 0; i < END; i += 48) {
    rect(i, GROUND + 12, 44, 17, "#918368");
    rect(i + 20, GROUND + 35, 44, 17, "#807359");
  }
  for (const g of gaps) rect(g.x, GROUND, g.w, 100, "#2f6f8c");
  for (const p of platforms) {
    rect(p.x, p.y, p.w, 12, "#c0ac77");
    if (p.rope) continue;
    rect(p.x + 8, p.y + 12, p.w - 16, GROUND - p.y - 12, "#7b8065");
    for (let j = 0; j < p.w; j += 40) rect(p.x + j + 5, p.y + 20, 32, 18, "#94957a");
  }
}
function drawPiles() {
  piles.forEach((x, i) => {
    // Bandera izada solo en la apacheta activada (punto de reaparición).
    const active = !!world && world.cpPile === i;
    if (SP) {
      resetSpr();
      SPR.active = active;
      sprite("stone_pile", active ? "active" : "idle", renderT, x - 15, GROUND - 70, 40, 70, 1);
    } else {
      for (let i = 0; i < 5; i++) rect(x - 15 + i * 8, GROUND - 9 - (i % 2) * 7, 12, 9, "#c5c6ae");
      rect(x, GROUND - (active ? 67 : 30), 3, active ? 45 : 8, "#b39f72");
      if (active) rect(x + 3, GROUND - 67, 34, 19, "#dcb55d");
    }
  });
}
// Avisos «E · RECARGAR» de apachetas y llama: se dibujan al final, sobre los personajes.
function drawPrompts() {
  if (player.hp > 0) {
    const pi = nearPile();
    if (pi >= 0 && !(pi === ARENA_PILE && arenaLive() && world.arenaReloads <= 0))
      drawKeyPrompt(piles[pi] + 5, GROUND - 100, "E", "RECARGAR");
  }
  if (llamaPromptVisible()) drawKeyPrompt(world.llama + 18, GROUND - 112, "E", "RECARGAR");
}
// Sombra suave en el suelo bajo los personajes (elipse, sin reservar memoria).
function shadow(cx, y, rx, a) {
  ctx.globalAlpha = a;
  ctx.fillStyle = "#140c08";
  ctx.beginPath();
  ctx.ellipse(cx, y, rx, Math.max(2, rx * 0.26), 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}
// Suelo bajo el héroe (plataforma o terreno) para colocar su sombra al saltar.
function floorUnder(o) {
  let f = overGap(o.x, o.w) ? H : GROUND;
  const feet = o.y + o.h;
  for (const p of platforms)
    if (o.x + o.w > p.x && o.x < p.x + p.w && feet <= p.y + 2) f = Math.min(f, p.y);
  return f;
}
function drawShadows() {
  if (!overGap(world.llama + 4, 28)) shadow(world.llama + 18, GROUND - 1, 22, 0.24);
  for (const e of enemies) {
    if (e.type === 3 && e.dead && world.outro && world.outro.boss === e) {
      shadow(e.x + e.w / 2, GROUND - 1, 54, 0.26); // tumbado (o cayendo) junto al suelo
      continue;
    }
    if (e.dead || e.gone || hiddenFoe(e)) continue;
    shadow(e.x + e.w / 2, e.y + e.h - 1, FOES[e.type].shadow || e.w * 0.6, 0.26);
  }
  // El héroe: sombra más marcada (se encoge y aclara al saltar).
  const f = floorUnder(player),
    k = Math.max(0.45, 1 - (f - player.y - player.h) / 170);
  if (f < H) shadow(player.x + player.w / 2, f - 1, 21 * k, 0.5 * k);
}
// Aviso contextual como en el diseño: caja oscura, borde dorado de 2 px y tecla en «kbd».
// (cx, y) = centro superior de la caja, en coordenadas del mundo.
const PROMPT_FONT = "15px 'Atkinson Hyperlegible', 'Segoe UI', sans-serif",
  KBD_FONT = "bold 14px 'Pixelify Sans', ui-monospace, monospace";
// En pantallas estrechas el canvas se reduce mucho: los avisos crecen para seguir legibles.
let promptScale = 1;
if (typeof ResizeObserver !== "undefined")
  new ResizeObserver((en) => {
    const w = en[0] && en[0].contentRect.width;
    promptScale = w ? Math.max(1, Math.min(2.2, 720 / w)) : 1;
  }).observe(canvas);
function drawKeyPrompt(cx, y, key, label) {
  if (promptScale !== 1) {
    ctx.save();
    ctx.translate(cx, y + 32);
    ctx.scale(promptScale, promptScale);
    ctx.translate(-cx, -(y + 32));
  }
  ctx.font = KBD_FONT;
  const kw = Math.max(18, ctx.measureText(key).width + 12);
  ctx.font = PROMPT_FONT;
  const lw = ctx.measureText(label).width;
  const w = Math.round(10 + kw + 8 + lw + 12),
    h = 32,
    x = Math.round(cx - w / 2);
  rect(x - 2, y - 2, w + 4, h + 4, "#E9B53B");
  rect(x, y, w, h, "#0B080D");
  rect(x + 10, y + 7, kw, 18 + 3, "#8A7D66");
  rect(x + 10, y + 7, kw, 18, "#F2E6CC");
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillStyle = "#16121A";
  ctx.font = KBD_FONT;
  ctx.fillText(key, x + 10 + kw / 2, y + 16.5);
  ctx.textAlign = "left";
  ctx.fillStyle = "#F2E6CC";
  ctx.font = PROMPT_FONT;
  ctx.fillText(label, x + 10 + kw + 8, y + 16.5);
  ctx.textBaseline = "alphabetic";
  if (promptScale !== 1) ctx.restore();
}
// Banda de aviso en pantalla (coordenadas de pantalla), centrada.
function drawNotice(text, y, color = "#F2E6CC") {
  ctx.font = PROMPT_FONT;
  const w = Math.round(ctx.measureText(text).width + 28),
    x = Math.round(W / 2 - w / 2),
    k = Math.min(promptScale, (W - 24) / w); // nunca más ancho que el canvas
  ctx.save();
  ctx.translate(W / 2, y);
  ctx.scale(k, k);
  ctx.translate(-W / 2, -y);
  rect(x, y, w, 30, "#0B080Dd9");
  rect(x, y + 30, w, 2, "#A8301F");
  ctx.fillStyle = color;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + 14, y + 15.5);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
  return 32 * k + 12;
}
// Mostrar «E · RECARGAR» sobre la llama solo cuando la recarga sirve de verdad.
function llamaPromptVisible() {
  return (
    !!player &&
    player.hp > 0 &&
    nearPile() < 0 &&
    world.loads > 0 &&
    player.ammo <= MAX_AMMO - difficulty.refill &&
    nearLlama()
  );
}
function drawLlama() {
  const lx = world.llama;
  if (SP) {
    resetSpr();
    sprite("llama", llamaS.anim, llamaS.animT, lx - 2, GROUND - 70 - llamaHop(), 40, 70, llamaS.face);
  } else {
    // Sin sprites: llama geométrica (mirando a la derecha, espejada si mira a la izquierda).
    // La cabeza avanza al escupir y se levanta con orgullo.
    const f = llamaS.face < 0 ? -1 : 1,
      c = lx + LLAMA_MID,
      a = llamaS.anim,
      hx = a === "spit" ? (llamaS.spitT < 0.2 ? -3 : 5) : a === "surprise" ? -5 : 0,
      hy = a === "proud" || a === "celebrate" ? -5 : a === "worry" ? 4 : 0;
    const R = (x, y, w, h, col) => rect(f > 0 ? c + x : c - x - w, y, w, h, col);
    R(-28, GROUND - 39, 42, 20, "#e6d6ad");
    R(5 + hx / 2, GROUND - 62 + hy / 2, 11, 37, "#e6d6ad");
    R(5 + hx, GROUND - 67 + hy, 22, 12, "#e6d6ad");
    R(7 + hx, GROUND - 77 + hy, 4, 12, "#e6d6ad");
    R(-23, GROUND - 20, 6, 20, "#cab98f");
    R(5, GROUND - 20, 6, 20, "#cab98f");
    R(-18, GROUND - 40, 22, 16, "#a04d39");
  }
  if (llamaS.anim === "surprise") {
    // «!» sobre la cabeza.
    const x = Math.round(lx + LLAMA_MID + llamaS.face * 6),
      y = GROUND - 122;
    rect(x - 3, y - 2, 8, 24, "#0B080D");
    rect(x - 1, y, 4, 12, "#F2C14E");
    rect(x - 1, y + 15, 4, 4, "#F2C14E");
  }
}
// Mancha en la cara (sin sprites; con ellos la dibuja la animación «spat»), indignación
// tras el aturdimiento y globos de diálogo.
function drawSpitReactions() {
  for (const e of enemies) {
    if (e.dead || e.gone) continue;
    if (!SP && e.spat > 0) {
      ctx.globalAlpha = Math.min(1, e.spat / 0.4);
      const x = faceX(e),
        y = faceY(e);
      rect(x - 6, y - 4, 12, 8, "#c3eaa8");
      rect(x - 3, y - 6, 6, 2, "#c3eaa8");
      rect(x - 4, y + 4, 3, 5, "#79b46b");
      ctx.globalAlpha = 1;
    }
    if (e.huff > 0 && !(e.stun > 0)) drawHuff(e);
  }
  for (const b of world.speech) drawSpeech(b);
}
// Marca de enfado (cuatro ángulos rojos) junto a la cabeza.
function drawHuff(e) {
  const pulse = reducedMotion() ? 0 : Math.round(Math.sin(world.time * 18));
  const x = Math.round(faceX(e) + (e.face >= 0 ? 10 : -22)),
    y = Math.round(e.y - FOES[e.type].huff) - pulse;
  for (const [dx, dy, w, h] of [
    [0, 0, 4, 2],
    [0, 0, 2, 4],
    [8, 0, 4, 2],
    [10, 0, 2, 4],
    [0, 10, 4, 2],
    [0, 8, 2, 4],
    [8, 10, 4, 2],
    [10, 8, 2, 4],
  ])
    rect(x + dx, y + dy, w, h, "#D8432F");
}
// Globo de diálogo sobre el personaje (pico hacia abajo), legible en pantallas pequeñas.
function drawSpeech(b) {
  const e = b.e,
    y = e.y - (FOES[e.type] ? FOES[e.type].say : 78);
  ctx.save();
  ctx.font = "bold " + PROMPT_FONT;
  // El globo entero cabe siempre en pantalla.
  const half = Math.max(90, Math.min(W / 2, (ctx.measureText(b.text).width / 2 + 16) * promptScale)),
    cx = Math.max(cam + half, Math.min(cam + W - half, e.x + e.w / 2));
  if (promptScale !== 1) {
    ctx.translate(cx, y + 32);
    ctx.scale(promptScale, promptScale);
    ctx.translate(-cx, -(y + 32));
  }
  ctx.globalAlpha = Math.min(1, b.t * 4);
  const w = Math.round(ctx.measureText(b.text).width + 24),
    x = Math.round(cx - w / 2);
  rect(x - 2, y - 2, w + 4, 34, "#E9B53B");
  rect(x, y, w, 30, "#F2E6CC");
  rect(cx - 5, y + 32, 10, 3, "#E9B53B");
  rect(cx - 3, y + 35, 6, 3, "#E9B53B");
  rect(cx - 3, y + 30, 6, 4, "#F2E6CC");
  ctx.fillStyle = "#16121A";
  ctx.textBaseline = "middle";
  ctx.textAlign = "center";
  ctx.fillText(b.text, cx, y + 15.5);
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.restore();
}
// dead=true: solo los derrotados que salen volando (se dibujan antes del suelo para que
// se pierdan detrás del terreno al caer); dead=false: vivos y el capitán derrotado.
function drawEnemies(flying) {
  for (const e of enemies) {
    if (e.gone || (e.dead && !SP)) continue;
    if (flying !== (e.dead && !isBoss(e) && !e.leave)) continue;
    if (hiddenFoe(e)) continue;
    if (SP) {
      resetSpr();
      SPR.flash = e.flash > 0;
      SPR.rotation = e.rot;
      if (e.flee != null) SPR.alpha = e.flee;
      if (e.leave) SPR.alpha = Math.min(1, e.leave * 2);
      sprite(FOES[e.type].kind, e.anim || "idle", e.animT, e.x, e.y, e.w, e.h, e.face);
    } else if (e.type === 4) drawRiderFallback(e);
    else person(e.x, e.y + e.h - (e.type === 3 ? 96 : 48), e.type);
    if (isBoss(e) && !e.dead) {
      const by = e.y - FOES[e.type].bar;
      rect(e.x + e.w / 2 - 55, by, 110, 7, "#342f2a");
      rect(e.x + e.w / 2 - 55, by, (110 * e.hp) / e.max, 7, "#db7052");
    }
    if (!e.dead && FOES[e.type].draw) FOES[e.type].draw(e);
  }
}
function reducedMotion() {
  return !!(REDUCED_MOTION && REDUCED_MOTION.matches);
}
// Aviso del jefe durante toda la preparación (≥0,42 s): globo «!» de píxel (oro sobre
// oscuro, borde de 2 px como la interfaz) sobre su cabeza y una flecha a la altura del
// disparo (alta = quédate en el suelo, baja = salta). El cuerpo se ilumina; con
// «reducir movimiento» la luz es fija (sin parpadeo).
function drawTelegraph(e) {
  const tg = bossTelegraph(e);
  if (!tg) return;
  const steady = reducedMotion(),
    on = steady || Math.floor(tg.left * 8) % 2 === 0;
  if (SP && on) {
    resetSpr();
    SPR.flash = true;
    SPR.alpha = steady ? 0.35 : 0.5;
    sprite("capitan", e.anim || "shoot", e.animT, e.x, e.y, e.w, e.h, e.face);
  }
  // Globo: 34×42 con pico hacia el capitán, encima de la barra de vida.
  const bx = Math.round(e.x + e.w / 2 - 17),
    by = Math.round(e.y - 74);
  rect(bx, by, 34, 42, "#E9B53B");
  rect(bx + 2, by + 2, 30, 38, "#0B080D");
  rect(bx + 12, by + 42, 10, 2, "#E9B53B");
  rect(bx + 14, by + 44, 6, 2, "#E9B53B");
  rect(bx + 16, by + 46, 2, 2, "#E9B53B");
  rect(bx + 13, by + 7, 8, 18, "#F2C14E");
  rect(bx + 13, by + 7, 2, 18, "#FFE79A");
  rect(bx + 13, by + 29, 8, 7, "#F2C14E");
  // Flecha a la altura del disparo, delante del cañón.
  const d = tg.dir,
    x0 = d > 0 ? e.x + e.w + 2 : e.x - 2,
    y = Math.round(tg.y + 2),
    len = 40;
  const lx = d > 0 ? x0 : x0 - len;
  rect(lx - 1, y - 3, len + 2, 8, "#0B080D");
  rect(lx, y - 1, len, 4, "#E9B53B");
  for (let i = 0; i < 4; i++) {
    const ax = d > 0 ? x0 + len + i * 2 : x0 - len - i * 2 - 2;
    rect(ax, y - 7 + i * 2, 2, 16 - i * 4, "#0B080D");
    if (i < 3) rect(ax, y - 5 + i * 2, 2, 12 - i * 4, "#E9B53B");
  }
}
// Piquero preparando la estocada: brillo en la punta de la pica echada atrás.
function drawPikeGlint(e) {
  if (!(e.wind > 0)) return;
  if (!reducedMotion() && Math.floor(e.wind * 16) % 2) return;
  const cx = e.x + e.w / 2 + e.wdir * 44,
    cy = e.y + e.h - 33;
  rect(cx - 4, cy - 1, 8, 2, "#FFF5B8");
  rect(cx - 1, cy - 4, 2, 8, "#FFF5B8");
  rect(cx - 1, cy - 1, 2, 2, "#ffffff");
}
function drawPlayer() {
  const blink = player.inv > 0 && Math.floor(player.inv * 10) % 2 !== 0;
  if (SP) {
    resetSpr();
    SPR.fill = player.ammo / 24;
    SPR.flash = player.flash > 0;
    SPR.alpha = blink ? 0.45 : 1;
    SPR.outline = HERO_RIM;
    sprite("hero", player.anim, player.animT, player.x, player.y, player.w, player.h, player.face);
  } else if (!blink)
    person(player.x, player.y, -1, player.ground ? Math.sin(world.time * 15) * 3 : 0);
  if (player.melee > 0) {
    // Golpe de macana: arco corto delante del héroe.
    const cx = player.x + player.w / 2 + player.face * 12,
      cy = player.y + 26,
      k = 1 - player.melee / 0.16;
    ctx.strokeStyle = "#fff0bc";
    ctx.lineWidth = 4;
    ctx.beginPath();
    const a0 = player.face > 0 ? -1.3 + k * 0.9 : Math.PI + 1.3 - k * 0.9;
    ctx.arc(
      cx,
      cy,
      MELEE.reach - 8,
      Math.min(a0, a0 + player.face * 1.4),
      Math.max(a0, a0 + player.face * 1.4),
    );
    ctx.stroke();
    rect(player.face > 0 ? cx + 14 : cx - 30, cy - 4, 16, 6, "#6b4a32");
  }
}
function drawShots() {
  for (const s of shots) if (s.lob) drawLobMark(s);
  for (const s of shots) {
    drawTrail(s);
    if (s.ball) {
      rect(s.x - 1, s.y + 2, 18, 12, "#0B080D");
      rect(s.x + 2, s.y - 1, 12, 18, "#0B080D");
      rect(s.x + 2, s.y + 2, 12, 12, "#4a4550");
      rect(s.x + 3, s.y + 3, 5, 4, "#8b8794");
      continue;
    }
    if (SP) {
      resetSpr();
      const kind = s.bola
        ? "boleadora"
        : s.spit
          ? "spit"
          : s.good || s.lob
            ? s.fire || s.torch
              ? "fire_stone"
              : "stone"
            : "bullet";
      const sw = s.spit ? s.w || 8 : 8,
        sh = s.spit ? s.h || 8 : 8;
      sprite(kind, s.bola ? "spin" : "fly", world.time, s.x, s.y, sw, sh, s.vx < 0 ? -1 : 1);
    } else
      rect(
        s.x,
        s.y,
        s.fire || s.bola || s.spit ? 13 : 7,
        s.fire || s.bola || s.spit ? 10 : 6,
        s.good
          ? s.bola
            ? "#c9a46a"
            : s.fire
              ? "#ff9e49"
              : s.spit
                ? "#b3deac"
                : "#eee0b3"
          : s.lob ? "#eee0b3" : "#ef7356",
      );
  }
}
function drawParticles() {
  for (const p of particles) {
    const sz = p.s || 4;
    ctx.globalAlpha = p.life ? Math.min(1, (p.t / p.life) * 1.8) : 1;
    if (p.star) {
      rect(p.x - 1, p.y - 4, 2, 8, p.color);
      rect(p.x - 4, p.y - 1, 8, 2, p.color);
    } else rect(p.x - sz / 2, p.y - sz / 2, sz, sz, p.color);
  }
  ctx.globalAlpha = 1;
}
// Estela corta detrás de piedras y bolas (posiciones previas estimadas por la velocidad).
function drawTrail(s) {
  if (s.spit || !s.good) return;
  const col = s.fire ? "#ff9e49" : s.bola ? "#c9a46a" : "#f4ead3";
  for (let k = 1; k <= 3; k++) {
    ctx.globalAlpha = 0.42 - k * 0.12;
    const z = s.fire ? 6 - k : 5 - k;
    rect(s.x + 4 - s.vx * 0.014 * k - z / 2, s.y + 4 - s.vy * 0.014 * k - z / 2, z, z, col);
  }
  ctx.globalAlpha = 1;
}
function drawFx() {
  if (!SP) return;
  for (const f of fx) {
    resetSpr();
    const sz = SP.size(f.kind);
    const y = sz.anchor === "center" ? f.y - sz.h / 2 : f.y - sz.h;
    sprite(f.kind, f.anim, f.t, f.x - sz.w / 2, y, sz.w, sz.h, f.face);
  }
}
function draw() {
  const camR = Math.round(cam),
    [shX, shY] = outroShake(),
    [hkX, hkY] = hitShake();
  ctx.save();
  ctx.translate(shX + hkX, shY + hkY); // sacudida del golpe final (0 fuera de la escena)
  if (BG) BG.drawBackground(ctx, camR, renderT, BG_OPTS);
  else drawLegacyBackground();
  ctx.save();
  ctx.translate(-camR, 0);
  if (player && SP) drawEnemies(true);
  drawPortBack(camR);
  if (BG) {
    const deck = STAGE_CONFIG.deck || END;
    if (BG.drawGorge) for (const g of gaps) BG.drawGorge(ctx, g.x, GROUND, g.w, H - GROUND, camR, renderT);
    for (const l of lands) BG.drawGround(ctx, l.x, GROUND, Math.min(l.x + l.w, deck) - l.x, H - GROUND, camR);
    if (deck < END && BG.drawDeck) BG.drawDeck(ctx, deck, GROUND, END - deck, H - GROUND, camR, renderT, deckLift);
    for (const p of platforms) if (!p.rope && p.house == null) BG.drawPlatform(ctx, p.x, p.y, p.w, GROUND - p.y, camR);
    if (BG.drawRopeBridge) for (const g of gaps) BG.drawRopeBridge(ctx, g, platforms.filter((p) => p.rope && p.x >= g.x && p.x < g.x + g.w), GROUND, camR);
  } else drawLegacyGround();
  drawHouses();
  if (player) drawPort();
  drawPiles();
  if (player) {
    if (world && !world.optionalCompleted) {
      const o = STAGE_CONFIG.optional;
      rect(o.x, o.y, o.w, o.h, "#e9b53b");
      rect(o.x + 7, o.y + 7, 14, 14, "#a8301f");
      ctx.font = "12px sans-serif";
      ctx.fillStyle = "#f2e6cc";
      ctx.textAlign = "center";
      ctx.fillText(STAGE_CONFIG.optionalLabel, o.x + o.w / 2, o.y - 12);
      ctx.textAlign = "left";
    }
    drawShadows();
    drawCrossing();
    drawRefuge();
    drawAllies();
    drawLlama();
    drawEnemies(false);
    drawPlayer(); // el héroe va delante de la llama y de las apachetas
    drawFlood();
    drawShots();
    drawFx();
    drawOutro();
    drawParticles();
    drawSpitReactions();
    drawHouseAlerts();
    if (!world.outro && !talking()) drawPrompts();
  }
  ctx.restore();
  if (BG && BG.drawForeground) BG.drawForeground(ctx, camR, renderT, BG_OPTS);
  ctx.restore();
  drawOutroScreen();
  if (UI) return drawCanvasNotices(); // el HUD vive en HTML (ui.js); aquí solo avisos
  drawTip(140 + drawStory(140));
  rect(18, 18, HUD_W, 58, "#102b30e8");
  ctx.font = "bold 16px sans-serif";
  ctx.fillStyle = "#f3d394";
  ctx.fillText("CHANKAS", 34, 42);
  if (player) {
    ctx.font = "14px sans-serif";
    ctx.fillStyle = "#f6e9cc";
    ctx.fillText(hudLine(), 34, 63);
    ctx.textAlign = "right";
    ctx.fillText("QUIPU " + score, W - 28, 38);
    ctx.fillText(Math.round((player.x / END) * 100) + "% DEL CAMINO", W - 28, 60);
    ctx.textAlign = "left";
    if (player.ammo === 0) {
      ctx.fillStyle = "#f8d48c";
      ctx.fillText("Manta vacía: J golpea con la macana · recarga en una apacheta (E)", 230, 128);
    }
    if (player.x > piles[ARENA_PILE] - 100) {
      ctx.fillStyle = "#f8d48c";
      ctx.fillText(STAGE_CONFIG.bossTitle, 580, 100);
    }
  }
}
// Con el HUD HTML superpuesto (vida y provisiones arriba a la izquierda, etapa y pausa a la
// derecha), los avisos del canvas van por debajo de esa franja.
const NOTICE_Y = 150,
  TIP_Y = GROUND + 34;
function drawCanvasNotices() {
  if (!player || state !== "playing" || world.outro) return;
  // Un solo rótulo arriba a la vez que el diálogo: el título del jefe cede el sitio. Los consejos van
  // sobre la banda de suelo, donde no tapan ni al jefe ni a lo que hay que mirar.
  const told = drawStory(NOTICE_Y),
    y = NOTICE_Y + told;
  if (player.ammo === 0)
    drawNotice("Manta vacía: J golpea con la macana · E recarga en la apacheta o la llama", y);
  else if (!told && player.x > piles[ARENA_PILE] - 100 && arenaLive())
    drawNotice(STAGE_CONFIG.bossTitle, y, "#E9B53B");
  if (!talking()) drawTip(TIP_Y);
}
// Rótulo de narración: quién habla (oro) y una frase. Si espera al jugador, la tecla y una flecha que late.
function drawStory(y) {
  const st = world && world.story;
  if (!st || !player || state !== "playing" || world.outro) return 0;
  const line = st.lines[st.i];
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, st.wait ? st.i || st.t * 6 : Math.min(st.t * 6, (readTime(line.text) - st.t) * 5)));
  ctx.font = PROMPT_FONT;
  const w = Math.round(Math.min(W - 40, Math.max(420, ctx.measureText(line.text).width + 36))),
    h = 62,
    x = Math.round(W / 2 - w / 2),
    k = Math.min(promptScale, (W - 24) / w);
  ctx.translate(W / 2, y);
  ctx.scale(k, k);
  ctx.translate(-W / 2, -y);
  rect(x - 2, y - 2, w + 4, h + 4, "#E9B53B");
  rect(x, y, w, h, "#0B080De8");
  rect(x, y + h - 3, w, 3, "#A8301F");
  ctx.textBaseline = "middle";
  ctx.font = "bold 13px 'Atkinson Hyperlegible', 'Segoe UI', sans-serif";
  ctx.fillStyle = "#E9B53B";
  ctx.fillText(line.who, x + 16, y + 18);
  if (st.wait) {
    const cue = COARSE && COARSE.matches ? "Toca" : "Enter";
    ctx.font = KBD_FONT;
    const kw = Math.round(ctx.measureText(cue).width + 14),
      kx = x + w - kw - 28,
      ay = y + 15 + (!reducedMotion() && st.t % 1 > 0.5 ? 2 : 0);
    rect(kx, y + 8, kw, 21, "#8A7D66");
    rect(kx, y + 8, kw, 18, "#F2E6CC");
    ctx.fillStyle = "#16121A";
    ctx.fillText(cue, kx + 7, y + 17.5);
    for (let n = 0; n < 3; n++) rect(x + w - 21 + n * 2, ay + n * 2, 10 - n * 4, 2, "#E9B53B");
  }
  ctx.font = PROMPT_FONT;
  ctx.fillStyle = "#F2E6CC";
  ctx.fillText(line.text, x + 16, y + 41);
  ctx.textBaseline = "alphabetic";
  ctx.restore();
  return h * k + 14; // alto que ocupa, con su margen: lo siguiente va debajo aunque se amplíe
}
// Aviso del rescate automático (enseña la tecla H / el botón de la llama).
function drawTip(y) {
  if (!player || state !== "playing" || !world.tip) return;
  ctx.save();
  ctx.globalAlpha = Math.min(1, world.tip.t * 2);
  drawNotice(world.tip.text, y, "#c3eaa8");
  ctx.restore();
}
const HUD_W = 470;
// Corazones con tope: nunca desbordan el panel (con más vida se muestra «♥×N»).
function hudHearts(hp) {
  hp = Math.max(0, Math.floor(hp));
  return hp > HUD_HEARTS ? "♥×" + hp : "♥".repeat(hp);
}
function hudLine() {
  return (
    "VIDA " +
    hudHearts(player.hp) +
    "   PIEDRAS " +
    player.ammo +
    "/" +
    MAX_AMMO +
    "   FUEGO " +
    player.fire +
    "   BOLAS " +
    player.bola +
    "   LLAMA " +
    "●".repeat(world.spitCharges) +
    "○".repeat(SPIT.max - world.spitCharges)
  );
}
// ---------------------------------------------------------------------------
// Mapa de misiones (art/map.js). Solo la etapa 1 es jugable; las demás se pueden
// seleccionar para leer su ficha. El progreso (etapas completadas) se guarda en
// localStorage; si el módulo del mapa falta o no puede prepararse, se va directo al nivel.
const PROGRESS_KEY = "chankas.progress.v1",
  MAP_WALK = 2.2; // segundos que tarda el héroe entre dos etapas
// armed: etapa elegida con un toque/clic previo (el segundo toque sobre ella la juega).
const mapS = { progress: 0, selected: 0, heroT: 0, walk: null, msg: 0, armed: -1 };
let mapOk = null, cloudProgress = 0;
function restoreCloudProgress(progress) {
  const completed = progress && progress.completedStages;
  if (!Array.isArray(completed)) return;
  if (completed.includes(1)) cloudProgress = 1;
  saveProgress(cloudProgress);
}
addEventListener("chankas-profile", event => restoreCloudProgress(event.detail && event.detail.progress));
// El perfil puede haber llegado mientras el navegador descargaba game.js.
if (COMPETITION && COMPETITION.getProgress) restoreCloudProgress(COMPETITION.getProgress());
function mapReady() {
  if (mapOk === null) {
    try {
      mapOk = !!(MAP && MAP.stages && MAP.stages.length && MAP.prepare());
    } catch {
      mapOk = false;
    }
  }
  return mapOk;
}
function stageCount() {
  return MAP && MAP.stages ? MAP.stages.length : 1;
}
function clampProgress(v) {
  v = Math.floor(Number(v));
  return Number.isFinite(v) ? Math.max(0, Math.min(stageCount(), v)) : 0;
}
function loadProgress() {
  let v = 0;
  try {
    const raw = window.localStorage?.getItem(PROGRESS_KEY);
    if (raw != null) v = JSON.parse(raw)?.progress;
  } catch {}
  return (mapS.progress = clampProgress(Math.max(Number(v) || 0, cloudProgress, mapS.progress)));
}
// Fusiona con lo guardado y lo que hay en memoria: el progreso nunca retrocede.
function saveProgress(v) {
  mapS.progress = Math.max(clampProgress(v), loadProgress());
  try {
    window.localStorage?.setItem(PROGRESS_KEY, JSON.stringify({ progress: mapS.progress }));
  } catch {}
}
// Abre el mapa. afterWin: la etapa 1 queda completada y el héroe camina a la siguiente.
function openMap(afterWin = false) {
  if (!mapReady()) return false;
  if (COMPETITION && state !== "won") COMPETITION.reset();
  if (afterWin) saveProgress(Math.max(loadProgress(), curStage + 1));
  if (afterWin && mapS.progress >= stageCount()) {
    // Campaña completa: no hay a dónde seguir. El héroe queda en la etapa recién ganada.
    mapS.walk = null;
    mapS.heroT = mapS.selected = Math.min(curStage, stageCount() - 1);
  } else if (afterWin) {
    const last = stageCount() - 1;
    const to = Math.min(mapS.progress, last);
    mapS.walk = to > 0 ? { from: to - 1, to, t: 0 } : null;
    mapS.heroT = mapS.walk ? mapS.walk.from : to;
    mapS.selected = to;
  } else {
    loadProgress();
    mapS.walk = null;
    mapS.heroT = mapS.selected = Math.min(mapS.progress, stageCount() - 1);
  }
  mapS.msg = 0;
  mapS.armed = -1;
  state = "map";
  holdKeys();
  overlay.style.display = "none";
  restartBtn.hidden = true;
  return true;
}
function stagePlayable(i) {
  const s = MAP && MAP.stages && MAP.stages[i];
  if (!s || !s.playable) return false;
  return (MAP.statusOf ? MAP.statusOf(i, mapS.progress) : "current") !== "locked";
}
function playStage(i) {
  if (state !== "map") return false;
  if (!stagePlayable(i)) {
    mapS.msg = 1.6; // aviso «Próximamente» en pantalla
    tone(160);
    return false;
  }
  mapS.walk = null;
  if (canvas.style) canvas.style.cursor = "default";
  curStage = i;
  reset();
  return true;
}
// Devuelve true si el mapa gestionó la tecla.
function mapKey(code) {
  if (state !== "map") return false;
  const n = stageCount();
  // Izquierda/arriba = etapa anterior; derecha/abajo = siguiente (lista vertical del panel).
  if (code === "ArrowLeft" || code === "KeyA" || code === "ArrowUp" || code === "KeyW")
    mapS.selected = Math.max(0, mapS.selected - 1);
  else if (code === "ArrowRight" || code === "KeyD" || code === "ArrowDown" || code === "KeyS")
    mapS.selected = Math.min(n - 1, mapS.selected + 1);
  else if (code === "Enter" || code === "NumpadEnter" || code === "KeyJ" || code === "Space") {
    playStage(mapS.selected);
    return true;
  } else return false;
  mapS.armed = -1;
  tone(520);
  return true;
}
function updateMap(dt) {
  if (mapS.msg > 0) mapS.msg = Math.max(0, mapS.msg - dt);
  const w = mapS.walk;
  if (!w) return;
  w.t += dt / MAP_WALK;
  if (w.t >= 1) {
    mapS.heroT = w.to;
    mapS.walk = null;
  } else mapS.heroT = w.from + (w.to - w.from) * w.t;
}
// Mapa en pantallas estrechas: con la interfaz HTML (el panel va debajo), el canvas pasa a
// un encuadre vertical 3:4 (780×1040) centrado en el Perú; al salir del mapa vuelve a 960×540.
const MAP_PORTRAIT = { w: 780, h: 1040, maxStage: 640 };
const MAP_HTML_CARTOUCHE = 1000; // = @container stage (min-width: 1000px) de style.css
let stageW = 0; // ancho CSS del escenario (ResizeObserver)
if (typeof ResizeObserver !== "undefined" && canvas.parentElement)
  new ResizeObserver((en) => {
    stageW = (en[0] && en[0].contentRect.width) || 0;
  }).observe(canvas.parentElement);
function mapLayout() {
  return state === "map" && UI && stageW > 0 && stageW < MAP_PORTRAIT.maxStage ? "portrait" : "landscape";
}
function fitCanvas() {
  const layout = mapLayout(),
    p = layout === "portrait";
  const cw = p ? MAP_PORTRAIT.w : W,
    ch = p ? MAP_PORTRAIT.h : H;
  if (canvas.width !== cw || canvas.height !== ch) {
    canvas.width = cw;
    canvas.height = ch;
  }
  if (canvas.dataset && canvas.dataset.layout !== layout) canvas.dataset.layout = layout;
  return layout;
}
// Mientras se mira el mapa, el fondo de la etapa elegida se va pintando aparte.
function warmStage(i) {
  const id = STAGE_ORDER[i];
  if (BG && BG.warm && id && stagePlayable(i)) BG.warm({ ...BG_OPTS, levelLength: STAGES[id].length, stage: id });
}
function drawMap() {
  warmStage(mapS.selected);
  const layout = fitCanvas(),
    cw = canvas.width || W,
    ch = canvas.height || H;
  MAP.draw(ctx, renderT, {
    width: cw,
    height: ch,
    layout,
    progress: mapS.progress,
    selected: mapS.selected,
    heroT: mapS.heroT,
    card: !UI, // con ui.js la ficha es el panel HTML «Las cinco cuerdas»
    // En escritorio ancho la página muestra su cartela HTML encima: no se duplica.
    cartouche: !(UI && stageW >= MAP_HTML_CARTOUCHE),
  });
  if (mapS.msg > 0) {
    // Centrado en la zona del mapa (sin la ficha del canvas, en todo el ancho).
    const mx = UI || layout === "portrait" ? cw / 2 : 360,
      my = layout === "portrait" ? ch / 2 : 264,
      k = layout === "portrait" ? 1.6 : 1;
    ctx.save();
    ctx.translate(mx, my);
    ctx.scale(k, k);
    ctx.globalAlpha = Math.min(1, mapS.msg * 2);
    rect(-210, -28, 420, 56, "#1b1210ee");
    ctx.textAlign = "center";
    ctx.font = "bold 18px Georgia, serif";
    ctx.fillStyle = "#f2c14e";
    ctx.fillText(MAP.stages[mapS.selected] && MAP.stages[mapS.selected].playable ? "Bloqueada" : "Próximamente", 0, -4);
    ctx.font = "13px Georgia, serif";
    ctx.fillStyle = "#f6e9cc";
    ctx.fillText(MAP.stages[mapS.selected] && MAP.stages[mapS.selected].playable ? "Termina antes la etapa anterior." : "La próxima etapa está en construcción.", 0, 16);
    ctx.restore();
    ctx.textAlign = "left";
  }
}
// Ratón / toque en el mapa: un toque selecciona; tocar la etapa ya elegida la juega.
function canvasPoint(e) {
  const r = canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
  if (!r || !r.width) return [e.offsetX ?? 0, e.offsetY ?? 0];
  // En el encuadre vertical el canvas mide 780×1040: se escala con su tamaño real.
  const cw = canvas.width || W,
    ch = canvas.height || H;
  return [((e.clientX - r.left) * cw) / r.width, ((e.clientY - r.top) * ch) / r.height];
}
function mapPointer(x, y) {
  if (state !== "map") return -1;
  // Botón de la ficha: juega la etapa elegida (o avisa «Próximamente»).
  if (!UI && MAP.buttonAt && MAP.buttonAt(x, y)) {
    playStage(mapS.selected);
    return mapS.selected;
  }
  const i = MAP.stageAt ? MAP.stageAt(x, y) : -1;
  if (i < 0) return -1;
  if (i === mapS.selected && mapS.armed === i) playStage(i);
  else {
    mapS.selected = mapS.armed = i;
    tone(520);
  }
  return i;
}
canvas.onpointerdown = (e) => {
  // Jugando, tocar el escenario pasa a la frase siguiente.
  if (state === "playing" && (advanceStory() || skipOutro())) return void e.preventDefault?.();
  if (state !== "map") return;
  e.preventDefault?.();
  mapPointer(...canvasPoint(e));
};
canvas.onpointermove = (e) => {
  if (state !== "map" || !MAP.stageAt || !canvas.style) return;
  const [x, y] = canvasPoint(e);
  canvas.style.cursor =
    MAP.stageAt(x, y) >= 0 || (!UI && MAP.buttonAt && MAP.buttonAt(x, y)) ? "pointer" : "default";
};
// ---------------------------------------------------------------------------
// Modelos de vista para la interfaz HTML (funciones puras: se prueban en tests/game.cjs).
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"],
  START_FIRE = 5;
let curStage = 0; // etapa que se está jugando (índice en MAP.stages)
function quipu(n) {
  return String(Math.max(0, Math.floor(Number(n) || 0))).padStart(4, "0");
}
function clampN(v, lo, hi) {
  v = Number(v);
  return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo;
}
// HUD: vida, armas, cargas de la llama y quipu. p/w pueden faltar (título): valores iniciales.
function hudView(p, w, sc) {
  const hp = p ? Math.floor(clampN(p.hp, 0, MAX_HP)) : MAX_HP;
  const loads = w && w.loads != null ? Math.floor(clampN(w.loads, 0, LLAMA_LOADS)) : LLAMA_LOADS;
  const spit = w && w.spitCharges != null ? Math.floor(clampN(w.spitCharges, 0, SPIT.max)) : SPIT.max;
  // Progreso de la carga que se está recuperando (0..1, en pasos de 5 % para no tocar el DOM
  // en cada frame).
  const spitFill = spit < SPIT.max ? Math.floor(clampN(w.spitRecharge / SPIT.recharge, 0, 1) * 20) / 20 : 0;
  return {
    spit,
    spitMax: SPIT.max,
    spitFill,
    spitLabel:
      "Escupitajos de la llama: " + spit + " de " + SPIT.max + (spit < SPIT.max ? ", recuperando" : ""),
    spitHint: !!(w && w.tip),
    hp,
    maxHp: MAX_HP,
    lifeLabel: "Vida: " + hp + " de " + MAX_HP,
    ammo: p ? p.ammo : MAX_AMMO,
    maxAmmo: MAX_AMMO,
    fire: p ? p.fire : START_FIRE,
    bola: p ? p.bola : MAX_BOLA,
    weapon: (p && p.weapon) || "J",
    loads,
    maxLoads: LLAMA_LOADS,
    loadLabel: "Carga de la llama: " + loads + " de " + LLAMA_LOADS,
    quipu: quipu(sc),
  };
}
// Barra de ruta: n etapas en columnas iguales; el marcador avanza desde la etapa actual hacia la
// siguiente según el % recorrido del nivel. Posiciones en % del ancho de la barra.
function routeView(stage, pct, n) {
  n = Math.max(1, Math.floor(n) || 1);
  stage = Math.floor(clampN(stage, 0, n - 1));
  pct = Math.round(clampN(pct, 0, 100));
  const at = (i) => ((i + 0.5) / n) * 100;
  const next = stage < n - 1 ? at(stage + 1) : at(stage);
  const marker = Math.round((at(stage) + ((next - at(stage)) * pct) / 100) * 10) / 10;
  return {
    stage,
    roman: ROMAN[stage] || String(stage + 1),
    pct,
    start: at(0),
    end: at(n - 1),
    marker,
    fill: Math.round((marker - at(0)) * 10) / 10,
  };
}
// Disposición de los controles según el tipo de puntero (no el user agent): con puntero
// grueso (táctil) los mandos van sobre el juego; con ratón, barra bajo el juego + teclado.
// (COARSE se define junto a rescueTip.)
function viewport() {
  return {
    w: Number(window.innerWidth) || W,
    h: Number(window.innerHeight) || H,
    coarse: !!(COARSE && COARSE.matches),
  };
}
function controlLayout(vp) {
  return vp && vp.coarse ? "touch" : "desktop";
}
// «Gira tu teléfono»: en táctil y en vertical, solo mientras se juega (o en su pausa).
function needsRotate(layout, w, h, st) {
  return layout === "touch" && Number(h) > Number(w) && (st === "playing" || st === "paused");
}
// Pausa automática al girar a vertical y reanudación al volver a horizontal (solo si la pausa
// la puso el giro). held = la pausa actual es del giro.
function rotateStep(st, rotate, held) {
  if (rotate && st === "playing") return { act: "pause", held: true };
  if (!held) return { act: null, held: false };
  if (st !== "paused") return { act: null, held: false }; // se salió de la pausa por otra vía
  return rotate ? { act: null, held: true } : { act: "resume", held: false };
}
// Cruceta: desplazamiento (dx, dy) desde el centro y radio r → teclas. Zona muerta central;
// arriba = saltar. Abajo no tiene acción (el juego no agacha).
// Zona muerta mínima y zonas laterales anchas: el pulgar se desliza de izquierda a derecha sin
// levantarse y sin huecos. Arriba solo salta si el gesto es claramente hacia arriba (caminar con
// el pulgar algo alto no hace saltar); el botón SALTAR es la vía principal.
function padKeys(dx, dy, r) {
  const out = [];
  if (!(r > 0) || !Number.isFinite(dx) || !Number.isFinite(dy)) return out;
  const nx = dx / r,
    ny = dy / r;
  if (Math.hypot(nx, ny) < 0.16) return out;
  if (nx <= -0.18) out.push("ArrowLeft");
  else if (nx >= 0.18) out.push("ArrowRight");
  if (ny <= -0.55 && -ny >= Math.abs(nx) * 0.75) out.push("ArrowUp");
  return out;
}
// Botón de disparo táctil: dispara el arma elegida; sin munición de esa arma, la huaraca
// (que a su vez golpea con la macana si la manta está vacía).
function fireKey(p) {
  const w = (p && p.weapon) || "J";
  if (w === "K" && p.fire > 0) return "KeyK";
  if (w === "L" && p.bola > 0) return "KeyL";
  return "KeyJ";
}
let rotateHeld = false;
function stageInfo() {
  return MAP && MAP.stages && MAP.stages.length
    ? MAP.stages.map((s) => ({
        id: s.id,
        name: s.name,
        short: s.short || s.name,
        place: s.place || "",
        year: s.year || "",
        fictional: !!s.fictional,
      }))
    : [{ id: "sacsayhuaman", name: "El paso de los andenes", place: "Cusco", year: "1536", fictional: false }];
}
function stageNames() {
  return MAP && MAP.stages && MAP.stages.length
    ? MAP.stages.map((s) => s.name)
    : ["El paso de los andenes"];
}
function statusLabel(i) {
  const st = MAP && MAP.statusOf ? MAP.statusOf(i, mapS.progress) : "current";
  if (st === "completed") return { status: st, label: "COMPLETADA" };
  if (st === "locked") return { status: st, label: "Bloqueada" };
  return { status: st, label: stagePlayable(i) ? "EN CURSO" : "PRÓXIMAMENTE" };
}
// Panel del mapa «Las cinco cuerdas».
function mapPanelView() {
  const stages = (MAP && MAP.stages) || [];
  const sel = Math.floor(clampN(mapS.selected, 0, Math.max(0, stages.length - 1)));
  const s = stages[sel] || {};
  const fiction = String(s.fiction || "").replace(/^Ficción:\s*/, "");
  const playable = stagePlayable(sel);
  return {
    selected: sel,
    rows: stages.map((st, i) => ({ roman: ROMAN[i] || String(i + 1), name: st.name, ...statusLabel(i) })),
    history: s.history || "",
    fiction: fiction ? fiction[0].toUpperCase() + fiction.slice(1) : "",
    playable,
    lead: mapS.progress >= stages.length && stages.length
      ? "Las cinco cuerdas están anudadas. Elige cualquier etapa para volver a jugarla."
      : "Cada etapa es una cuerda del quipu que llevarás a tu pueblo, Andahuaylas.",
    playLabel: playable ? "Jugar etapa " + (ROMAN[sel] || sel + 1) : s.playable ? "Bloqueada" : "Próximamente",
    notice: mapS.msg > 0 ? (s.playable ? "Termina antes la etapa " + (ROMAN[sel - 1] || sel) + "." : "Próximamente: la etapa " + (ROMAN[sel] || sel + 1) + " está en construcción.") : "",
  };
}
// Frase en curso para el lector de pantalla. No depende de la pausa: al volver no se repite.
function talkText() {
  if (!world) return "";
  if (world.outro) return STAGE_CONFIG.outroEnd && world.speech.length ? world.speech[world.speech.length - 1].text : "";
  const st = world.story;
  if (!st) return "";
  const how = COARSE && COARSE.matches ? "Toca para seguir." : "Enter para seguir, X para omitir.";
  return st.lines[st.i].who + ": " + st.lines[st.i].text + (st.wait && !st.i ? " " + how : "");
}
function uiView() {
  const names = stageNames(),
    info = stageInfo(),
    vp = viewport(),
    layout = controlLayout(vp),
    cur = info[Math.min(curStage, info.length - 1)];
  return {
    layout,
    rotate: needsRotate(layout, vp.w, vp.h, state),
    // Recargar contextual (táctil): solo cuando sirve (junto a una apacheta con la manta o las
    // boleadoras sin llenar, o junto a la llama cuando su recarga cabe). La llama va siempre al
    // lado: mostrarlo siempre era ruido.
    reload: !!(
      state === "playing" &&
      player &&
      world &&
      ((nearPile() >= 0 && (player.ammo < MAX_AMMO || player.bola < MAX_BOLA)) || llamaPromptVisible())
    ),
    stages: info,
    stagePlace: cur.place,
    stageYear: cur.year,
    state,
    difficulty: difficultyId,
    difficultyName: difficulty.name,
    sound,
    hasMap: !!(MAP && MAP.stages && MAP.stages.length),
    hud: hudView(player, world, score),
    scene: state === "playing" && inFinale() ? "finale" : "",
    talking: talking(),
    talk: talkText(),
    skip: talking() || (state === "playing" && !!world && !!world.outro && !!STAGE_CONFIG.outroEnd && world.outro.t >= 1 && !inFinale()),
    route: routeView(curStage, player ? (player.x / END) * 100 : 0, names.length),
    stageNames: names,
    stageName: names[Math.min(curStage, names.length - 1)],
    map: state === "map" ? mapPanelView() : null,
  };
}
// Volver a la pantalla de título (la partida en curso se abandona).
function goTitle() {
  if (COMPETITION) COMPETITION.reset();
  state = "menu";
  player = null;
  world = null;
  shots = [];
  enemies = [];
  particles = [];
  fx = [];
  cam = 0;
  holdKeys();
  mapS.walk = null;
  overlay.style.display = "none";
  restartBtn.hidden = true;
  return true;
}
// Acciones de la interfaz HTML. game.js decide; la interfaz solo refleja el estado.
function uiAction(name, arg) {
  switch (name) {
    case "start": // título → etapa I
      if (state !== "menu") return false;
      curStage = 0;
      reset();
      return true;
    case "map":
      if (state === "map") return false;
      return openMap(state === "won");
    case "pause": // botón táctil
      if (state !== "playing" && state !== "paused") return false;
      pause();
      return true;
    case "suspend": // salir de pantalla completa, pestaña oculta: pausa sin alternar
      // Una suspensión explícita retira la reanudación automática al volver a horizontal.
      if (state === "paused" && rotateHeld) return !(rotateHeld = false);
      if (state !== "playing") return false;
      pause();
      return true;
    case "story-skip":
      return state === "playing" && (skipStory() || skipOutro(true));
    case "weapon":
      return selectWeapon(["J", "K", "L"][arg]);
    case "resume":
      if (state !== "paused") return false;
      pause();
      return true;
    case "restart":
      if (state !== "paused" && state !== "lost" && state !== "won") return false;
      reset();
      return true;
    case "title":
      return goTitle();
    case "sound":
      toggleSound();
      return true;
    case "select": {
      if (state !== "map") return false;
      const i = Math.floor(clampN(arg, 0, stageCount() - 1));
      // Elegir la etapa ya elegida la juega (como el segundo toque en el canvas).
      if (i === mapS.selected) return playStage(i);
      tone(520);
      mapS.selected = i;
      mapS.armed = -1;
      return true;
    }
    case "play":
      return playStage(mapS.selected);
  }
  return false;
}
const REDUCED_MOTION =
  typeof window.matchMedia === "function" ? window.matchMedia("(prefers-reduced-motion: reduce)") : null;
function loop(t) {
  const dt = Math.min((t - last) / 1000, 0.033);
  last = t;
  // prefers-reduced-motion: fuera del juego (título, pausa, mapa) se congelan las
  // animaciones decorativas del escenario; jugando siguen, son información de juego.
  if (state === "playing" || !REDUCED_MOTION || !REDUCED_MOTION.matches) renderT += dt;
  if (state === "map") {
    updateMap(dt);
    drawMap();
  } else {
    fitCanvas(); // fuera del mapa, siempre 960×540
    // Hit-stop: unos fotogramas congelados al golpear (el dibujo sigue).
    if (state === "playing") {
      if (hitStop > 0) hitStop -= dt;
      else update(dt);
      if (shakeT > 0) shakeT -= dt;
    }
    else if (state === "won" || state === "lost") {
      updateFx(dt);
      if (llamaS) llamaS.animT += dt; // la llama sigue celebrando tras la victoria
    }
    draw();
  }
  if (UI) {
    const vp = viewport(),
      r = rotateStep(state, needsRotate(controlLayout(vp), vp.w, vp.h, state), rotateHeld);
    rotateHeld = r.held;
    if (r.act) pause(); // pausa al girar a vertical / reanuda al volver a horizontal
    UI.sync();
  }
  if (COMPETITION) COMPETITION.sync(uiView());
  requestAnimationFrame(loop);
}
if (UI) UI.init({ view: uiView, action: uiAction });
else overlay.style.display = "flex"; // sin ui.js: la tarjeta clásica hace de título
requestAnimationFrame(loop);
