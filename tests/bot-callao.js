// Jugador automático de la etapa V para las pruebas. Como los otros bots: mira el estado y devuelve
// las teclas que pulsaría; no mueve al héroe ni toca vidas, fogatas, almenaras o enemigos.
var botJumpEnd = 0;
function botKeys() {
  const out = new Set(),
    pc = player.x + player.w / 2,
    boss = enemies.find((e) => isBoss(e) && !e.dead),
    arena = player.x > piles[ARENA_PILE] - 20,
    aboard = !!boss && boss.mode === "aboard",
    signal = world.signals.find((s) => !s.lit),
    foes = enemies.filter((e) => !e.dead && e.mode !== "aboard" && onScreen(e) && (!isBoss(e) || arena) && !(signal && e.x > signal.gate)),
    near = foes.sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0];
  let move = 1;
  const jump = () => {
    if (player.ground && world.time >= botJumpEnd) botJumpEnd = world.time + 0.43;
  };
  if (world.time > botJumpEnd + 5 || world.time < botJumpEnd - 1) botJumpEnd = 0;
  if (player.ammo <= 6 && Math.floor(world.time * 4) % 2) out.add("KeyE");
  // Fogata que sirve para el blanco de turno: la última antes de la almenara, o la del muelle.
  const fire = aboard ? world.fires[world.fires.length - 1] : signal && world.fires.filter((f) => f.x < signal.x && f.x > (world.signals[signal.i - 1]?.gate || 0) && signal.x - f.x < 500).pop();
  const threat = near && Math.abs(near.x - player.x) < (isBoss(near) ? 900 : aboard ? 170 : 360);
  if (threat && !(aboard && fire.out <= 0 && Math.abs(near.x - player.x) > 120)) {
    const dx = near.x + near.w / 2 - pc, d = Math.abs(dx), f = dx > 0 ? 1 : -1, b = isBoss(near);
    move = d > (b ? 330 : 280) ? f : d < (b ? 215 : 120) ? -f : 0;
    if (!player.ammo) move = d > 50 ? f : 0;
    if (!move && player.face !== f) move = f;
    if (player.face === f && d < 520) out.add(player.fire > 0 && b && d < 330 ? "KeyK" : "KeyJ");
    if (d < 220) out.add("KeyH");
    if (b && player.bola > 0 && near.mode === "wind" && d < 260 && player.face === f) out.add("KeyL");
  } else if (fire && player.x > fire.x - 420) {
    const high = fire.base === 350 && !fire.lift, goal = fire.x - (high ? 120 : 110);
    move = Math.abs(goal - pc) < 14 ? 0 : goal > pc ? 1 : -1;
    if (high && player.y + player.h > 352) {
      // La fogata está sobre un muro: subir por delante.
      if (Math.abs(goal - pc) < 40) { move = 0; jump(); }
    } else if (!move) {
      if (player.face < 0) move = 1;
      else if (fire.out <= 0 && (!fire.lift || fire.base > 418)) out.add("KeyJ");
    }
  }
  if (boss && arena && !aboard && player.ammo === 0 && world.loads < 1 && world.arenaReloads > 0) {
    out.delete("KeyJ");
    move = nearPile() === ARENA_PILE ? 0 : pc > piles[ARENA_PILE] ? -1 : 1;
  }
  // Estocada: saltar al salir. Marcas: apartarse. Toneles y balas: saltar.
  if (boss && boss.mode === "lunge" && Math.abs(boss.x - player.x) < 210) jump();
  const mark = shots.find((s) => s.lob && Math.abs(s.tx - pc) < 44 && s.T - s.t < 0.7);
  if (mark) move = mark.tx <= pc ? 1 : -1;
  const ember = world.embers.find((b) => (b.x - pc) * (move || player.face) > 0 && Math.abs(b.x - pc) < 75);
  if (ember && move) jump();
  if (world.barrels.some((b) => Math.abs(b.x + 14 - pc) < 92 && (pc - b.x - 14) * b.v > 0)) jump();
  if (shots.some((s) => !s.good && !s.lob && Math.abs(s.x - pc) < 105 && (pc - s.x) * s.vx > 0)) jump();
  if (player.x > END - 90) move = -1;
  if (world.time < botJumpEnd - 0.04) out.add("Space");
  if (move > 0) out.add("KeyD");
  if (move < 0) out.add("KeyA");
  return [...out];
}
