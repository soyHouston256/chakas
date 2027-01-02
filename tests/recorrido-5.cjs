// Etapa V entera, solo con teclas, en las tres modalidades.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { playWithKeys, newRun, DIFFICULTIES } = require("./entorno.cjs");
for (const d of DIFFICULTIES)
  test("etapa V en " + d, (t) => {
    const g = newRun(4, d, "bot-callao.js"), deaths = playWithKeys(g, "V " + d);
    assert.deepEqual(JSON.parse(g("JSON.stringify([world.signals.every(s=>s.lit), shipsBurnt()])")), [true, 2]);
    t.diagnostic(`${Math.round(g("world.time"))} s, ${deaths} derrotas`);
  });
