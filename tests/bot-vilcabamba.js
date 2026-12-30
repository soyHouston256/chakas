// Jugador automático de la etapa IV para las pruebas. Como bot-convencion.js: solo mira el estado y
// devuelve los códigos de tecla que pulsaría; no mueve al héroe ni toca vidas, casas o enemigos.
var botJumpEnd = 0;
function botKeys() {
  const out = new Set(),
    pc = player.x + player.w / 2,
    feet = player.y + player.h,
    boss = enemies.find((e) => isBoss(e) && !e.dead),
    raid = world.houses.find((h) => h.state === "raid" && (!h.late || h.fire > 0)),
    foes = enemies.filter((e) => !e.dead && !hiddenFoe(e) && onScreen(e) && (!isBoss(e) || player.x > piles[ARENA_PILE] - 20)),
    near = foes.sort((a, b) => Math.abs(a.x - player.x) - Math.abs(b.x - player.x))[0];
  let move = 1;
  const jump = () => {
      if (player.ground && world.time >= botJumpEnd) botJumpEnd = world.time + 0.43;
    },
    fight = (e, lo, hi) => {
      const dx = e.x + e.w / 2 - pc, d = Math.abs(dx), f = dx > 0 ? 1 : -1;
      move = d > hi ? f : d < lo ? -f : 0;
      if (!player.ammo) move = d > 50 ? f : 0; // golpe de macana
      if (!move && player.face !== f) move = f;
      if (player.face === f && d < 520) out.add(player.fire > 0 && isBoss(e) && d < 330 ? "KeyK" : "KeyJ");
      if (d < 220) out.add("KeyH");
    };
  if (world.time > botJumpEnd + 5 || world.time < botJumpEnd - 1) botJumpEnd = 0;
  if (player.ammo <= 8 && Math.floor(world.time * 4) % 2) out.add("KeyE");
  const onRoof = raid && player.on === raid.roof;
  if (raid && (raid.fire > 0.25 || (onRoof && raid.fire > 0))) {
    // Al techo de un salto y a pisarlo mientras arda.
    out.add("KeyH");
    move = pc < raid.x + 50 ? 1 : pc > raid.x + raid.w - 50 ? -1 : 0;
    if (!onRoof && !move) jump();
  } else if (raid) {
    if (near) fight(near, 130, 300);
    else move = Math.abs(raid.x + raid.w / 2 - pc) < 30 ? 0 : raid.x + raid.w / 2 > pc ? 1 : -1;
  } else if (near && Math.abs(near.x - player.x) < (isBoss(near) ? 900 : 340)) {
    fight(near, isBoss(near) ? 170 : 120, 290);
  }
  if (boss && player.x > piles[ARENA_PILE] - 20 && !raid) {
    if (player.ammo === 0 && world.loads < 1 && world.arenaReloads > 0) {
      out.delete("KeyJ"); // la E ya se pulsa y se suelta arriba: en la arena recarga cada pulsación
      move = nearPile() === ARENA_PILE ? 0 : pc > piles[ARENA_PILE] ? -1 : 1;
    }
    if (boss.mode === "shove" && Math.abs(boss.x - player.x) < 130) move = boss.x > player.x ? -1 : 1;
  }
  // Marcas de lo que cae por alto, brasas y balas rasas.
  const mark = shots.find((s) => s.lob && !s.house && Math.abs(s.tx - pc) < 55 && s.T - s.t < 0.8);
  if (mark) move = mark.tx <= pc ? 1 : -1;
  if (player.x > END - 90) move = -1;
  const ember = world.embers.find((b) => (b.x - pc) * (move || player.face) > 0 && Math.abs(b.x - pc) < 75);
  if (ember && player.ground) {
    if (move) jump();
  }
  if (shots.some((s) => !s.good && !s.lob && Math.abs(s.x - pc) < 105 && (pc - s.x) * s.vx > 0)) jump();
  if (enemies.some((e) => e.type === 9 && !e.dead && e.mode === "rustle" && Math.abs(e.x - player.x) < 190))
    move = enemies.find((e) => e.type === 9 && e.mode === "rustle" && !e.dead).x > player.x ? -1 : 1;
  if (world.time < botJumpEnd - 0.04) out.add("Space");
  if (move > 0) out.add("KeyD");
  if (move < 0) out.add("KeyA");
  return [...out];
}
