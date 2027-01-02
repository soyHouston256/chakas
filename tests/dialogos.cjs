// Conversaciones al empezar la etapa y ante el jefe: esperan al jugador con todo lo demás detenido.
const test = require("node:test"),
  assert = require("node:assert/strict");
const { makeGame } = require("./entorno.cjs");

function open(stage, globals) {
  const g = makeGame(globals);
  g(`difficultyId='inka'; curStage=${stage}; reset()`);
  const json = (code) => JSON.parse(g(`JSON.stringify(${code})`));
  const steps = (n) => g(`for (let i=0;i<${n};i++) update(1/60)`);
  const press = (code, more) => { g.fire("keydown", { code, ...more }); g.fire("keyup", { code }); };
  const next = () => { steps(15); press("Enter"); };
  const toBoss = () => g("skipStory(); enemies.forEach(e=>{ if(!isBoss(e)) e.dead=true; }); world.signals.forEach(s=>{ s.lit=true; s.open=1; }); world.houses.forEach(h=>{ if(!h.late) h.state='safe'; }); player.x=piles[ARENA_PILE]; player.y=GROUND-player.h; update(1/60)");
  return { g, json, steps, press, next, toBoss };
}
// Todo lo que no debe moverse mientras se lee.
const FROZEN = "[world.time, player.x, player.y, player.hp, player.inv, player.ammo, enemies.map(e=>[e.x,e.y,e.hp,e.cool,e.mode,e.wind]), shots.map(s=>[s.x,s.y,s.life]), world.houses, world.embers, world.barrels, world.fires, world.signals, world.ships, world.llama, world.tip]";

for (let i = 0; i < 5; i++)
  test(`etapa ${i + 1}: la apertura y el jefe esperan con la acción detenida`, () => {
    const { g, json, steps, next, toBoss } = open(i);
    const wait = () => {
      const lines = json("world.story.lines.map(l=>l.text)");
      g("enemies[0].x=player.x+40; enemies[0].cool=0; player.inv=0; shots.push({x:player.x+60,y:player.y+20,vx:-400,vy:0,life:2,good:false}); world.embers.push({x:player.x,t:3}); world.tip={text:'x',t:1}; world.houses.forEach(h=>{ if (h.i===1) { h.state='raid'; h.fire=.5; } })");
      const before = json(FROZEN);
      steps(60 * 60);
      assert.deepEqual(json(FROZEN), before);
      assert.equal(g("world.story.i"), 0);
      for (let n = 1; n <= lines.length; n++) {
        next();
        assert.equal(g("world.story ? world.story.i : 'fin'"), n < lines.length ? n : "fin");
      }
      steps(5);
      assert.ok(g("world.time") > before[0], "después, la acción sigue");
    };
    assert.equal(g("talking()"), true);
    wait();
    g("reset()");
    toBoss();
    assert.equal(g("talking() && world.bossTold"), true);
    wait();
  });

test("una pulsación, una frase: ni la repetición ni las teclas mantenidas adelantan ni actúan al cerrar", () => {
  const { g, json, steps, press } = open(0);
  steps(20);
  g.fire("keydown", { code: "Enter" });
  for (let i = 0; i < 40; i++) { g.fire("keydown", { code: "Enter", repeat: true }); steps(2); }
  assert.equal(g("world.story.i"), 1);
  g.fire("keyup", { code: "Enter" });
  // Un doble toque inmediato tampoco se come la frase.
  press("Enter");
  steps(20);
  press("Enter"); press("Enter");
  assert.equal(g("world.story"), null);
  // Ante el jefe, con todo pulsado desde antes.
  const { g: h, steps: hs, next, toBoss, json: hj } = open(0);
  h("skipStory()");
  for (const code of ["KeyD", "Space", "KeyJ", "Enter"]) h.fire("keydown", { code });
  toBoss();
  const ammo = h("player.ammo");
  for (let i = 0; i < 30; i++) { for (const code of ["KeyD", "Space", "KeyJ", "Enter"]) h.fire("keydown", { code, repeat: true }); hs(2); }
  assert.deepEqual(hj("[world.story.i, shots.filter(s=>s.good).length]"), [0, 0]);
  h.fire("keydown", { code: "KeyK" }); // pulsada durante la conversación
  h.fire("keyup", { code: "Enter" });
  while (h("!!world.story")) next();
  const x = h("player.x");
  hs(10);
  assert.deepEqual(hj("[player.ammo, player.fire, player.ground]"), [ammo, 5, true], "ni lanza ni salta");
  assert.ok(h("player.x") > x, "andar sí sigue");
  h.fire("keyup", { code: "KeyJ" }); h.fire("keydown", { code: "KeyJ" }); hs(1);
  assert.equal(h("player.ammo"), ammo - 1, "soltar y volver a pulsar lanza");
  assert.equal(json("[...keys].length"), 0);
});

