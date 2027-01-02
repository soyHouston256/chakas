// Etapas I y II enteras, solo con teclas, en las tres modalidades.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { playWithKeys, newRun, DIFFICULTIES } = require("./entorno.cjs");
for (const stage of [0, 1])
  for (const d of DIFFICULTIES)
    test(`etapa ${stage ? "II" : "I"} en ${d}`, (t) => {
      // El bot de la V sirve aquí: sin fogatas ni almenaras solo camina, salta, lanza y recarga.
      const g = newRun(stage, d, "bot-callao.js"), piles = new Set();
      let flooded = false;
      const deaths = playWithKeys(g, `${stage + 1} ${d}`, { each: () => { piles.add(g("world.cpPile")); flooded ||= !!g("world.flood"); return false; } });
      assert.ok(piles.has(g("ARENA_PILE")), "pasa por la apacheta de la arena");
      if (stage) assert.ok(flooded, "los canales anegan el llano");
      t.diagnostic(`${Math.round(g("world.time"))} s, ${deaths} derrotas`);
    });
