// Campaña entera desde una partida nueva: I a V en orden, con teclas, recargando la página entre
// etapas. Solo se conserva lo guardado en localStorage.
const fs = require("node:fs");
const test = require("node:test"),
  assert = require("node:assert/strict");
const { makeGame, realMap, memStorage, playWithKeys } = require("./entorno.cjs");
const MAP = { ...realMap(), prepare: () => true, draw: () => true };
test("campaña I-V desde cero, con recargas", (t) => {
  const store = memStorage(), bots = ["callao", "callao", "convencion", "vilcabamba", "callao"], log = [];
  const open = () => { const g = makeGame({ ChankasMap: MAP, localStorage: store }); g("openMap()"); return g; };
  for (let i = 0; i < 5; i++) {
    const g = open();
    assert.deepEqual(JSON.parse(g("JSON.stringify([loadProgress(), mapS.selected, [0,1,2,3,4].filter(stagePlayable).length])")), [i, i, i + 1]);
    if (i < 4) assert.equal(g(`playStage(${i + 1})`), false, "la siguiente sigue cerrada");
    g(fs.readFileSync(`${__dirname}/bot-${bots[i]}.js`, "utf8"));
    g(`playStage(${i})`);
    log.push(playWithKeys(g, "campaña, etapa " + (i + 1)));
    g("openMap(true)");
  }
  const g = open();
  assert.deepEqual(JSON.parse(g("JSON.stringify([loadProgress(), mapPanelView().rows.every(r=>r.status==='completed')])")), [5, true]);
  t.diagnostic(`derrotas por etapa: ${log.join(", ")}`);
});
