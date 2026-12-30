// Etapa III entera, solo con teclas, en las tres modalidades.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { playWithKeys, newRun, DIFFICULTIES } = require("./entorno.cjs");
for (const d of DIFFICULTIES)
  test("etapa III en " + d, (t) => {
    const g = newRun(2, d, "bot-convencion.js"), piles = new Set(), spans = new Set();
    const deaths = playWithKeys(g, "III " + d, {
      each: () => {
        const [cp, span, swept] = JSON.parse(g("JSON.stringify([world.cpPile, player.on && player.on.rope ? player.on.x : 0, player.inv > 1.45 && player.vx === 0 && player.kb === 0])"));
        piles.add(cp);
        if (span) spans.add(span);
        return swept; // el río devuelve a la orilla
      },
    });
    assert.ok([1, 2, 3, 4, 5, 6].every((i) => piles.has(i)), "pasa por todas las apachetas (la 0 queda detrás de la salida)");
    assert.ok(spans.size >= 5, "pisa los tramos de soga (" + spans.size + ")");
    t.diagnostic(`${Math.round(g("world.time"))} s, ${deaths} derrotas`);
  });