test("X y el botón omiten la conversación; el jefe ya presentado no la repite al reintentar", () => {
  const { g, steps, press, toBoss } = open(3);
  press("KeyX", { metaKey: true });
  assert.equal(g("uiView().skip"), true);
  press("KeyX");
  assert.deepEqual([g("world.story"), g("uiView().skip")], [null, false]);
  toBoss();
  // Salir sin terminarla no cuenta como leída.
  g("pause(); uiAction('restart')");
  toBoss();
  assert.equal(g("talking()"), true);
  assert.equal(g("uiAction('story-skip')"), true);
  steps(2);
  g("player.hp=1; player.inv=0; hit(); update(.001)");
  for (let i = 0; i < 200 && g("state") === "playing"; i++) steps(1);
  assert.equal(g("state"), "lost");
  g("respawn()"); steps(5);
  assert.equal(g("world.story"), null, "tras la derrota");
  g("pause(); uiAction('restart')");
  toBoss(); steps(5);
  assert.deepEqual([g("world.bossTold"), g("world.story")], [true, null], "al reiniciar la etapa");
});

test("tocar el escenario avanza; los mandos táctiles no avanzan ni dejan teclas", () => {
  const { g, steps } = open(1, { matchMedia: (q) => ({ matches: /coarse/.test(q), addEventListener() {} }) });
  const tap = () => g("canvas.onpointerdown({ preventDefault() {} })");
  g("var B={ dataset:{}, classList:{ add(){}, remove(){} } }; holdControl(B, () => 'KeyJ'); var P={ dataset:{}, getBoundingClientRect:()=>({left:0,top:0,width:100,height:100}) }; bindPad(P)");
  steps(20);
  g("B.onpointerdown({ preventDefault() {}, pointerId: 1 }); P.onpointerdown({ preventDefault() {}, pointerId: 2, clientX: 50, clientY: 2 })");
  assert.equal(g("world.story.i"), 0);
  for (let n = g("world.story.lines.length"); n; n--) { steps(20); tap(); }
  assert.equal(g("world.story"), null);
  g("P.onpointermove({ pointerId: 2, clientX: 51, clientY: 2 })");
  steps(5);
  assert.deepEqual([g("player.ground"), g("shots.length"), g("[...keys].join()")], [true, 0, ""]);
  g("P.onpointerup({ pointerId: 2 }); P.onpointerdown({ preventDefault() {}, pointerId: 2, clientX: 50, clientY: 2 })");
  steps(2);
  assert.equal(g("player.ground"), false, "una pulsación nueva sí salta");
});

test("la pausa conserva la frase y el lector de pantalla no la repite", () => {
  const { g, steps, next } = open(4);
  next();
  const talk = g("uiView().talk");
  assert.match(talk, /^ILLARI, GUARDIANA DEL AGUA: Cada almenara/);
  g.fire("keydown", { code: "Escape" });
  assert.deepEqual([g("state"), g("uiView().skip"), g("uiView().talk") === talk], ["paused", false, true]);
  g.fire("keydown", { code: "Escape", repeat: true });
  g("pause()");
  assert.deepEqual([g("talking()"), g("world.story.i"), g("uiView().talk") === talk], [true, 1, true]);
  g.fire("blur");
  assert.equal(g("state"), "paused");
  g("pause()"); steps(20);
  assert.equal(g("world.story.i"), 1);
});

test("en pleno combate las frases no detienen nada y dan tiempo a leerse", () => {
  const { g, json, steps, press } = open(1);
  g("skipStory(); tell('flood')");
  const t0 = g("world.time");
  let first = 0;
  while (g("world.story && world.story.i") === 0) { steps(1); first++; }
  assert.ok(first / 60 >= g("STORY.flood[0].text.length") / 15 && g("world.time") > t0);
  steps(20); press("Enter");
  assert.equal(g("world.story"), null);
  // Finales: cada frase dura al menos lo que se tarda en leerla; el quipu y los créditos, también.
  for (const [lines, end] of [["YIELD", "STAGES.laconvencion.outroEnd"], ["STAY", "STAGES.vilcabamba.outroEnd"], ["FAREWELL", "STAGES.callao.chapters[0]"]]) {
    const L = json(lines);
    L.forEach(([t, , text], i) => assert.ok((i + 1 < L.length ? L[i + 1][0] : g(end)) - t >= g("readTime")(text) - 0.15, text));
  }
  assert.ok(g("STAGES.callao.outroEnd - STAGES.callao.chapters[1]") >= g("CREDITS.map(c=>c[0]).join(' ').length") / 15);
});

test("leer no cuenta en la duración que se envía al servidor", () => {
  let sent = null;
  const api = { getDifficulty: () => "inka", begin() {}, finish: (r) => (sent = r), reset() {}, sync() {} };
  const { g, steps, next } = open(0, { ChankasCompetition: api });
  steps(60 * 90);
  while (g("!!world.story")) next();
  steps(60 * 12);
  g("win()");
  assert.ok(Math.abs(sent.durationMs - 12000) < 50, String(sent.durationMs));
});
