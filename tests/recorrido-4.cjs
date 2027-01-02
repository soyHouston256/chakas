// Etapa IV entera, solo con teclas, en las tres modalidades.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { makeGame, playWithKeys, newRun, DIFFICULTIES } = require("./entorno.cjs");
// Quien pasa corriendo sin defender las casas pierde el refugio: la mecánica no se puede ignorar.
test("sin defender las casas se pierde", () => {
  const g = makeGame();
  g("difficultyId='inka'; curStage=3; reset(); skipStory(); keys.add('KeyD')");
  for (let i = 0; i < 60 * 120 && g("state") === "playing"; i++) g("player.inv=9; if (player.x>4100) player.x=4100; update(1/60)");
  assert.deepEqual(JSON.parse(g("JSON.stringify([state, world.fell>=0, player.hp])")), ["lost", true, 6]);
});
for (const d of DIFFICULTIES)
  test("etapa IV en " + d, (t) => {
    const g = newRun(3, d, "bot-vilcabamba.js"), piles = new Set();
    let roof = 0;
    const deaths = playWithKeys(g, "IV " + d, { each: () => { piles.add(g("world.cpPile")); roof += g("!!player.on && player.on.house!=null") ? 1 / 60 : 0; return false; } });
    assert.ok([1, 2, 3, 4].every((i) => piles.has(i)), "pasa por todas las apachetas (la 0 queda detrás de la salida)");
    assert.ok(roof > 0.5, "apaga fuego desde un techo");
    t.diagnostic(`${Math.round(g("world.time"))} s, ${deaths} derrotas, ${g("world.houses.filter(h=>h.state==='safe').length")} de 4 casas a salvo`);
  });
