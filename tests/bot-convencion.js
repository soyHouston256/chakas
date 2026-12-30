// Jugador automático de la etapa III para las pruebas. Solo mira el estado y devuelve las teclas
// que pulsaría (códigos de KeyboardEvent): no mueve al héroe ni toca vidas, enemigos o posiciones.
// Quien lo usa convierte la lista en eventos keydown/keyup reales (tests/game.cjs).
var botJumpEnd = 0; // instante (world.time) en que suelta el salto: no depende de cuántas veces se llame
var botDry = false;
function botKeys() {
  const out = new Set(),
    pc = player.x + player.w / 2,
    feet = player.y + player.h,
    foes = enemies.filter((e) => !e.dead && onScreen(e) && e.x > player.x - 260),
    boss = enemies.find((e) => isBoss(e) && !e.dead),
    ahead = foes.filter((e) => e.x > player.x - 40).sort((a, b) => a.x - b.x)[0],
    gap = gaps.find((g) => pc < g.x + g.w && pc > g.x - 260);
  let move = 1;
  const jump = () => {
    if (player.ground && world.time >= botJumpEnd) botJumpEnd = world.time + 0.43;
  };
  const face = (e) => (e.x + e.w / 2 > pc ? 1 : -1);
  const inGap = overGap(player.x, player.w) || player.on?.rope;
  const reach = ahead ? ahead.x - player.x : Infinity;
  // Provisiones: apacheta o alforjas de la llama.
  if (player.ammo <= 8 && Math.floor(world.time * 4) % 2) out.add("KeyE");
  if (inGap) {
    // Sobre las sogas no se para: corre y salta al final de cada tramo.
    const p = player.on;
    if (p && player.x + player.w > p.x + p.w - 8) jump();
  } else if (boss && player.x > piles[ARENA_PILE] - 20) {
    const dx = Math.abs(boss.x - player.x),
      f = face(boss),
      wave = world.waves.find((w) => (pc - w.x) * w.v > 0 && Math.abs(pc - w.x) < 95);
    move = dx > 300 ? f : dx < 190 ? -f : 0;
    if (player.x < STAGE_CONFIG.deck + 40) move = 1;
    if (player.x > END - 120) move = -1;
    if (wave) jump();
    // Sin piedras y con la llama descargada: vuelve a la apacheta de la roca (una recarga por
    // vida). Si también se agotó, sigue de cerca: LANZAR sin piedras da un golpe de macana.
    botDry = player.ammo === 0 && world.loads < 1 && world.arenaReloads > 0;
    if (!player.ammo && !botDry) move = dx > 60 ? f : 0;
    if (botDry) move = nearPile() === ARENA_PILE ? 0 : pc > piles[ARENA_PILE] ? -1 : 1;
    if (botDry) out.add("KeyE");
    else if (!move && player.face !== f) move = f;
    else if (player.face === f) out.add(player.fire > 0 && dx < 330 && boss.wind > 0 ? "KeyK" : "KeyJ");
    if (dx < 230) out.add("KeyH");
    if (boss.mode === "sling" && player.bola > 0 && dx < 260 && player.face === f) out.add("KeyL");
  } else if (ahead && reach < 330 && !(gap && ahead.x > gap.x)) {
    const shielded = ahead.type === 6 && !guardianOpen(ahead);
    move = reach < 130 ? -1 : reach > 240 ? 1 : 0;
    if (gap && gap.x < player.x + 40) move = Math.min(move, 0);
    if (shielded && reach < 300) jump(); // la rodela no cubre lo que cae de arriba
    if (!move && player.face !== face(ahead)) move = face(ahead);
    if (player.face === face(ahead) && (!shielded || (!player.ground && player.vy > -330))) out.add("KeyJ");
    if (reach < 220) out.add("KeyH");
  } else if (ahead && reach < 560 && ahead.type !== 6 && !gap) {
    out.add("KeyJ");
  }
  // Piedras por alto: salir de la marca. Balas: saltarlas.
  if (!inGap) {
    const mark = shots.find((s) => s.lob && Math.abs(s.tx - pc) < 52 && s.T - s.t < 0.75);
    const land = lands.find((q) => pc >= q.x && pc <= q.x + q.w);
    if (mark && land) move = (mark.tx <= pc && land.x + land.w - pc > 70) || pc - land.x <= 70 ? 1 : -1;
    if (shots.some((s) => !s.good && !s.lob && Math.abs(s.x - pc) < 110 && (pc - s.x) * s.vx > 0)) jump();
  }
  // Borde de un cañón: salta en carrera.
  if (!inGap && gap && player.ground && move > 0 && pc < gap.x + 20 && player.x + player.w > gap.x - 4) jump();
  if (feet < GROUND - 30 && !gap && !ahead) move = 1;
  if (world.time > botJumpEnd + 5 || world.time < botJumpEnd - 1) botJumpEnd = 0; // etapa reiniciada
  if (world.time < botJumpEnd - 0.04) out.add("Space");
  if (move > 0) out.add("KeyD");
  if (move < 0) out.add("KeyA");
  return [...out];
}
