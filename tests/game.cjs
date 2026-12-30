const fs = require("node:fs"),
  vm = require("node:vm"),
  assert = require("node:assert/strict");

// Contexto 2D falso: cualquier método es un no-op; createLinearGradient devuelve un objeto válido.
function fakeCtx(log) {
  return new Proxy(
    {},
    {
      get(target, k) {
        if (k in target) return target[k];
        if (k === "createLinearGradient") return () => ({ addColorStop() {} });
        if (k === "measureText") return (s) => ({ width: String(s).length * 7 });
        return (...a) => log && log.push([k, ...a]);
      },
      set(target, k, v) {
        target[k] = v;
        return true;
      },
    },
  );
}
function makeGame(windowGlobals = {}) {
  const elements = {};
  const ctx2d = fakeCtx();
  const context = {
    console,
    Math,
    Set,
    window: { ...windowGlobals },
    document: {
      querySelector(s) {
        return (elements[s] ??= {
          style: {},
          getContext() {
            return ctx2d;
          },
          textContent: "",
        });
      },
      querySelectorAll() {
        return [];
      },
    },
    addEventListener(type, fn) {
      (listeners[type] ??= []).push(fn);
    },
    requestAnimationFrame() {},
  };
  const listeners = {};
  vm.createContext(context);
  vm.runInContext(fs.readFileSync("game.js", "utf8"), context);
  const r = (code) => vm.runInContext(code, context);
  // Dispara los handlers reales registrados con addEventListener (teclado, blur).
  r.fire = (type, ev = {}) => {
    const e = { repeat: false, target: null, preventDefault() {}, ...ev };
    for (const fn of listeners[type] || []) fn(e);
    return e;
  };
  return r;
}

// Deja correr la escena de la caída del capitán (≈3,2 s) hasta la tarjeta de victoria.
const OUTRO_RUN = "for (let i=0;i<2400 && state==='playing' && world.outro;i++) update(1/60)";

// 1) Lógica de juego (sin arte: fallback a rectángulos)
let run = makeGame();
run("reset()");
assert.equal(run("state"), "playing");
assert.equal(run("enemies.length"), 13);
run("shoot(false)");
assert.equal(run("player.ammo"), 23);
assert.equal(run("shots.length"), 1);
run("player.cool=0; shoot(true)");
assert.equal(run("player.fire"), 4);
assert.equal(run("shots[1].damage"), 5);
run("player.ammo=0; player.cool=0; shoot(false)");
assert.equal(run("shots.length"), 2);
run("player.x=180; keys.add('KeyE'); update(.016); keys.clear()");
assert.equal(run("player.ammo"), 24);
run("keys.add('Space'); update(.016); keys.clear()");
assert.ok(run("player.vy") < 0);
run("pause()");
assert.equal(run("state"), "paused");
run("pause()");
assert.equal(run("state"), "playing");
run("reset(); player.hp=1; player.inv=0; hit(); update(.001)");
assert.equal(run("state"), "lost");
run(
  "reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); const boss=enemies.find(e=>e.type===3); boss.hp=1; shots.push({x:boss.x,y:boss.y+20,vx:0,vy:0,life:1,good:true,damage:1}); update(.016)",
);
// El jefe cae en una escena corta: la victoria no es inmediata.
assert.equal(run("state"), "playing");
assert.equal(run("!!world.outro"), true);
run(OUTRO_RUN);
assert.equal(run("state"), "won");
assert.equal(run("score"), 1800);
// El perro (type 0) tiene hitbox bajo y apoya en el suelo.
run("reset()");
assert.equal(run("enemies[0].type"), 0);
assert.equal(run("enemies[0].w + 'x' + enemies[0].h"), "44x26");
assert.equal(run("enemies[0].y + enemies[0].h"), 440);
// Piedras (a la altura de la mano) y escupitajos de la llama siguen acertando al perro.
run(
  "const d=enemies[0]; d.hp=3; shots.length=0; shots.push({x:d.x+10,y:player.y+23,vx:0,vy:0,life:1,good:true,damage:1}); update(.001)",
);
assert.equal(run("enemies[0].hp"), 2);
run(
  "shots.length=0; shots.push({x:enemies[0].x+10,y:GROUND-48,vx:0,vy:0,life:1,good:true,damage:1,spit:true}); update(.001)",
);
assert.equal(run("enemies[0].hp"), 1);
// Recibir daño cancela la animación de lanzamiento.
run("reset(); shoot(false); player.inv=0; hit(); update(.016)");
assert.equal(run("player.throwT <= 0"), true);
assert.equal(run("player.anim"), "hurt");
// P0-1 · Empate: el jefe cae y el héroe recibe su último golpe en el mismo frame → victoria.
// (a) bala enemiga procesada ANTES que la piedra que mata al jefe
run(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var B=enemies.find(e=>e.type===3); B.hp=1; player.hp=1; player.inv=0;
  shots.length=0;
  shots.push({x:player.x+5,y:player.y+20,vx:0,vy:0,life:1,good:false});
  shots.push({x:B.x+10,y:B.y+20,vx:0,vy:0,life:1,good:true,damage:1}); update(.016)`);
run(OUTRO_RUN);
assert.equal(run("state"), "won");
// (b) piedra primero, bala después
run(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); B=enemies.find(e=>e.type===3); B.hp=1; player.hp=1; player.inv=0;
  shots.length=0;
  shots.push({x:B.x+10,y:B.y+20,vx:0,vy:0,life:1,good:true,damage:1});
  shots.push({x:player.x+5,y:player.y+20,vx:0,vy:0,life:1,good:false}); update(.016)`);
run(OUTRO_RUN);
assert.equal(run("state"), "won");
// hit() fuera de "playing" no hace nada.
run("state='won'; player.hp=3; player.inv=0; hit()");
assert.equal(run("player.hp"), 3);

// P0-2 · Ningún enemigo dispara fuera de la ventana de cámara.
run(`reset(); player.x=1500; cam=1220; enemies.forEach(e=>{e.dead=true});
  var A=enemies[1]; A.dead=false; A.x=900; A.home=900; A.cool=0; shots.length=0;
  for (let i=0;i<120;i++){ update(.016); A.x=900; }`);
assert.equal(run("shots.filter(s=>!s.good).length"), 0);
assert.equal(run("canFire(enemies[1])"), false);
// …pero sí dispara cuando está a la vista.
run("A.x=player.x+300; A.home=A.x; A.cool=0; update(.016)");
assert.ok(run("shots.filter(s=>!s.good).length") >= 1);
// Visibilidad pura (cámara forzada): a 500 px (dentro de alcance) pero fuera por la derecha.
run(
  "reset(); enemies.forEach(e=>e.dead=true); A=enemies[1]; A.dead=false; player.x=2000; A.x=2500; cam=1500",
);
assert.equal(run("Math.abs(A.x + A.w/2 - player.x - player.w/2) < FIRE_RANGE"), true);
assert.equal(run("canFire(A)"), false);
run("cam=1600");
assert.equal(run("canFire(A)"), true);
// El jefe que sale de cámara durante la preparación cancela el disparo.
run(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var Z=enemies.find(e=>e.type===3); player.x=2000; player.inv=999;
  Z.x=1700; Z.home=1700; cam=1680; Z.cool=0; shots.length=0; update(.016)`);
assert.ok(run("Z.wind") > 0);
run("for (let i=0;i<60;i++){ player.x += 4; update(.016); }");
assert.equal(run("shots.filter(s=>!s.good).length"), 0);
assert.equal(run("Z.wind <= 0"), true);

// P0-3 · Checkpoint: la apacheta se activa al pasar, se revive allí con la manta
// mínima, invulnerabilidad breve y los enemigos derrotados siguen derrotados.
run("reset(); player.x=1600; update(.016)");
assert.equal(run("world.cpPile"), 2);
assert.equal(run("world.checkpoint"), 1600);
run("player.x=200; update(.016)"); // volver atrás no retrocede el checkpoint
assert.equal(run("world.checkpoint"), 1600);
run(
  "enemies[0].dead=true; enemies[1].dead=true; enemies[3].x=1700; player.x=2000; player.ammo=0; player.fire=0; player.bola=0; player.hp=1; player.inv=0; score=200; hit(); update(.016)",
);
assert.equal(run("state"), "lost");
run("respawn()");
assert.equal(run("state"), "playing");
assert.equal(run("player.x"), 1600);
assert.equal(run("player.hp"), 6);
assert.equal(run("player.ammo"), 12);
assert.ok(run("player.fire") >= 2 && run("player.bola") >= 1);
assert.ok(run("player.inv") > 1.5);
assert.equal(run("enemies[0].dead && enemies[1].dead"), true);
assert.equal(run("enemies[3].x"), run("enemies[3].home"));
assert.equal(run("score"), 200);
assert.equal(run("enemies.length"), 13);
// El botón principal de la pantalla de derrota revive (no reinicia); «Empezar de nuevo» sí.
run("player.hp=1; player.inv=0; hit(); update(.016)");
run("document.querySelector('#start').onclick({})");
assert.equal(run("player.x"), 1600);
assert.equal(run("enemies[0].dead"), true);
run("document.querySelector('#restart').onclick({})");
assert.equal(run("enemies.every(e=>!e.dead) && world.cpPile===-1 && player.x===START_X"), true);
// Respawn con el jefe activo: conserva el daño del jefe y lo devuelve a su puesto.
run(
  "player.x=3200; update(.016); var Bo=enemies.find(e=>e.type===3); Bo.hp=10; Bo.x=3300; Bo.wind=.3; player.hp=1; player.inv=0; hit(); update(.016); respawn()",
);
assert.equal(run("Bo.hp"), 10);
assert.equal(run("Bo.x"), 5350);
assert.equal(run("Bo.wind"), 0);
assert.equal(run("shots.length"), 0);

// P1-1 · La llama escupe (H) hacia el enemigo aunque esté entre ella y el héroe.
run(
  "reset(); enemies.forEach(e=>e.dead=true); var Q=enemies[1]; Q.dead=false; Q.cool=99; player.x=1000; player.face=-1; cam=720; world.llama=920; Q.x=960; Q.home=960; shots.length=0; keys.add('KeyH'); update(.001); keys.clear(); for (let i=0;i<40 && !shots.some(s=>s.spit);i++) { world.llama=920; update(.016); }",
);
assert.ok(run("shots.find(s=>s.spit).vx") > 0);

// P1-2 · El jefe anuncia el disparo (preparación ≥0,4 s) y nunca dispara alto+bajo a la vez.
run(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var C=enemies.find(e=>e.type===3); player.x=3600; player.inv=999;
  cam=player.x-280; C.x=3900; C.cool=0; shots.length=0; update(.016)`);
assert.ok(run("C.wind") >= 0.4);
assert.equal(run("C.anim"), "shoot");
assert.equal(run("shots.filter(s=>!s.good).length"), 0);
run("for (let i=0;i<40;i++) update(.016)");
assert.equal(run("shots.filter(s=>!s.good).length"), 1);
run(
  "var ys=[]; shots.length=0; for (let i=0;i<400;i++){ const n=shots.length; update(.016); shots.slice(n).filter(s=>!s.good).forEach(s=>ys.push(Math.round(s.y))); C.x=3900; }",
);
assert.ok(run("ys.length") >= 3);
assert.ok(run("new Set(ys).size") === 2); // alterna alto y bajo
assert.deepEqual(
  JSON.parse(run("JSON.stringify(ys.map(y => y < C.y + 40 ? 'high' : 'low'))")),
  JSON.parse(run("JSON.stringify(ys.map((_, i) => BOSS_PATTERN[(i + 1) % BOSS_PATTERN.length]))")),
);
// Disparo alto: no da al héroe de pie. Disparo bajo: sí (hay que saltarlo).
assert.ok(run("Math.min(...ys) + 8 <= GROUND - 58"));
assert.ok(run("Math.max(...ys) >= GROUND - 58"));

// P1-3 · Contacto: empuje lejos del enemigo e invulnerabilidad.
run("reset(); var D=enemies[1]; player.x=D.x-10; player.inv=0; update(.016)");
assert.equal(run("player.hp"), 5);
assert.ok(run("player.kb") < 0);
run("for (let i=0;i<20;i++) update(.016)");
assert.ok(run("player.x + player.w < D.x")); // separado de verdad del atacante
assert.equal(run("player.hp"), 5);

// P1-4 · Sin munición, J golpea con la macana y el jefe es vencible.
run(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var M=enemies.find(e=>e.type===3); M.hp=2; player.ammo=0; player.fire=0;
  player.x=M.x-30; player.face=1; player.cool=0; shoot(false)`);
assert.equal(run("M.hp"), 1);
assert.equal(run("shots.length"), 0);
run("player.cool=0; shoot(false)");
run(OUTRO_RUN);
assert.equal(run("state"), "won");
// La macana no alcanza a distancia.
run(
  "reset(); var N=enemies[1]; player.ammo=0; player.x=N.x-200; player.face=1; player.cool=0; shoot(false)",
);
assert.equal(run("N.hp"), 3);

// Perro: no dispara balas, embiste con 'lunge' y muerde por contacto.
run(`reset(); enemies.forEach(e=>e.dead=true); var P=enemies[0]; P.dead=false; P.cool=0; player.x=P.x-120; player.inv=999;
  cam=Math.max(0,player.x-280); shots.length=0; var lunged=false;
  for (let i=0;i<300;i++){ update(.016); if (P.anim==='lunge') lunged=true; }`);
assert.equal(run("shots.filter(s=>!s.good).length"), 0);
assert.equal(run("lunged"), true);
// La embestida muerde de verdad: el perro sale a distancia y daña durante el 'lunge'.
run(`reset(); enemies.forEach(e=>e.dead=true); P=enemies[0]; P.dead=false; P.cool=0; player.x=P.x-110; player.inv=0;
  cam=Math.max(0,player.x-280); var bitLunging=false;
  for (let i=0;i<120 && player.hp===6;i++){ update(.016); if (player.hp<6) bitLunging = P.anim==='lunge'; }`);
assert.equal(run("player.hp"), 5);
assert.equal(run("bitLunging"), true);

// Boleadora: tiro en arco limitado que aturde ('stunned') y frena al enemigo.
run("reset(); var G=enemies[0]; player.x=G.x-150; player.face=1; player.cool=0; throwBola()");
assert.equal(run("player.bola"), 2);
assert.ok(run("shots[0].bola && shots[0].vy < 0"));
run("player.inv=999; for (let i=0;i<60 && !(G.stun>0);i++) update(.016)"); // tiro real, en arco
assert.ok(run("G.stun") > 1);
assert.equal(run("G.anim"), "stunned");
run("var gx=G.x; for (let i=0;i<30;i++) update(.016)");
assert.equal(run("G.x"), run("gx"));
run("for (let i=0;i<120;i++) update(.016)"); // se recupera
assert.ok(run("G.stun <= 0 && G.anim !== 'stunned'"));
// El aturdimiento corre aunque el enemigo quede fuera de la ventana de activación.
run("G.stun=2; player.x=G.x+1000; for (let i=0;i<150;i++){ update(.016); player.x=G.x+1000; }");
assert.ok(run("G.stun") <= 0);
// Contra el jefe: aturdimiento corto que cancela la preparación.
run(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var J2=enemies.find(e=>e.type===3); player.x=3600; player.inv=999; player.face=1;
  cam=player.x-280; J2.x=3800; J2.wind=.3; J2.pat='low'; J2.cool=5; shots.length=0;
  shots.push({x:J2.x+10,y:J2.y+30,vx:400,vy:0,life:1,good:true,damage:1,bola:true,w:16,h:16}); update(.016)`);
assert.ok(run("J2.stun > 0 && J2.stun <= 0.7 && J2.wind === 0"));
run("player.bola=0; player.cool=0; shots.length=0; throwBola()");
assert.equal(run("shots.length"), 0);

// HUD: los corazones tienen tope y nunca desbordan el panel.
assert.equal(run("hudHearts(6)"), "♥♥♥♥♥♥");
assert.equal(run("hudHearts(99)"), "♥×99");
assert.equal(run("hudHearts(-2)"), "");
assert.ok(run("reset(); player.hp=99; hudLine().length") <= run("reset(); hudLine().length"));
assert.ok(run("hudLine().length * 7.5 + 16 <= HUD_W")); // ~7,5 px por carácter a 14 px

// El dibujo con fallback no lanza.
run("for (let i = 0; i < 30; i++) { update(.016); draw(); }");

// 2) Con arte: stubs de window.ChankasSprites / ChankasBackground
const calls = [];
const SP = {
  draw(ctx, kind, anim, t, x, y, o) {
    calls.push({
      kind,
      anim,
      t,
      x,
      y,
      w: o.w,
      h: o.h,
      facing: o.facing,
      rot: o.rotation,
      flash: o.flash,
      fill: o.fill,
    });
    return true;
  },
  size: (k) => ({ w: 16, h: 16, anchor: "center" }),
  duration: (k, a) => 0.4,
};
const bgCalls = [];
const BG = {
  drawBackground: () => bgCalls.push("bg"),
  drawForeground: () => bgCalls.push("fg"),
  drawGround: () => bgCalls.push("ground"),
  drawPlatform: () => bgCalls.push("plat"),
};
run = makeGame({ ChankasSprites: SP, ChankasBackground: BG });
run("reset(); draw()");
assert.ok(bgCalls.includes("bg") && bgCalls.includes("ground") && bgCalls.includes("fg"));
assert.ok(calls.some((c) => c.kind === "hero" && c.anim === "idle" && c.fill === 1));
assert.ok(calls.some((c) => c.kind === "llama"));
assert.ok(calls.some((c) => c.kind === "stone_pile"));
// El arte recibe el hitbox real (perro 44x26 en el suelo, capitán 72x96) y una orientación válida.
assert.ok(calls.some((c) => c.kind === "perro" && c.w === 44 && c.h === 26 && c.y + c.h === 440));
assert.ok(calls.some((c) => c.kind === "capitan" && c.w === 72 && c.h === 96));
assert.ok(calls.every((c) => c.facing === 1 || c.facing === -1));
// Lanzar: animación 'throw' con temporizador desde el inicio de la acción.
run("player.cool=0; shoot(false); update(.016)");
assert.equal(run("player.anim"), "throw");
assert.ok(run("player.animT") < 0.05);
calls.length = 0;
run("draw()");
assert.ok(calls.some((c) => c.kind === "hero" && c.fill === 23 / 24));
assert.ok(calls.some((c) => c.kind === "stone"));
// Enemigo derrotado: sale volando girando y desaparece al salir de pantalla.
run(
  "player.x=560; const e0=enemies[1]; e0.hp=1; shots.length=0; shots.push({x:e0.x+5,y:e0.y+10,vx:620,vy:0,life:1,good:true,damage:1}); update(.016)",
);
assert.equal(run("enemies[1].dead"), true);
assert.ok(run("fx.some(f => f.kind === 'hit_spark')"));
run("for (let i = 0; i < 20; i++) update(.016)");
assert.ok(run("enemies[1].rot") !== 0);
assert.ok(run("enemies[1].y") < 440 - 48);
run("for (let i = 0; i < 200; i++) updateFx(.016)");
assert.equal(run("enemies[1].gone"), true);
// Los efectos caducan.
run("for (let i = 0; i < 60; i++) updateFx(.016)");
assert.equal(run("fx.length"), 0);
// Con arte: la apacheta activada iza la bandera (opts.active) y solo esa.
run("reset(); player.x=850; update(.016); player.x=1200");
calls.length = 0;
run("draw()");
const pilesDrawn = calls.filter((c) => c.kind === "stone_pile");
assert.equal(pilesDrawn.length, 8);
assert.equal(pilesDrawn.filter((c) => c.anim === "active").length, 1);
// Telegrafía del jefe y boleadora se dibujan con el arte.
run(
  "enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var C2=enemies.find(e=>e.type===3); C2.wind=.3; C2.pat='low'; shots.push({x:player.x,y:player.y,vx:1,vy:0,life:1,good:true,bola:true})",
);
calls.length = 0;
run("draw()");
assert.ok(calls.some((c) => c.kind === "capitan" && c.flash));
assert.ok(calls.some((c) => c.kind === "boleadora" && c.anim === "spin"));
// ---------------------------------------------------------------------------
// Mapa de misiones: título → mapa → nivel, victoria → mapa con progreso, etapas
// bloqueadas no jugables, localStorage robusto y fallback sin módulo de mapa.
// Lienzos falsos pero funcionales (para que map.js pueda preparar y dibujar de verdad).
function fakeCanvasDoc() {
  const mk = () => {
    const c = { width: 0, height: 0 };
    const g = new Proxy(
      {},
      {
        get(t, k) {
          if (k in t) return t[k];
          if (k === "measureText") return (s) => ({ width: String(s).length * 7 });
          if (k === "createImageData") return (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
          if (k === "getImageData") return (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) });
          if (k === "canvas") return c;
          return () => {};
        },
        set(t, k, v) {
          t[k] = v;
          return true;
        },
      },
    );
    c.getContext = () => g;
    return c;
  };
  return { createElement: mk };
}
function realMap(withCanvas) {
  const ctx = { console, Math, Number, JSON, Uint8ClampedArray, Float32Array, Uint8Array };
  if (withCanvas) ctx.document = fakeCanvasDoc();
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/peru-data.js", "utf8"), ctx);
  vm.runInContext(fs.readFileSync("art/map.js", "utf8"), ctx);
  return ctx.ChankasMap;
}
const RM = realMap();
assert.equal(RM.stages.length, 5);
assert.equal(JSON.stringify(RM.stages.map((s) => s.playable)), "[true,true,true,true,true]");
assert.equal(RM.statusOf(0, 1) + RM.statusOf(1, 1) + RM.statusOf(2, 1), "completedcurrentlocked");
assert.equal(RM.stageAt(RM.stages[3].node[0], RM.stages[3].node[1] - 8), 3);
assert.equal(RM.stageAt(5, 5), -1);
for (const s of RM.stages) {
  assert.ok(s.history.length > 20 && s.fiction.startsWith("Ficción") && (s.fictional ? s.year === "Ficción" : /^15\d\d$/.test(s.year)));
  const p = RM.project(s.lat, s.lon);
  assert.ok(p.x > 0 && p.x < 640 && p.y > 0 && p.y < 540, "etapa dentro del mapa: " + s.id);
}
function memStorage(init = {}) {
  const m = { ...init };
  return {
    data: m,
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => (m[k] = String(v)),
  };
}
let mapDraws = 0;
const MAPSTUB = {
  stages: RM.stages,
  statusOf: RM.statusOf,
  stageAt: RM.stageAt,
  buttonAt: RM.buttonAt,
  prepare: () => true,
  draw: () => (mapDraws++, true),
};
let store = memStorage();
run = makeGame({ ChankasMap: MAPSTUB, localStorage: store });
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "map");
assert.equal(run("mapS.progress"), 0);
assert.equal(run("mapS.selected"), 0);
run("updateMap(.016); drawMap()");
assert.ok(mapDraws > 0);
// El mapa ignora P (pausa) y las teclas no se filtran al nivel.
run("mapKey('KeyP')");
assert.equal(run("state"), "map");
// Etapa bloqueada: se puede seleccionar para leer, pero no jugar.
run("mapKey('ArrowRight'); mapKey('ArrowRight'); mapKey('ArrowRight')");
assert.equal(run("mapS.selected"), 3);
run("mapKey('Enter')");
assert.equal(run("state"), "map");
assert.ok(run("mapS.msg") > 0);
run("for (let i = 0; i < 9; i++) mapKey('ArrowRight')");
assert.equal(run("mapS.selected"), 4);
run("for (let i = 0; i < 9; i++) mapKey('KeyA')");
assert.equal(run("mapS.selected"), 0);
run("mapKey('Enter')");
assert.equal(run("state"), "playing");
// Victoria → progreso guardado y el héroe camina hacia la etapa 2 (Ollantaytambo).
run(
  "enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var Bm=enemies.find(e=>e.type===3); Bm.hp=1; shots.push({x:Bm.x,y:Bm.y+20,vx:0,vy:0,life:1,good:true,damage:1}); update(.016)",
);
assert.equal(run("state"), "playing");
run(OUTRO_RUN);
assert.equal(run("state"), "won");
assert.equal(JSON.parse(store.data["chankas.progress.v1"]).progress, 1);
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "map");
assert.equal(run("mapS.progress"), 1);
assert.equal(run("mapS.selected"), 1);
assert.equal(run("mapS.heroT"), 0);
run("for (let i = 0; i < 60; i++) updateMap(.016)");
assert.ok(run("mapS.heroT") > 0 && run("mapS.heroT") < 1);
run("for (let i = 0; i < 200; i++) updateMap(.016)");
assert.equal(run("mapS.heroT"), 1);
assert.equal(run("mapS.walk"), null);
run("mapKey('Enter')");
assert.equal(run("state"), "playing"); // etapa II jugable: Ollantaytambo
assert.deepEqual(JSON.parse(run("JSON.stringify([STAGE_CONFIG.id, END, enemies.at(-1).type, BG_OPTS.stage])")), ["ollantaytambo", 6500, 4, "ollantaytambo"]);
run("openMap()");
assert.equal(run("state"), "map");
// Toque/clic: tocar otra etapa la selecciona; tocar la elegida la juega (si es jugable).
run("mapPointer(" + RM.stages[0].node + ")");
assert.equal(run("mapS.selected"), 0);
assert.equal(run("state"), "map");
run("mapPointer(" + RM.stages[0].node + ")");
assert.equal(run("state"), "playing");
// Entrada real (handlers de teclado): la tecla que confirma la etapa no se filtra al nivel,
// ni siquiera con autorrepetición, hasta que se suelta.
run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage() });
run("document.querySelector('#start').onclick()");
run.fire("keydown", { code: "KeyJ" });
assert.equal(run("state"), "playing");
run.fire("keydown", { code: "KeyJ", repeat: true });
run.fire("keydown", { code: "KeyJ", repeat: true });
assert.equal(run("keys.has('KeyJ')"), false);
run("update(.016)");
assert.equal(run("shots.length"), 0);
run.fire("keyup", { code: "KeyJ" });
run.fire("keydown", { code: "KeyJ" });
assert.equal(run("keys.has('KeyJ')"), true);
// Con el foco en un botón (p. ej. «Sonido»), Espacio/Enter no juegan la etapa.
run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage() });
run("document.querySelector('#start').onclick()");
const btnTarget = { closest: selector => selector.includes("button") ? {} : null };
let pd = false;
run.fire("keydown", { code: "Space", target: btnTarget, preventDefault: () => (pd = true) });
run.fire("keydown", { code: "Enter", target: btnTarget });
assert.equal(run("state"), "map");
assert.equal(pd, false);
// Las flechas sí funcionan y P no pausa en el mapa.
run.fire("keydown", { code: "ArrowRight" });
run.fire("keydown", { code: "KeyP" });
assert.equal(run("mapS.selected") + run("state"), "1map");
// Toque: el primer toque sobre la etapa ya seleccionada no la juega; el segundo sí.
run.fire("keydown", { code: "ArrowLeft" });
run("mapPointer(" + RM.stages[0].node + ")");
assert.equal(run("state"), "map");
run("mapPointer(" + RM.stages[0].node + ")");
assert.equal(run("state"), "playing");
// El botón de la ficha juega la etapa elegida con un solo toque; bloqueada → aviso.
run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage() });
run("document.querySelector('#start').onclick()");
assert.equal(RM.buttonAt(790, 455), true);
assert.equal(RM.buttonAt(790, 300), false);
run("mapKey('ArrowRight'); mapPointer(790, 455)");
assert.equal(run("state"), "map");
assert.ok(run("mapS.msg") > 0);
run("mapKey('ArrowLeft'); mapPointer(790, 455)");
assert.equal(run("state"), "playing");
// Al volver del título, el progreso persiste (nueva partida con el mismo almacenamiento).
run = makeGame({ ChankasMap: MAPSTUB, localStorage: store });
run("document.querySelector('#start').onclick()");
assert.equal(run("mapS.progress"), 1);
assert.equal(run("mapS.heroT"), 1);
// localStorage corrupto, fuera de rango o que lanza excepciones: progreso 0..5 sin romper.
for (const bad of ["basura", '{"progress":99}', '{"progress":-4}', '{"progress":"2.7"}', "null"]) {
  run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage({ "chankas.progress.v1": bad }) });
  run("document.querySelector('#start').onclick()");
  const pr = run("mapS.progress");
  assert.ok(Number.isInteger(pr) && pr >= 0 && pr <= 5, bad + " → " + pr);
  assert.ok(run("mapS.selected") <= 4);
}
const throwing = {
  getItem() {
    throw new Error("SecurityError");
  },
  setItem() {
    throw new Error("QuotaExceeded");
  },
};
run = makeGame({ ChankasMap: MAPSTUB, localStorage: throwing });
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "map");
run("mapKey('Enter'); win()");
assert.equal(run("state"), "won");
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "map");
assert.equal(run("mapS.progress"), 1); // en memoria aunque no se pueda guardar
// Fallback: sin módulo de mapa (o si prepare() falla) se va directo al nivel.
run = makeGame();
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "playing");
run("win()");
assert.equal(run("document.querySelector('#start').textContent"), "Jugar otra vez →");
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "playing");
run = makeGame({ ChankasMap: { ...MAPSTUB, prepare: () => false } });
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "playing");
run = makeGame({
  ChankasMap: {
    ...MAPSTUB,
    prepare() {
      throw new Error("x");
    },
  },
});
run("document.querySelector('#start').onclick()");
assert.equal(run("state"), "playing");

// ---------------------------------------------------------------------------
// Interfaz v2: modelos de vista puros (HUD, ruta, panel del mapa).
run = makeGame();
const J = (code) => JSON.parse(run("JSON.stringify(" + code + ")"));
let hv = J("hudView(null, null, 0)"); // título: aún no hay partida
assert.deepEqual(
  [hv.hp, hv.maxHp, hv.ammo, hv.maxAmmo, hv.fire, hv.bola, hv.loads, hv.maxLoads, hv.quipu, hv.weapon],
  [6, 6, 24, 24, 5, 3, 5, 5, "0000", "J"],
);
assert.equal(hv.lifeLabel, "Vida: 6 de 6");
run("reset(); enemies.forEach(e=>e.dead=true); player.hp=5; score=100; world.loads=4; player.cool=0; shoot(true)");
hv = J("hudView(player, world, score)");
assert.deepEqual([hv.hp, hv.ammo, hv.fire, hv.weapon, hv.quipu, hv.loads], [5, 23, 4, "K", "0100", 4]);
assert.equal(hv.lifeLabel, "Vida: 5 de 6");
assert.equal(hv.loadLabel, "Carga de la llama: 4 de 5");
run("player.cool=0; throwBola()");
assert.equal(J("hudView(player, world, score)").weapon, "L");
run("player.cool=0; player.ammo=0; shoot(false)"); // macana = J
assert.equal(J("hudView(player, world, score)").weapon, "J");
assert.equal(J("hudView({hp:-3}, {loads:9}, -5)").hp, 0);
assert.equal(J("hudView({hp:99}, {loads:9}, 0)").hp, 6);
assert.equal(J("hudView({hp:2}, {loads:9}, 0)").loads, 5);
assert.equal(run("quipu(12345)"), "12345");
assert.equal(run("quipu('x')"), "0000");
// Barra de ruta: 5 columnas (centros 10 %, 30 %…, 90 %); el marcador avanza hacia la siguiente etapa.
let rv = J("routeView(0, 6, 5)");
assert.deepEqual([rv.start, rv.end, rv.pct, rv.marker, rv.fill, rv.roman], [10, 90, 6, 11.2, 1.2, "I"]);
rv = J("routeView(0, 150, 5)");
assert.deepEqual([rv.pct, rv.marker, rv.fill], [100, 30, 20]);
rv = J("routeView(4, 50, 5)"); // última etapa: no hay siguiente
assert.deepEqual([rv.marker, rv.roman], [90, "V"]);
rv = J("routeView(-2, NaN, 5)");
assert.deepEqual([rv.stage, rv.pct, rv.marker], [0, 0, 10]);
rv = J("routeView(7, 50, 1)"); // sin mapa: una sola etapa centrada
assert.deepEqual([rv.stage, rv.start, rv.marker], [0, 50, 50]);

// Alforjas de la llama: E junto a la llama (lejos de una apacheta) da +8 piedras y gasta una carga;
// mantener E no vacía las alforjas; con tope de 24; las cargas se reponen en una apacheta nueva.
run(`reset(); enemies.forEach(e=>e.dead=true); player.x=1200; world.llama=1120; player.ammo=3; world.loads=2;
  keys.add('KeyE'); update(.016)`);
assert.deepEqual(J("[player.ammo, world.loads]"), [11, 1]);
run("update(.016); update(.016)"); // E sigue pulsada: no repite
assert.deepEqual(J("[player.ammo, world.loads]"), [11, 1]);
run("keys.delete('KeyE'); update(.016); keys.add('KeyE'); update(.016)");
assert.deepEqual(J("[player.ammo, world.loads]"), [19, 0]);
run("keys.delete('KeyE'); update(.016); keys.add('KeyE'); update(.016)"); // sin cargas
assert.deepEqual(J("[player.ammo, world.loads]"), [19, 0]);
run("keys.clear(); update(.016); world.loads=3; player.ammo=20; keys.add('KeyE'); update(.016)");
assert.deepEqual(J("[player.ammo, world.loads]"), [24, 2]); // tope
run("keys.clear(); update(.016); player.ammo=24; keys.add('KeyE'); update(.016)");
assert.equal(run("world.loads"), 2); // manta llena: no gasta carga
run("keys.clear(); update(.016); world.llama=player.x-400; player.ammo=5; keys.add('KeyE'); update(.016)");
assert.deepEqual(J("[player.ammo, world.loads]"), [5, 2]); // llama lejos
run("keys.clear(); player.x=1600; world.loads=0; update(.016)");
assert.deepEqual(J("[world.cpPile, world.loads]"), [2, 5]); // apacheta nueva repone las alforjas
run("player.x=1600; world.loads=1; player.ammo=0; keys.add('KeyE'); update(.016); keys.clear()");
assert.deepEqual(J("[player.ammo, world.loads]"), [24, 1]); // en la apacheta recarga ella, no la llama
run("player.x=1200; world.llama=1120; player.ammo=3; world.loads=2");
assert.equal(run("llamaPromptVisible()"), true);
run("player.ammo=20");
assert.equal(run("llamaPromptVisible()"), false); // la recarga apenas serviría
run("player.ammo=3; world.loads=0");
assert.equal(run("llamaPromptVisible()"), false);

// Interfaz HTML presente (stub de ChankasUI): estado del juego → pantallas y acciones.
let lastMapOpts = null;
const UISTUB = {
  ready: true,
  inits: 0,
  syncs: 0,
  menuCodes: [],
  init(api) {
    this.api = api;
    this.inits++;
  },
  sync() {
    this.syncs++;
  },
  menuKey(code) {
    this.menuCodes.push(code);
    return code === "ArrowDown" || code === "ArrowUp";
  },
};
run = makeGame({
  ChankasUI: UISTUB,
  ChankasMap: { ...MAPSTUB, draw: (c, t, o) => ((lastMapOpts = o), true) },
  localStorage: memStorage(),
});
assert.equal(UISTUB.inits, 1);
assert.notEqual(run("overlay.style.display"), "flex"); // el título es HTML, no la tarjeta clásica
let uv = J("uiView()");
assert.deepEqual([uv.state, uv.hasMap, uv.map, uv.stageNames.length, uv.hud.hp], ["menu", true, null, 5, 6]);
assert.equal(run("uiAction('resume')"), false); // no hay nada que reanudar en el título
assert.equal(run("uiAction('start')"), true);
assert.deepEqual(J("[state, curStage]"), ["playing", 0]);
run("for (let i = 0; i < 5; i++) { update(.016); draw(); }"); // sin HUD de canvas, sin errores
// Escape/P pausan; en la pausa, las flechas van al menú y Enter/Espacio sobre un botón no llegan al juego.
pd = false;
run.fire("keydown", { code: "Escape" });
assert.equal(run("state"), "paused");
assert.equal(run("keys.has('Escape')"), false);
run.fire("keydown", { code: "ArrowDown" });
assert.deepEqual(UISTUB.menuCodes.slice(-1), ["ArrowDown"]);
assert.equal(run("swallowed.has('ArrowDown')"), true);
run.fire("keyup", { code: "ArrowDown" });
run.fire("keydown", { code: "Enter", target: btnTarget, preventDefault: () => (pd = true) });
assert.equal(pd, false); // el navegador activa el botón enfocado
assert.equal(run("keys.has('Enter') || !swallowed.has('Enter')"), false);
run("uiAction('resume')"); // lo que haría el clic del botón «Continuar»
run.fire("keydown", { code: "Enter", repeat: true });
assert.deepEqual(J("[state, keys.has('Enter')]"), ["playing", false]); // la repetición no se filtra
run.fire("keyup", { code: "Enter" });
// Jugando, Espacio sobre un botón enfocado (p. ej. «Sonido») activa el botón y no salta.
pd = false;
run.fire("keydown", { code: "Space", target: btnTarget, preventDefault: () => (pd = true) });
assert.deepEqual([run("keys.has('Space')"), pd], [false, false]);
run.fire("keyup", { code: "Space" });
run.fire("keydown", { code: "Space" }); // sin foco en un control, Espacio salta
assert.equal(run("keys.has('Space')"), true);
run.fire("keyup", { code: "Space" });
run.fire("keydown", { code: "KeyP" });
run.fire("keydown", { code: "KeyP", repeat: true });
assert.equal(run("state"), "paused");
run.fire("keyup", { code: "KeyP" });
run.fire("keydown", { code: "KeyP" });
assert.equal(run("state"), "playing");
run("pause(); player.x=900; uiAction('restart')");
assert.deepEqual(J("[state, player.x === START_X]"), ["playing", true]);
run("pause(); uiAction('title')");
assert.deepEqual(J("[state, player, uiView().hud.ammo]"), ["menu", null, 24]);
run("draw()"); // el título dibuja el escenario sin jugador
// Una tecla mantenida en el título no dispara al empezar con «Comenzar expedición».
run.fire("keydown", { code: "KeyJ" });
assert.equal(run("keys.has('KeyJ')"), false);
run("uiAction('start'); update(.016)");
assert.deepEqual(J("[state, shots.length, player.ammo]"), ["playing", 0, 24]);
run.fire("keydown", { code: "KeyJ", repeat: true });
assert.equal(run("keys.has('KeyJ')"), false);
run.fire("keyup", { code: "KeyJ" });
// Una tecla pulsada al pausar no sigue activa al reanudar (hasta soltarla y volver a pulsar).
run.fire("keydown", { code: "ArrowRight" });
run.fire("keydown", { code: "KeyP" });
run.fire("keyup", { code: "KeyP" });
run("uiAction('resume')");
assert.equal(run("keys.has('ArrowRight')"), false);
run.fire("keyup", { code: "ArrowRight" });
run.fire("keydown", { code: "ArrowRight" });
assert.equal(run("keys.has('ArrowRight')"), true);
run.fire("keyup", { code: "ArrowRight" });
assert.equal(run("uiAction('pause')"), true); // botón táctil de pausa
assert.equal(run("state"), "paused");
run("uiAction('title')");
// Mapa: panel «Las cinco cuerdas» (la ficha del canvas se omite) y selección por arriba/abajo.
assert.equal(run("uiAction('map')"), true);
assert.equal(run("state"), "map");
run("drawMap()");
assert.equal(lastMapOpts.card, false);
let mv = J("uiView().map");
assert.equal(mv.selected, 0);
assert.deepEqual(
  mv.rows.map((r) => r.status + ":" + r.label),
  ["current:EN CURSO", "locked:Bloqueada", "locked:Bloqueada", "locked:Bloqueada", "locked:Bloqueada"],
);
assert.deepEqual([mv.playable, mv.playLabel, mv.notice], [true, "Jugar etapa I", ""]);
assert.ok(mv.history.startsWith("Mayo de 1536") && !/^Ficción/.test(mv.fiction) && /^[A-ZÁÉÍÓÚ]/.test(mv.fiction));
run("uiAction('select', 4)");
mv = J("uiView().map");
assert.deepEqual([mv.selected, mv.playable, mv.playLabel], [4, false, "Bloqueada"]);
assert.equal(run("uiAction('play')"), false);
assert.equal(run("state"), "map");
assert.equal(J("uiView().map").notice, "Termina antes la etapa IV.");
run("mapKey('ArrowUp'); mapKey('ArrowUp')");
assert.equal(run("mapS.selected"), 2);
run("mapKey('ArrowDown'); mapKey('KeyS')");
assert.equal(run("mapS.selected"), 4);
run("uiAction('select', 99)");
assert.equal(run("mapS.selected"), 4);
run("mapPointer(790, 455)"); // el antiguo botón de la ficha ya no existe con el panel HTML
assert.equal(run("state"), "map");
run("uiAction('select', 4)"); // elegir la ya elegida la juega: bloqueada → aviso
assert.equal(run("state"), "map");
run("uiAction('select', 0)");
assert.equal(run("state"), "map");
assert.equal(run("uiAction('select', 0)"), true); // segunda vez (Enter/toque sobre la fila) → juega
assert.equal(run("state"), "playing");
run("win()");
assert.equal(run("state"), "won");
run("uiAction('map')");
mv = J("uiView().map");
assert.deepEqual(
  mv.rows.slice(0, 3).map((r) => r.label),
  ["COMPLETADA", "EN CURSO", "Bloqueada"],
);
assert.equal(mv.selected, 1);
assert.equal(run("uiAction('sound')"), true);
assert.equal(J("uiView()").sound, true);
// ---------------------------------------------------------------------------
// Pulido: piquero cuerpo a cuerpo, perro con alerta y preparación, apacheta de la arena,
// aviso del jefe, contorno del héroe en caché, mapa vertical y cartela a medida.
run = makeGame();
// Piquero: nunca dispara balas; se acerca, echa la pica atrás (≥0,3 s) y da la estocada.
run(`reset(); enemies.forEach(e=>e.dead=true); var PQ=enemies[2]; PQ.dead=false; player.x=PQ.x-260; player.inv=999;
  var tWind=-1, tThrust=-1;
  for (let i=0;i<600;i++){ cam=Math.max(0,player.x-280); update(1/60);
    if (PQ.wind>0 && tWind<0) tWind=i; if (PQ.lunge>0 && tThrust<0) { tThrust=i; var thrAnim=PQ.anim; } }`);
assert.equal(run("shots.filter(s=>!s.good).length"), 0);
assert.ok(run("tWind") >= 0 && run("tThrust") > run("tWind"));
assert.ok((run("tThrust") - run("tWind")) / 60 >= 0.33, "telegrafía visible antes de la estocada");
assert.equal(run("thrAnim"), "thrust");
// La estocada hiere dentro del alcance (y solo una vez)…
run(`reset(); enemies.forEach(e=>e.dead=true); PQ=enemies[2]; PQ.dead=false; PQ.x=PQ.home=1400; player.inv=0;
  player.x=PQ.x-40-player.w; cam=player.x-280; PQ.wdir=-1; PQ.lunge=PIQ.thrust; PQ.hitDone=false; PQ.cool=5;
  for (let i=0;i<20;i++) update(1/60)`);
assert.equal(run("player.hp"), 5);
// …pero no fuera de él, ni por encima de la pica (saltando), ni detrás del piquero.
run(`reset(); enemies.forEach(e=>e.dead=true); PQ=enemies[2]; PQ.dead=false; PQ.x=PQ.home=1400; player.inv=0;
  player.x=PQ.x-PIQ.reach-20-player.w; cam=player.x-280; PQ.wdir=-1; PQ.lunge=PIQ.thrust; PQ.hitDone=false; PQ.cool=5;
  for (let i=0;i<20;i++) update(1/60)`);
assert.equal(run("player.hp"), 6);
run("PQ.wdir=-1; var box=thrustBox(PQ)");
assert.equal(run("overlap({x:PQ.x-40-28,y:GROUND-58,w:28,h:58}, box)"), true);
assert.equal(run("overlap({x:PQ.x-40-28,y:GROUND-58-50,w:28,h:58}, box)"), false); // saltando
assert.equal(run("overlap({x:PQ.x+PQ.w+10,y:GROUND-58,w:28,h:58}, box)"), false); // a su espalda
assert.equal(run("box.w"), run("PIQ.reach"));
// La boleadora interrumpe la preparación.
run(`reset(); enemies.forEach(e=>e.dead=true); PQ=enemies[2]; PQ.dead=false; player.x=PQ.x-90; player.inv=999;
  cam=player.x-280; PQ.wind=.2; PQ.wdir=-1; shots.length=0;
  shots.push({x:PQ.x+5,y:PQ.y+20,vx:-1,vy:0,life:1,good:true,damage:1,bola:true,w:16,h:16}); update(1/60)`);
assert.ok(run("PQ.stun > 0 && PQ.wind === 0 && PQ.lunge === 0"));

// Perro: quieto hasta verse en pantalla; luego alerta, y se agacha (≥0,25 s) antes de embestir.
run(`reset(); enemies.forEach(e=>e.dead=true); var PD=enemies[3]; PD.dead=false; player.x=1000; player.inv=999;
  for (let i=0;i<60;i++){ update(1/60); player.x=1000; }`);
assert.deepEqual(J("[PD.x === PD.home, PD.aggro, PD.anim]"), [true, false, "idle"]);
run(`player.x=1400; var tw=-1, tl=-1; for (let i=0;i<300;i++){ update(1/60); player.x=1400;
  if (PD.wind>0 && tw<0) tw=i; if (PD.lunge>0 && tl<0) tl=i; }`);
assert.equal(run("PD.aggro"), true);
// La alerta dura DOG.notice completa sin moverse (aunque su enfriamiento ya estuviera a 0).
run(`reset(); enemies.forEach(e=>e.dead=true); PD=enemies[3]; PD.dead=false; PD.cool=0; player.x=1400; player.inv=999;
  var still=0; update(1/60); for (let i=0;i<60;i++){ const x0=PD.x; update(1/60); player.x=1400; if (PD.alert>0 && PD.x===x0) still++; }`);
assert.ok(run("still") / 60 >= 0.6, "alerta quieta: " + run("still"));
assert.ok(run("tw") >= 0 && (run("tl") - run("tw")) / 60 >= 0.25);
// Quien camina hacia la derecha sin disparar pierde como mucho un corazón con el primer perro.
run(`reset(); enemies.forEach((e,i)=>{ if (i) e.dead=true; }); keys.add('ArrowRight');
  for (let i=0;i<60*6;i++) update(1/60); keys.clear()`);
assert.ok(run("player.hp") >= 5, "primer perro: " + run("player.hp"));
assert.ok(run("player.x") > 900);

// Apacheta en la entrada de la arena: punto de reaparición y recarga justo antes del jefe.
run("reset(); player.x=piles[ARENA_PILE]; update(1/60)");
assert.deepEqual(J("[world.cpPile, world.checkpoint]"), [7, 5100]);
assert.ok(run("piles[ARENA_PILE] > 3400 && piles[ARENA_PILE] < enemies.find(e=>e.type===3).home"));
run("player.ammo=0; keys.add('KeyE'); update(1/60); keys.clear()");
assert.equal(run("player.ammo"), 24);
// Con el jefe vivo, mantener E no da boleadoras infinitas: una recarga por vida y por pulsación.
run("keys.clear(); update(1/60); player.bola=0; player.ammo=0; keys.add('KeyE'); update(1/60); keys.add('KeyL'); for (let i=0;i<120;i++) { player.cool=0; update(1/60); }");
assert.ok(run("player.bola") === 0, "boleadoras infinitas en la arena: " + run("player.bola"));
run("keys.clear(); update(1/60); keys.add('KeyE'); update(1/60); keys.clear()");
assert.equal(run("player.ammo < 24 || player.bola < 3"), true);
run("world.arenaReloads=1; player.ammo=24;");
// Al reaparecer allí, el jefe sube al 60 % si tenía menos…
run("var BA=enemies.find(e=>e.type===3); BA.hp=5; player.hp=1; player.inv=0; hit(); update(1/60); respawn()");
assert.deepEqual(J("[player.x, BA.hp, BA.x]"), [5100, Math.ceil(32 * 0.6), 5350]);
// …y conserva su vida si tenía más.
run("BA.hp=25; player.hp=1; player.inv=0; hit(); update(1/60); respawn()");
assert.equal(run("BA.hp"), 25);

// Aviso del jefe: expone la altura del disparo y dura al menos 0,42 s en ambas fases.
run(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var BT=enemies.find(e=>e.type===3); player.x=3600; player.inv=999;
  cam=player.x-280; BT.x=3900; BT.cool=0; BT.shotN=1; update(1/60)`);
assert.deepEqual(J("[bossTelegraph(BT).height, bossTelegraph(BT).dir]"), ["high", -1]);
assert.equal(run("bossTelegraph(BT).y"), run("BT.y + 22"));
assert.ok(run("BOSS_WIND >= 0.42 && BOSS_WIND_P2 >= 0.42"));
run("BT.pat='low'");
assert.equal(run("bossTelegraph(BT).height"), "low");
run("BT.wind=0");
assert.equal(run("bossTelegraph(BT)"), null);
// El disparo sale a la altura anunciada.
run("BT.wind=.01; BT.pat='low'; BT.wdir=-1; shots.length=0; update(1/60)");
assert.equal(run("shots.filter(s=>!s.good)[0].y"), run("BT.y + 55"));

// Con arte (stubs): el héroe pide contorno claro; los enemigos no. Con «reducir movimiento»
// el aviso del jefe no parpadea (el cuerpo se ilumina en todos los fotogramas).
const calls2 = [];
const SP2 = {
  draw(c, kind, anim, t, x, y, o) {
    calls2.push({ kind, flash: o.flash, outline: o.outline });
    return true;
  },
  size: () => ({ w: 16, h: 16, anchor: "center" }),
  duration: () => 0.4,
};
run = makeGame({ ChankasSprites: SP2, matchMedia: () => ({ matches: true }) });
run("reset(); draw()");
assert.ok(calls2.some((c) => c.kind === "hero" && c.outline === run("HERO_RIM")));
assert.ok(calls2.filter((c) => c.kind !== "hero").every((c) => !c.outline));
run("enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var BR=enemies.find(e=>e.type===3); BR.pat='low'; BR.wdir=-1");
let lit = 0;
for (let i = 0; i < 12; i++) {
  calls2.length = 0;
  run("BR.wind = " + (0.55 - i * 0.04) + "; draw()");
  if (calls2.some((c) => c.kind === "capitan" && c.flash)) lit++;
}
assert.equal(lit, 12);

// Sprites reales: el contorno se pre-renderiza una sola vez por fotograma y color.
(function () {
  let created = 0;
  const fake2d = () => ({
    createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    putImageData() {},
  });
  const ctx = {
    console, Math, Uint8ClampedArray, parseInt,
    document: { createElement: () => (created++, { width: 0, height: 0, getContext: fake2d }) },
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  const S = ctx.ChankasSprites;
  const draws = [];
  const g = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === "drawImage" ? (...a) => draws.push(a) : () => {}), set: (t, k, v) => ((t[k] = v), true) });
  const o = { facing: 1, outline: "#f6e3a6", w: 28, h: 58 };
  S.draw(g, "hero", "idle", 0, 0, 0, o);
  const after1 = created, rims = S._rimsBuilt();
  assert.equal(rims, 1);
  assert.equal(draws.length, 2); // contorno + sprite
  for (let i = 0; i < 50; i++) S.draw(g, "hero", "idle", 0, 0, 0, o);
  assert.equal(created, after1); // sin nuevos lienzos por fotograma
  assert.equal(S._rimsBuilt(), 1);
  S.draw(g, "hero", "idle", 0, 0, 0, { facing: 1 });
  assert.equal(S._rimsBuilt(), 1); // sin contorno pedido, no se construye
  const rim = draws[0][0];
  assert.equal(rim.width === undefined || rim.width >= 0, true);
})();

// Mapa: cartela a la medida del texto (nunca recorta) y encuadre vertical en móvil.
const fakeMeasure = (t, px) => t.length * px * 0.62;
let cl = RM.cartoucheLayout(fakeMeasure, 300, 1);
assert.ok(cl.w <= 300 && cl.textW + 28 <= cl.w && cl.w % 3 === 0 && cl.f1 === 15);
assert.ok(fakeMeasure(cl.t1, cl.f1) + 4 <= cl.w - 28);
cl = RM.cartoucheLayout(fakeMeasure, 180, 1); // estrecho: reduce la letra hasta caber
assert.ok(cl.f1 < 15 && cl.w <= 180 && fakeMeasure(cl.t1, cl.f1) + 4 + 28 <= cl.w);
assert.ok(cl.f2 <= cl.f1 && cl.h > cl.f1 + cl.f2);
cl = RM.cartoucheLayout(fakeMeasure, 300, 1.15);
assert.ok(cl.w <= 300 && fakeMeasure(cl.t1, cl.f1) + 32 <= cl.w);
assert.equal(RM.viewFor({ width: 780, height: 1040 }).layout, "portrait");
assert.equal(RM.viewFor({ width: 960, height: 540 }).layout, "landscape");
assert.equal(RM.viewFor({ width: 960, height: 540 }).sc, 1);
const PORT = { width: 780, height: 1040, layout: "portrait" };
assert.equal(RM.viewFor(PORT).sc, 2);
RM.stages.forEach((s, i) => {
  const [x, y] = RM.toScreen(s.node[0], s.node[1] - 8, PORT);
  assert.ok(x > 0 && x < 780 && y > 0 && y < 1040, "etapa visible en vertical: " + s.id);
  assert.equal(RM.stageAt(x, y, PORT), i);
  // el rótulo (debajo del icono) también selecciona la etapa
  const [lx, ly] = RM.toScreen(s.node[0], s.node[1] + 32, PORT);
  assert.equal(RM.stageAt(lx, ly, PORT), i, "rótulo " + s.id);
});
assert.equal(RM.stageAt(5, 5, PORT), -1);
// Perú completo dentro del encuadre vertical (norte y sur del país).
for (const [lat, lon] of [[-0.1, -75.2], [-18.3, -70.4], [-4.5, -81.3], [-10, -70.6]]) {
  const p = RM.project(lat, lon), [x, y] = RM.toScreen(p.x, p.y, PORT);
  assert.ok(x >= 0 && x <= 780 && y >= 0 && y <= 1040, "Perú en vertical: " + lat + "," + lon);
}

// El mapa real se prepara y se dibuja en ambos encuadres (lienzos falsos funcionales).
const RMC = realMap(true);
assert.equal(RMC.prepare(), true);
assert.equal(RMC.draw(fakeCtx(), 0, { width: 960, height: 540, card: false }), true);
assert.equal(RMC.draw(fakeCtx(), 0, { width: 780, height: 1040, layout: "portrait", cartouche: false }), true);
assert.equal(RMC.viewFor({ width: 780, height: 1040 }).layout, "portrait");
const [cx3, cy3] = RMC.toScreen(RMC.stages[3].node[0], RMC.stages[3].node[1] - 8);
assert.equal(RMC.stageAt(cx3, cy3), 3); // usa la vista del último dibujo (vertical)
assert.equal(RMC.buttonAt(790, 455), false); // en vertical no hay ficha
// Juego + interfaz en un escenario estrecho: el canvas pasa a 780×1040 en el mapa, el toque
// se escala con el tamaño real del canvas y selecciona la etapa; al jugar vuelve a 960×540.
run = makeGame({
  ChankasUI: { ready: true, init() {}, sync() {}, menuKey: () => false },
  ChankasMap: { ...RMC, prepare: () => true },
  localStorage: memStorage(),
});
run("canvas.dataset = {}; stageW = 390; uiAction('map'); drawMap()");
assert.deepEqual(J("[canvas.width, canvas.height, canvas.dataset.layout]"), [780, 1040, "portrait"]);
run("canvas.getBoundingClientRect = () => ({ left: 10, top: 20, width: 390, height: 520 })");
assert.deepEqual(J("canvasPoint({ clientX: 10 + 195, clientY: 20 + 260 })"), [390, 520]);
const [tx, ty] = RM.toScreen(RM.stages[3].node[0], RM.stages[3].node[1] - 8, PORT);
run(`mapPointer(...canvasPoint({ clientX: 10 + ${tx} / 2, clientY: 20 + ${ty} / 2 }))`);
assert.equal(run("mapS.selected"), 3);
// …y el rótulo del nombre, debajo del icono, también.
const [lx0, ly0] = RM.toScreen(RM.stages[0].node[0], RM.stages[0].node[1] + 32, PORT);
run(`mapPointer(...canvasPoint({ clientX: 10 + ${lx0} / 2, clientY: 20 + ${ly0} / 2 }))`);
assert.equal(run("mapS.selected"), 0);
run("uiAction('select', 3)");
assert.equal(run("mapS.selected"), 3);
run("stageW = 1200; drawMap()");
assert.deepEqual(J("[canvas.width, canvas.height, canvas.dataset.layout]"), [960, 540, "landscape"]);
run("stageW = 390; drawMap(); uiAction('select', 0); uiAction('select', 0); fitCanvas()");
assert.deepEqual(J("[state, canvas.width, canvas.height, canvas.dataset.layout]"), ["playing", 960, 540, "landscape"]);

// ---------------------------------------------------------------------------
// Escupitajo de la llama (especificación 01): cargas, recarga, H, objetivo, impacto,
// reacciones, rescate automático, sonido, HUD y reinicio.
run = makeGame();
// Escenario: un solo arcabucero a la vista, cerca de la llama.
const spitScene = `reset(); enemies.forEach(e=>e.dead=true); var S1=enemies[1]; S1.dead=false; S1.cool=99;
  player.x=1000; player.inv=999; world.llama=llamaS.prev=920; S1.x=S1.home=1100; cam=720; shots.length=0;`;
const tick = (n, dt = 1 / 60) => run(`for (let i=0;i<${n};i++){ world.llama=920; update(${dt}); }`);
const pressH = () => run("keys.add('KeyH'); world.llama=920; update(1/60); keys.delete('KeyH'); world.llama=920; update(1/60)");
// Iniciar partida: tres cargas, independientes de la munición y de las alforjas.
run("reset()");
assert.deepEqual(J("[world.spitCharges, world.spitRecharge, world.spitUsed, world.spitRescueUsed]"), [3, 0, false, false]);
// H cerca de un enemigo: escupe (gira hacia él, anima, sale el proyectil) y gasta una carga.
run(spitScene);
assert.equal(run("findLlamaTarget() === S1"), true);
pressH();
assert.deepEqual(J("[world.spitCharges, llamaS.anim, llamaS.face, world.spitUsed]"), [2, "spit", 1, true]);
assert.equal(run("shots.some(s=>s.spit)"), false); // aún infla los cachetes
tick(12);
assert.equal(run("shots.filter(s=>s.spit).length"), 1);
assert.deepEqual(J("[player.ammo, world.loads]"), [24, 5]); // munición y alforjas intactas
// Impacto en un soldado: 1 de daño, mancha, retroceso y aturdimiento de 0,5 s; no ataca.
run("var hx0=S1.x; for (let i=0;i<60 && S1.hp===3;i++){ world.llama=920; update(1/60); }");
assert.equal(run("S1.hp"), 2);
assert.ok(run("S1.stun") > 0.4 && run("S1.stun") <= 0.5);
assert.deepEqual(J("[S1.anim, S1.spat > 0, S1.x > hx0, S1.face]"), ["spat", true, true, -1]);
assert.ok(run("particles.some(p=>p.color==='#c3eaa8')"));
assert.ok(J("world.speech.map(b=>b.text)").includes("¡Puaj!"));
run("S1.cool=0; var nb=shots.filter(s=>!s.good).length; for (let i=0;i<20;i++){ world.llama=920; update(1/60); }");
assert.equal(run("shots.filter(s=>!s.good).length"), run("nb")); // aturdido: no dispara
tick(30);
assert.ok(run("S1.stun <= 0 && S1.huff > 0")); // se recupera, aún indignado
// Mantener H no dispara en ráfaga: cada escupitajo pide una pulsación nueva.
run(spitScene + "keys.add('KeyH'); for (let i=0;i<120;i++){ world.llama=920; update(1/60); } keys.clear()");
assert.equal(run("world.spitCharges"), 3 - 1 + 0); // 2 s después: una gastada, ninguna recuperada aún
// Pausa mínima de 0,4 s entre escupitajos.
run(spitScene + "keys.add('KeyH'); update(1/60); keys.clear(); update(1/60); keys.add('KeyH'); update(1/60); keys.clear()");
assert.equal(run("world.spitCharges"), 2);
run("for (let i=0;i<30;i++){ world.llama=920; update(1/60); } keys.add('KeyH'); update(1/60); keys.clear()");
assert.equal(run("world.spitCharges"), 1);
// Sin objetivo (lejos o fuera de pantalla) no se gasta la carga.
run(spitScene + "S1.x=S1.home=1400; cam=900;");
pressH();
assert.deepEqual(J("[world.spitCharges, world.spitUsed, !!world.spitPending]"), [3, false, false]);
run("S1.x=S1.home=1100; cam=1300;"); // a distancia, pero fuera de cámara
assert.equal(run("findLlamaTarget()"), null);
// Elige al enemigo más cercano.
run(spitScene + "var S2=enemies[2]; S2.dead=false; S2.x=S2.home=990;");
assert.equal(run("findLlamaTarget() === S2"), true);
// Un obstáculo sólido bloquea la trayectoria: sin objetivo ni gasto; el proyectil no lo atraviesa.
run(spitScene + "SOLIDS.push({x:1020,y:GROUND-120,w:30,h:120});");
assert.equal(run("findLlamaTarget()"), null);
pressH();
assert.equal(run("world.spitCharges"), 3);
run("shots.push({x:1000,y:GROUND-60,w:12,h:10,vx:460,vy:0,life:1,good:true,damage:1,spit:true}); for (let i=0;i<20;i++) update(1/60)");
assert.deepEqual(J("[S1.hp, shots.filter(s=>s.spit).length]"), [3, 0]);
run("SOLIDS.length=0");
// Recarga: empieza al gastar, una carga cada 6 s, nunca más de 3.
run(spitScene + "world.spitCharges=0;");
tick(60);
assert.ok(run("world.spitRecharge") > 0.9 && run("world.spitCharges") === 0);
tick(5 * 60 + 1);
assert.equal(run("world.spitCharges"), 1);
tick(12 * 60);
assert.deepEqual(J("[world.spitCharges, world.spitRecharge]"), [3, 0]);
tick(10 * 60);
assert.equal(run("world.spitCharges"), 3);
assert.equal(J("hudView(player, world, 0)").spitFill, 0);
// En pausa la recarga no avanza (el bucle no llama a update()).
run(spitScene + "world.spitCharges=1; world.spitRecharge=2; pause(); last=0; for (let i=1;i<=300;i++) loop(i*16)");
assert.deepEqual(J("[state, world.spitCharges, world.spitRecharge]"), ["paused", 1, 2]);
assert.equal(run("(pause(), state)"), "playing");
// No se escupe fuera del juego (pausa, derrota) ni con el héroe caído.
run(spitScene + "state='paused'");
assert.equal(run("activateLlamaSpit()"), false);
run("state='playing'; player.hp=0");
assert.equal(run("activateLlamaSpit()"), false);
// El aturdimiento no se acumula: varios escupitajos seguidos lo dejan en 0,5 s como mucho.
run(spitScene + "S1.hp=9; S1.x=S1.home=1000; for (let k=0;k<3;k++) applySpitImpact(S1,{vx:400})");
assert.ok(run("S1.stun") <= 0.5);
// El perro también reacciona (sacude la cabeza) y sigue recibiendo el impacto pese a ser bajo.
run(spitScene + "S1.dead=true; var DG=enemies[0]; DG.dead=false; DG.x=DG.home=1050; DG.cool=99; DG.aggro=true;");
pressH();
run("for (let i=0;i<60 && DG.hp===3;i++){ world.llama=920; update(1/60); }");
assert.deepEqual(J("[DG.hp, DG.anim, DG.stun > 0]"), [2, "spat", true]);
// Capitán: reacción especial la primera vez («¡Maldita llama!», más larga) y corta después.
const bossScene = `reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var CP=enemies.find(e=>e.type===3); player.x=5200; player.inv=999;
  world.llama=llamaS.prev=5120; CP.x=CP.home=5300; CP.cool=99; cam=4920; world.spitUsed=true; shots.length=0;`;
run(bossScene + "applySpitImpact(CP,{vx:400})");
assert.deepEqual(J("[CP.hp, CP.anim, CP.spatOnce, world.speech.map(b=>b.text)]"), [31, "spat", true, ["¡Maldita llama!"]]);
assert.ok(run("CP.stun") > 0.5 && run("CP.stun") <= 0.8);
assert.equal(run("llamaS.react"), "proud");
run("CP.stun=0; world.speech.length=0; applySpitImpact(CP,{vx:400})");
assert.deepEqual(J("[CP.hp, world.speech.length]"), [30, 0]);
assert.ok(run("CP.stun") <= run("SPIT.bossStun"));
// La reacción cancela la preparación del disparo del capitán.
run(bossScene + "CP.wind=.3; CP.pat='low'; applySpitImpact(CP,{vx:400})");
assert.equal(run("CP.wind"), 0);
// Rescate automático: al llegar al capitán sin haber escupido en esta vida, la llama escupe
// una vez sola (gasta una carga) y enseña la tecla.
run(bossScene + "world.spitUsed=false; update(1/60)");
assert.deepEqual(J("[world.spitRescueUsed, world.spitCharges, world.spitUsed, world.tip.text]"), [
  true,
  2,
  false,
  "¡Tu llama también sabe defenderse! Pulsa H para ayudarla",
]);
assert.equal(J("hudView(player, world, 0)").spitHint, true);
run("for (let i=0;i<60 && CP.hp===32;i++){ world.llama=5120; update(1/60); }");
assert.equal(run("CP.hp"), 31);
// No se repite: ni en la misma vida, ni al reaparecer (aunque se repita el enfrentamiento).
run("for (let i=0;i<8*60;i++){ world.llama=5120; update(1/60); }");
assert.equal(run("world.spitCharges"), 3);
assert.equal(run("shots.filter(s=>s.spit).length"), 0);
run("player.hp=1; player.inv=0; hit(); update(1/60); respawn(); player.x=5200; player.inv=999; world.llama=5120; cam=4920; CP.x=5300; update(1/60)");
assert.deepEqual(J("[world.spitCharges, world.spitUsed, world.spitRescueUsed, !!world.spitPending]"), [3, false, true, false]);
// Si el jugador ya escupió en esta vida, no hay rescate.
run(bossScene + "world.spitUsed=true; update(1/60)");
assert.deepEqual(J("[world.spitRescueUsed, world.spitCharges]"), [false, 3]);
// …ni sin cargas, ni lejos del capitán.
run(bossScene + "world.spitUsed=false; world.spitCharges=0; update(1/60)");
assert.equal(run("world.spitRescueUsed"), false);
run(bossScene + "world.spitUsed=false; player.x=3000; world.llama=2920; cam=2720; update(1/60)");
assert.equal(run("world.spitRescueUsed"), false);
// Reiniciar la partida restablece la habilidad (y el rescate vuelve a estar disponible).
run(bossScene + "world.spitCharges=0; world.spitRescueUsed=true; world.tip={text:'x',t:2}; reset()");
assert.deepEqual(J("[world.spitCharges, world.spitRecharge, world.spitUsed, world.spitRescueUsed, world.tip]"), [3, 0, false, false, null]);
// Personalidad: sorpresa al recibir daño, preocupación con poca vida, celebración al ganar.
run(spitScene + "player.inv=0; hit(); world.llama=920; update(1/60)");
assert.equal(run("llamaS.anim"), "surprise");
run("player.hp=2; for (let i=0;i<60;i++){ player.x=1000; player.kb=0; world.llama=920; llamaS.prev=920; update(1/60); }");
assert.equal(run("llamaS.anim"), "worry");
run("player.hp=6; llamaS.still=0; for (let i=0;i<5*60;i++){ player.x=1000; player.kb=0; player.inv=999; world.llama=920; llamaS.prev=920; update(1/60); }");
assert.equal(run("llamaS.anim"), "look");
run(bossScene + "CP.hp=1; applySpitImpact(CP,{vx:400})");
run(OUTRO_RUN);
assert.deepEqual(J("[state, llamaS.anim]"), ["won", "celebrate"]);
// HUD: cargas, progreso de la recarga y etiqueta accesible; la línea del canvas cabe.
run(spitScene + "world.spitCharges=1; world.spitRecharge=3");
hv = J("hudView(player, world, 0)");
assert.deepEqual([hv.spit, hv.spitMax, hv.spitFill, hv.spitHint], [1, 3, 0.5, false]);
assert.equal(hv.spitLabel, "Escupitajos de la llama: 1 de 3, recuperando");
assert.deepEqual(J("[hudView(null,null,0).spit, hudView(null,null,0).spitFill]"), [3, 0]);
assert.ok(run("hudLine()").endsWith("LLAMA ●○○"));
assert.ok(run("player.hp=6; hudLine().length * 7.5 + 16 <= HUD_W"));
// Dibujo sin sprites con escupitajo, mancha, enfado, globo y aviso: no lanza.
run(bossScene + "world.spitUsed=false; update(1/60); applySpitImpact(CP,{vx:400}); CP.stun=0; for (let i=0;i<30;i++){ update(1/60); draw(); }");
// Sonido: con el sonido apagado no se crea audio; encendido, cada efecto sintetiza nodos.
const audioLog = [];
function FakeAudio() {
  audioLog.push("ctx");
  const node = () =>
    new Proxy(
      {},
      {
        get: (t, k) =>
          k in t
            ? t[k]
            : k === "connect"
              ? (n) => n
              : ["gain", "frequency", "Q"].includes(k)
                ? (t[k] = new Proxy({}, { get: (p, m) => (m in p ? p[m] : () => {}), set: (p, m, v) => ((p[m] = v), true) }))
                : () => {},
        set: (t, k, v) => ((t[k] = v), true),
      },
    );
  this.currentTime = 0;
  this.sampleRate = 8000;
  this.destination = node();
  for (const m of ["createOscillator", "createGain", "createBiquadFilter", "createBufferSource"])
    this[m] = () => (audioLog.push(m), node());
  this.createBuffer = (c, n) => ({ getChannelData: () => new Float32Array(n) });
}
run = makeGame({ AudioContext: FakeAudio });
run("reset(); sfx('spit'); sfx('splat'); sfx('recharge'); sfx('grumble'); tone()");
assert.equal(audioLog.length, 0);
run("sound=true; sfx('spit')");
assert.ok(audioLog.includes("ctx") && audioLog.includes("createBiquadFilter") && audioLog.includes("createBufferSource"));
for (const n of ["splat", "recharge", "grumble"]) {
  const before = audioLog.length;
  run(`sfx('${n}')`);
  assert.ok(audioLog.length > before, "efecto " + n);
}
// En móvil el aviso del rescate señala el botón táctil.
run = makeGame({ matchMedia: (q) => ({ matches: q === "(pointer: coarse)" }) });
assert.equal(run("rescueTip()"), "¡Tu llama también sabe defenderse! Toca el botón LLAMA para ayudarla");
// Botón táctil: existe en la página, usa la misma tecla (KeyH) y funciona con el sistema de toques.
const html = fs.readFileSync("index.html", "utf8");
assert.match(html, /<button[^>]*data-key="KeyH"[^>]*>/);
run = makeGame();
run(spitScene);
run("keys.add('KeyH'); world.llama=920; update(1/60); keys.delete('KeyH')"); // = onpointerdown / onpointerup
assert.equal(run("world.spitCharges"), 2);
// Con sprites: la llama y los enemigos usan las nuevas animaciones; el arte real las define.
run = makeGame({ ChankasSprites: SP, ChankasBackground: BG });
run(spitScene + "keys.add('KeyH'); update(1/60); keys.clear(); for (let i=0;i<60 && S1.hp===3;i++){ world.llama=920; update(1/60); }");
calls.length = 0;
run("draw()");
assert.ok(calls.some((c) => c.kind === "arcabucero" && c.anim === "spat"));
assert.ok(run("fx.some(f=>f.kind==='splat')"));
(function () {
  const ctx = { console, Math, Uint8ClampedArray, parseInt };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  const L = ctx.ChankasSprites.list();
  for (const a of ["spit", "proud", "surprise", "look", "worry", "celebrate"]) assert.ok(L.llama.anims[a], "llama." + a);
  const d = ctx.ChankasSprites.duration("llama", "spit");
  assert.ok(d >= 0.4 && d <= 0.6, "animación de escupir 0,4–0,6 s: " + d);
  for (const k of ["perro", "arcabucero", "piquero", "capitan"]) assert.ok(L[k].anims.spat, k + ".spat");
  assert.ok(L.splat && L.spit.box.w >= 12 && L.spit.box.w <= 18);
  // Todos los fotogramas nuevos se construyen sin errores (colores válidos de la paleta).
  for (const [k, anims] of [["llama", ["spit", "proud", "surprise", "look", "worry", "celebrate"]], ["perro", ["spat"]], ["arcabucero", ["spat"]], ["piquero", ["spat"]], ["capitan", ["spat"]], ["splat", ["burst"]], ["spit", ["fly"]]])
    for (const a of anims) for (let i = 0; i < L[k].anims[a].frames; i++) ctx.ChankasSprites._grid(k, a, i);
})();


// ---------------------------------------------------------------------------
// Ruta de la resistencia (aprobada): Sacsayhuamán → Ollantaytambo → La Convención (Vitcos) →
// Vilcabamba (Espíritu Pampa) → El Callao (ficción declarada).
assert.deepEqual(
  JSON.parse(JSON.stringify(RM.stages.map((s) => [s.id, s.name, s.year]))),
  [
    ["sacsayhuaman", "Sacsayhuamán", "1536"],
    ["ollantaytambo", "Ollantaytambo", "1537"],
    ["laconvencion", "La Convención", "1537"],
    ["vilcabamba", "Vilcabamba", "1539"],
    ["callao", "El Callao", "Ficción"],
  ],
);
const near = (s, lat, lon) => Math.abs(s.lat - lat) < 0.1 && Math.abs(s.lon - lon) < 0.1;
assert.ok(near(RM.stages[2], -13.1, -72.94), "Vitcos (Rosaspata)");
assert.ok(near(RM.stages[3], -12.91, -73.21), "Espíritu Pampa");
assert.ok(/Vitcos/.test(RM.stages[2].history) && /1537/.test(RM.stages[2].history));
assert.ok(/1572/.test(RM.stages[3].history) && /Gonzalo Pizarro/.test(RM.stages[3].history));
assert.ok(RM.stages[4].fictional && /inventada/.test(RM.stages[4].fiction) && /no ocurrieron/.test(RM.stages[4].history));
assert.equal(RM.stages.filter((s) => s.fictional).length, 1);
// Iconos: todos existen en el mapa real y los nodos no se pisan (≥ 40 px base entre sí).
for (let i = 0; i < RM.stages.length; i++)
  for (let j = i + 1; j < RM.stages.length; j++) {
    const a = RM.stages[i].node, b = RM.stages[j].node;
    assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) >= 40, "nodos separados " + i + "-" + j);
  }
assert.ok(RMC.draw(fakeCtx(), 1, { width: 960, height: 540, progress: 4, selected: 3 }));

// Interfaz «arte clave»: modelo de vista con etapa, lugar y año; arma elegida; recarga contextual.
run = makeGame({ ChankasUI: UISTUB, ChankasMap: MAPSTUB, localStorage: memStorage() });
uv = J("uiView()");
assert.deepEqual([uv.stages.length, uv.stagePlace, uv.stageYear, uv.layout, uv.rotate], [5, "Cusco", "1536", "desktop", false]);
assert.deepEqual(J("uiView().stages.map(s=>s.fictional)"), [false, false, false, false, true]);
assert.equal(run("uiAction('weapon', 1)"), false); // en el título no hay arma que elegir
run("uiAction('start')");
assert.equal(run("uiAction('weapon', 1)"), true);
assert.equal(J("uiView().hud.weapon"), "K");
assert.equal(run("fireKey(player)"), "KeyK");
run("player.fire = 0");
assert.equal(run("fireKey(player)"), "KeyJ"); // sin piedras de fuego, la huaraca
run("uiAction('weapon', 2)");
assert.equal(run("fireKey(player)"), "KeyL");
run("player.bola = 0");
assert.equal(run("fireKey(player)"), "KeyJ");
assert.equal(run("fireKey(null)"), "KeyJ");
assert.equal(run("uiAction('weapon', 7)"), false);
// Recargar contextual: junto a la apacheta inicial sí; lejos de apachetas y de la llama, no.
run("player.x = piles[0]; player.ammo = MAX_AMMO; player.bola = MAX_BOLA; update(1/60)");
assert.equal(J("uiView().reload"), false, "con la manta llena no hace falta recargar");
run("player.ammo = 10; update(1/60)");
assert.equal(J("uiView().reload"), true);
run("player.x = 2000; world.llama = 1920; update(1/60)");
assert.equal(J("uiView().reload"), true, "junto a la llama, con hueco en la manta");
run("player.ammo = MAX_AMMO; update(1/60)");
assert.equal(J("uiView().reload"), false);
run("player.x = 1250; world.llama = 300; update(1/60)");
assert.equal(J("uiView().reload"), false);
// «suspend» pausa sin alternar (salir de pantalla completa, pestaña oculta).
assert.equal(run("uiAction('suspend')"), true);
assert.equal(run("state"), "paused");
assert.equal(run("uiAction('suspend')"), false);
assert.equal(run("state"), "paused");

// Disposición por tipo de puntero (no por user agent) y aviso «Gira tu teléfono».
assert.equal(run("controlLayout({coarse:true, w:844, h:390})"), "touch");
assert.equal(run("controlLayout({coarse:false, w:390, h:844})"), "desktop");
assert.equal(run("needsRotate('touch', 390, 844, 'playing')"), true);
assert.equal(run("needsRotate('touch', 390, 844, 'menu')"), false); // título y mapa funcionan en vertical
assert.equal(run("needsRotate('touch', 844, 390, 'playing')"), false);
assert.equal(run("needsRotate('desktop', 390, 844, 'playing')"), false);
assert.deepEqual(J("rotateStep('playing', true, false)"), { act: "pause", held: true });
assert.deepEqual(J("rotateStep('paused', true, true)"), { act: null, held: true });
assert.deepEqual(J("rotateStep('paused', false, true)"), { act: "resume", held: false });
assert.deepEqual(J("rotateStep('paused', false, false)"), { act: null, held: false }); // pausa del jugador: no se reanuda
assert.deepEqual(J("rotateStep('menu', true, true)"), { act: null, held: false });
// Con puntero táctil y ventana vertical, el modelo lo indica y el bucle pausa/reanuda.
const win = { ChankasUI: UISTUB, ChankasMap: MAPSTUB, localStorage: memStorage(), innerWidth: 390, innerHeight: 844,
  matchMedia: (q) => ({ matches: q === "(pointer: coarse)" }) };
run = makeGame(win);
run("uiAction('start')");
assert.deepEqual(J("[uiView().layout, uiView().rotate]"), ["touch", true]);
run("loop(16)");
assert.deepEqual(J("[state, rotateHeld]"), ["paused", true]);
run("window.innerWidth = 844; window.innerHeight = 390; loop(32)");
assert.deepEqual(J("[state, rotateHeld, uiView().rotate]"), ["playing", false, false]);
// Si además se oculta la pestaña (o se sale de pantalla completa), al girar no se reanuda sola.
run("window.innerWidth = 390; window.innerHeight = 844; loop(48)");
assert.deepEqual(J("[state, rotateHeld]"), ["paused", true]);
assert.equal(run("uiAction('suspend')"), true);
run("window.innerWidth = 844; window.innerHeight = 390; loop(64)");
assert.deepEqual(J("[state, rotateHeld]"), ["paused", false]);
// Cruceta: zona muerta, izquierda/derecha, arriba = saltar (diagonales combinan).
assert.deepEqual(J("padKeys(2, 3, 60)"), []);
assert.deepEqual(J("padKeys(-50, 0, 60)"), ["ArrowLeft"]);
assert.deepEqual(J("padKeys(50, -50, 60)"), ["ArrowRight", "ArrowUp"]);
assert.deepEqual(J("padKeys(0, -55, 60)"), ["ArrowUp"]);
assert.deepEqual(J("padKeys(0, 55, 60)"), []); // abajo: sin acción
assert.deepEqual(J("padKeys(NaN, 0, 60)"), []);

// Página: controles en pantalla, HUD superpuesto, metadatos sociales y app web; sin estilos en línea (CSP).
const page = fs.readFileSync("index.html", "utf8");
for (const k of ["ArrowLeft", "ArrowRight", "Space", "KeyJ", "KeyK", "KeyL", "KeyH", "KeyE"])
  assert.match(page, new RegExp('data-key="' + k + '"'), "botón " + k);
assert.equal((page.match(/data-key="KeyH"/g) || []).length, 1, "sin controles táctiles duplicados");
assert.match(page, /data-fire/);
assert.match(page, /data-pad/);
assert.match(page, /<meta property="og:image" content="https:\/\/chankas\.maxflow\.ink\/assets\/keyart-social\.jpg"/);
assert.match(page, /<meta name="twitter:card" content="summary_large_image"/);
assert.match(page, /<meta property="og:url" content="https:\/\/chankas\.maxflow\.ink\/"/);
assert.match(page, /<link rel="manifest" href="manifest\.webmanifest"/);
assert.match(page, /apple-mobile-web-app-capable/);
assert.doesNotMatch(page, /\sstyle="/);
assert.doesNotMatch(page, /<script>(?!<\/script>)/);
const mf = JSON.parse(fs.readFileSync("manifest.webmanifest", "utf8"));
assert.deepEqual([mf.display, mf.orientation, mf.theme_color], ["fullscreen", "landscape", "#16121A"]);
assert.ok(mf.icons.some((i) => i.sizes === "192x192") && mf.icons.some((i) => i.sizes === "512x512"));
assert.match(fs.readFileSync("deploy/nginx/templates/security-headers.inc.template", "utf8"), /manifest-src 'self'/);
assert.ok(fs.statSync("assets/keyart.webp").size < 250 * 1024, "arte clave optimizado");

// build-dist: publica JS/CSS con hash y los recursos estáticos; nunca data.txt, docs ni tests.
{
  const os = require("node:os"), path = require("node:path"), { execFileSync } = require("node:child_process");
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "chankas-dist-"));
  try {
    execFileSync(process.execPath, ["scripts/build-dist.cjs", outDir], { stdio: "pipe" });
    const files = [];
    (function walk(d, rel) {
      for (const f of fs.readdirSync(d)) {
        const full = path.join(d, f), r = rel ? rel + "/" + f : f;
        if (fs.statSync(full).isDirectory()) walk(full, r);
        else files.push(r);
      }
    })(outDir, "");
    for (const f of ["manifest.webmanifest", "assets/keyart.webp", "assets/keyart-social.jpg", "assets/favicon.svg", "assets/icon-192.png", "assets/icon-512.png", "assets/apple-touch-icon.png", "index.html", "404.html"])
      assert.ok(files.includes(f), "dist incluye " + f);
    assert.ok(files.some((f) => /^game\.[0-9a-f]{12}\.js$/.test(f)) && files.some((f) => /^style\.[0-9a-f]{12}\.css$/.test(f)));
    assert.ok(!files.some((f) => /data\.txt|^docs\/|^tests\/|preview-|\.md$/.test(f)), "nada de datos ni documentación");
    const distHtml = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
    assert.match(distHtml, /href="manifest\.webmanifest"/);
    assert.doesNotMatch(distHtml, /src="game\.js"/);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
}

console.log(
  "OK: inicio, munición, fuego, recarga, salto, pausa, derrota, empate→victoria, sin disparos fuera de cámara, checkpoint/respawn, escupitajo, telegrafía del jefe, empuje, macana, perro sin balas, boleadora, HUD, arte (stubs), mapa (título→mapa→nivel, victoria→mapa, bloqueadas, localStorage, fallback, teclas retenidas, foco, toques), interfaz v2 (HUD, ruta, alforjas de la llama, pantallas y acciones), pulido (piquero cuerpo a cuerpo, perro con alerta, apacheta de la arena, aviso del jefe, contorno del héroe, mapa vertical, cartela), escupitajo de la llama (cargas, recarga y pausa, H sin ráfagas, objetivo y obstáculos, impacto y aturdimiento, reacciones del capitán, rescate automático, personalidad, HUD, sonido, botón táctil, sprites), arte clave (ruta I–V con ficción declarada, arma elegida, disparo táctil, recarga contextual, disposición táctil/escritorio, «Gira tu teléfono», cruceta, metadatos y manifiesto, build-dist con recursos).",
);

// Modalidades, recorrido ampliado, objetivo opcional y métricas competitivas.
run = makeGame();
run("reset()");
assert.equal(run("END"), 5670);
assert.equal(run("enemies.filter(e=>e.type!==3).length"), 12);
assert.equal(run("enemies.find(e=>e.type===3).home"), 5350);
run("difficultyId='chasqui'; reset()");
assert.equal(run("player.fire"), 7);
run("player.ammo=0; world.llama=player.x; llamaReload()");
assert.equal(run("player.ammo"), 10);
run("difficultyId='pachacutec'; reset(); player.ammo=0; world.llama=player.x; llamaReload()");
assert.equal(run("player.fire"), 3);
assert.equal(run("player.ammo"), 6);
assert.equal(run("difficulty.attacks"), 1.25);
run("difficultyId='inka'; reset(); enemies.forEach(e=>e.dead=true); player.inv=999; player.x=3750; player.y=235; player.vy=0; update(.001)");
assert.equal(run("world.optionalCompleted"), true);
assert.equal(run("score"), 300);
assert.equal(run("player.fire"), 6);
run("update(.001)");
assert.equal(run("score"), 300, "la recompensa opcional no se repite");
run("reset(); shoot(false); player.cool=0; throwBola()");
assert.equal(run("world.shots"), 2);
run("player.ammo=0; player.cool=0; shoot(false)");
assert.equal(run("world.shots"), 2, "la macana no cuenta como lanzamiento");
let payload, begun, abandoned = 0;
run = makeGame({ChankasCompetition: {
 getDifficulty:()=>"pachacutec", begin:id=>{begun=id;}, finish:m=>{payload=m;}, reset:()=>{abandoned++;}, sync:()=>{},
}});
run("reset(); world.time=120; world.kills=12; world.shots=20; world.hits=16; world.llamaHits=5; world.optionalCompleted=true; score=2500; win()");
assert.equal(begun, "pachacutec");
assert.deepEqual(JSON.parse(JSON.stringify(payload)), {completed:true,kills:12,shots:20,hits:16,llamaHits:5,deaths:0,optionalCompleted:true,durationMs:120000});
assert.equal(run("score"), 3180);
run("goTitle()");
assert.equal(abandoned, 1);
// Caída del capitán: escena de ≈3 s antes de la victoria. Sin control, sin daño, sin balas,
// los soldados huyen; el reloj se fija al derrotarlo y los ganchos de victoria saltan una vez.
let finished = 0;
payload = null;
run = makeGame({ChankasCompetition: {
 getDifficulty:()=>"inka", begin:()=>{}, finish:m=>{finished++; payload=m;}, reset:()=>{}, sync:()=>{},
}});
run(`reset(); world.time=90; world.kills=5; var FB=enemies.find(e=>e.type===3); player.x=FB.x-200; player.inv=0; cam=FB.x-500;
  enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var FL=enemies[11]; FL.dead=false; FL.x=FB.x-400;
  FB.hp=1; shots.length=0; shots.push({x:FB.x+10,y:FB.y+20,vx:0,vy:0,life:1,good:true,damage:1});
  shots.push({x:player.x+300,y:player.y+20,vx:-240,vy:0,life:3,good:false}); update(1/60)`);
assert.deepEqual(J("[state, FB.dead, !!world.outro, shots.length]"), ["playing", true, true, 0]);
assert.equal(finished, 0, "la victoria no salta al instante");
const scoreAtKill = run("score"),
  timeAtKill = run("world.time");
// Sin control ni daño durante la escena.
run("var X0=player.x; keys.add('ArrowRight'); keys.add('KeyJ'); player.inv=0; update(1/60); hit(player.x); hit(player.x)");
assert.deepEqual(J("[player.x===X0, player.hp, shots.length]"), [true, 6, 0]);
run("keys.clear()");
// Los enemigos restantes no atacan: el que quedaba huye y desaparece.
run("for (let i=0;i<60;i++) update(1/60)");
assert.equal(run("FL.flee < 1 && FL.x < FB.x-400"), true);
assert.equal(run("shots.filter(s=>!s.good).length"), 0);
// La pausa congela la escena y no la rompe.
run("pause(); var T0=world.outro.t");
assert.equal(run("state"), "paused");
run("pause(); update(1/60)");
assert.ok(run("world.outro.t - T0") < 0.02);
// El capitán cae de espaldas (girado 90°), lejos del héroe; después llega la victoria.
run("for (let i=0;i<60 && world.outro.t < OUTRO.land + .1;i++) update(1/60)");
assert.deepEqual(J("[state, world.outro.landed, Math.abs(FB.rot)===Math.PI/2, FB.x > FB.home]"), ["playing", true, true, true]);
assert.equal(finished, 0);
assert.equal(run("FL.gone"), true);
assert.equal(run("world.time"), timeAtKill, "el reloj de la partida no cuenta la escena");
assert.equal(run("score"), scoreAtKill);
run(OUTRO_RUN);
assert.equal(run("state"), "won");
assert.equal(finished, 1);
assert.equal(payload.durationMs, Math.round(timeAtKill * 1000));
run("for (let i=0;i<120;i++) update(1/60); win(); draw()");
assert.equal(finished, 1, "los ganchos de victoria saltan una sola vez");
// Duración total ≈3,2 s (2–3,5 s), más corta con «reducir movimiento».
const outroFrames = (rm) => {
  const g = makeGame({ matchMedia: () => ({ matches: rm }) });
  g(`reset(); enemies.filter(e=>e.type!==3).forEach(e=>e.dead=true); var B=enemies.find(e=>e.type===3); B.hp=1;
    shots.push({x:B.x+10,y:B.y+20,vx:0,vy:0,life:1,good:true,damage:1}); update(1/60)`);
  let n = 0;
  while (g("state") === "playing" && n < 400) {
    g("update(1/60); draw()");
    n++;
  }
  assert.equal(g("state"), "won");
  return n / 60;
};
const tFull = outroFrames(false),
  tQuick = outroFrames(true);
assert.ok(tFull >= 2.5 && tFull <= 3.5, "escena " + tFull);
assert.ok(tQuick < tFull && tQuick >= 1.5, "reducida " + tQuick);
run.fire("chankas-profile", {detail:{progress:{completedStages:[1]}}});
assert.equal(run("mapS.progress"), 1);
run("reset()");
run.fire("keydown", {code:"KeyD",target:{closest:sel=>sel.includes("input") ? {} : null}});
assert.equal(run("keys.has('KeyD')"), false, "escribir en el alias no mueve al héroe");
console.log("OK: complejidad temática, extensión de etapa, recompensa opcional única, métricas, restauración MongoDB y abandono.");

run = makeGame({ChankasCompetition:{getProgress:()=>({completedStages:[1]})}});
assert.equal(run("mapS.progress"), 1, "se restaura un perfil llegado antes de cargar el motor");
// Un perfil del servidor vacío o atrasado no borra el progreso guardado sin conexión.
for (const saved of [1, 3]) {
  const offline = memStorage({ "chankas.progress.v1": JSON.stringify({ progress: saved }) });
  const kept = () => JSON.parse(offline.data["chankas.progress.v1"]).progress;
  run = makeGame({ ChankasMap: MAPSTUB, localStorage: offline, ChankasCompetition: { getProgress: () => ({ completedStages: [] }) } });
  assert.equal(kept(), saved, "perfil vacío al cargar el motor");
  run.fire("chankas-profile", { detail: { progress: { completedStages: [] } } });
  run.fire("chankas-profile", { detail: { progress: { completedStages: [1] } } });
  assert.equal(kept(), saved, "perfil recibido después");
  assert.equal(run("loadProgress()"), saved);
}
// Progreso a través de las cinco etapas: se juega sin conexión y luego responde un servidor que solo
// conoce la etapa I (las demás no se envían). Ni el perfil vacío ni el atrasado quitan lo ganado.
{
  const store2 = memStorage(), sent = [];
  const kept = () => JSON.parse(store2.data["chankas.progress.v1"]).progress;
  const competition = (getProgress) => ({
    getDifficulty: () => "inka", begin: () => sent.push("begin"), finish: () => sent.push("finish"), reset() {}, sync() {}, getProgress,
  });
  const load = (completedStages) => makeGame({ ChankasMap: MAPSTUB, localStorage: store2,
    ChankasCompetition: competition(() => completedStages && { completedStages }) });
  const profile = (completedStages) => run.fire("chankas-profile", { detail: { progress: { completedStages } } });
  const winStage = (i) => {
    run(`mapS.selected=${i}; playStage(${i})`);
    assert.equal(run("state + curStage"), "playing" + i);
    run("enemies.forEach(e=>{ if (!isBoss(e)) e.dead=true; }); var J=enemies.find(isBoss); J.hp=1; world.ships.forEach(q=>q.burn=1); player.inv=9; damageEnemy(J,1,300,J.x,J.y)");
    run(OUTRO_RUN);
    assert.equal(run("state"), "won");
  };
  run = load(null);
  run("openMap()");
  assert.equal(run("playStage(1)"), false, "la etapa II empieza bloqueada");
  winStage(0);
  assert.equal(kept(), 1);
  profile([]);
  run("openMap(true)");
  assert.equal(run("stagePlayable(1)"), true, "ganar la etapa I sin conexión abre la II");
  winStage(1);
  assert.equal(kept(), 2);
  assert.deepEqual(sent, ["begin", "finish"], "solo la etapa I llega a la API");
  for (const done of [[], [1]]) {
    profile(done);
    assert.equal(kept(), 2, "perfil recibido tras completar la etapa II");
    run = load(done); // recarga de la página con ese perfil ya disponible
    assert.equal(run("loadProgress()"), 2);
    assert.equal(kept(), 2);
  }
  run("openMap()");
  winStage(0); // repetir la etapa I no retrocede
  run("openMap(true)");
  assert.equal(kept(), 2);
  assert.equal(run("stagePlayable(1)"), true);
  // Quien ya había terminado la II (progreso 2, guardado antes de existir la III) la encuentra abierta.
  run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage({ "chankas.progress.v1": '{"progress":2}' }), ChankasCompetition: competition(() => ({ completedStages: [1] })) });
  run("openMap()");
  assert.deepEqual(JSON.parse(run("JSON.stringify([0,1,2,3,4].map(stagePlayable))")), [true, true, true, false, false]);
  assert.equal(run("mapS.selected"), 2);
  // …y con solo la I completada sigue bloqueada.
  run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage({ "chankas.progress.v1": '{"progress":1}' }) });
  run("openMap()");
  assert.equal(run("playStage(2)"), false);
  // Ganar la III: progreso 3, nada a la API, y se abre la IV.
  run = load([1]);
  run("openMap()");
  sent.length = 0;
  winStage(2);
  assert.equal(kept(), 3);
  assert.deepEqual(sent, [], "la etapa III no llega a la API");
  run("openMap(true)");
  for (const done of [[], [1]]) profile(done);
  assert.equal(kept(), 3);
  assert.equal(run("mapS.selected"), 3);
  winStage(1); // repetir una anterior no retrocede
  assert.equal(kept(), 3);
  run("openMap(true)");
  winStage(3);
  assert.equal(kept(), 4);
  assert.deepEqual(sent, [], "la etapa IV no llega a la API");
  // El Callao se abre, y ni recargar con un perfil atrasado ni repetir etapas quitan nada.
  run("openMap(true)");
  assert.deepEqual(JSON.parse(run("JSON.stringify([mapS.selected, stagePlayable(4), mapPanelView().playLabel])")), [4, true, "Jugar etapa V"]);
  for (const done of [[], [1]]) { run = load(done); assert.equal(run("loadProgress()"), 4); assert.equal(kept(), 4); }
  run("openMap()");
  winStage(3);
  assert.equal(kept(), 4);
  // Ganar la V completa la campaña: el mapa no ofrece otra etapa y cualquiera se puede repetir.
  run("openMap(true)");
  winStage(4);
  assert.equal(kept(), 5);
  assert.deepEqual(sent, [], "la etapa V no llega a la API");
  run("openMap(true)");
  for (const done of [[], [1]]) { profile(done); assert.equal(kept(), 5); }
  const panel = JSON.parse(run("JSON.stringify([mapS.selected, mapS.walk, mapPanelView().playLabel, mapPanelView().notice, mapPanelView().rows.map(r=>r.status)])"));
  assert.deepEqual(panel, [4, null, "Jugar etapa V", "", Array(5).fill("completed")]);
  assert.match(run("mapPanelView().lead"), /cinco cuerdas están anudadas/);
  for (let i = 0; i < 5; i++) { winStage(i); run("openMap(true)"); assert.deepEqual([kept(), run("mapS.selected")], [5, i], "repetir la " + (i + 1)); }
  run = load([1]);
  run("openMap()");
  assert.deepEqual(JSON.parse(run("JSON.stringify([kept5=loadProgress(), [0,1,2,3,4].every(stagePlayable)])".replace("kept5=", ""))), [5, true]);
  // Quien ya había terminado la IV antes de existir la V la encuentra abierta; con la III, no.
  run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage({ "chankas.progress.v1": '{"progress":4}' }), ChankasCompetition: competition(() => ({ completedStages: [1] })) });
  run("openMap()");
  assert.deepEqual(JSON.parse(run("JSON.stringify([mapS.selected, playStage(4), state, STAGE_CONFIG.id])")), [4, true, "playing", "callao"]);
  // Quien ya había terminado la III antes de existir la IV la encuentra abierta; con la II, no.
  for (const [saved, open] of [[3, true], [2, false]]) {
    run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage({ "chankas.progress.v1": `{"progress":${saved}}` }) });
    run("openMap()");
    assert.deepEqual(JSON.parse(run("JSON.stringify([stagePlayable(3), stagePlayable(4)])")), [open, false]);
  }
  // Navegador sin progreso local: el perfil con la etapa I completada abre la II.
  run = makeGame({ ChankasMap: MAPSTUB, localStorage: memStorage(), ChankasCompetition: competition(() => ({ completedStages: [1] })) });
  run("openMap()");
  assert.equal(run("playStage(1)"), true);
}
console.log("OK: el progreso se conserva entre las cinco etapas, sin conexión y con el servidor atrasado.");

// ---------------------------------------------------------------------------
// Nivel 1 «finísimo»: movimiento cómodo, cámara, narración, sensación de golpe y móvil sin zoom.
run = makeGame();
const solo = "keys.clear(); reset(); enemies.forEach(e=>e.dead=true); player.inv=999; world.story=null;";
// Aceleración corta (ni instantánea ni lenta) y frenado sin patinar.
run(solo + "keys.add('ArrowRight'); update(1/60)");
assert.ok(run("player.vx") > 0 && run("player.vx") < MOVE_SPEED(run), "arranque progresivo");
run("for (let i=0;i<12;i++) update(1/60)");
assert.equal(run("player.vx"), 230, "velocidad máxima en ~0,2 s");
run("keys.clear(); for (let i=0;i<9;i++) update(1/60)");
assert.equal(run("player.vx"), 0, "frena en menos de 0,15 s");
function MOVE_SPEED(r) { return r("MOVE.speed"); }
// Salto: altura máxima intacta; soltar pronto = salto más corto.
const apex = (hold) => {
  run(solo + "var top=player.y; keys.add('Space');");
  for (let i = 0; i < 90; i++) {
    if (i === hold) run("keys.delete('Space')");
    run("update(1/60); top=Math.min(top, player.y)");
  }
  return run("GROUND - player.h - top");
};
const high = apex(90), low = apex(3);
assert.ok(high > 95 && high < 112, "salto completo: " + high);
assert.ok(low < high * 0.6, "salto corto al soltar: " + low);
// Mantener el salto no encadena saltos (hace falta volver a pulsar).
run(solo + "keys.add('Space'); for (let i=0;i<70;i++) update(1/60)");
assert.equal(run("player.ground && player.vy === 0"), true);
run("update(1/60)");
assert.equal(run("player.ground"), true, "sin bote automático manteniendo pulsado");
// Salto almacenado: pulsar justo antes de aterrizar salta al tocar el suelo.
run(solo + "keys.add('Space'); update(1/60); keys.clear(); for (let i=0;i<200 && !(player.vy>0 && GROUND-player.h-player.y < 6);i++) update(1/60); keys.add('Space'); for (let i=0;i<8 && player.vy>=0;i++) update(1/60)");
assert.ok(run("player.vy") < 0, "buffer de salto");
// Tiempo de coyote: recién salido de una terraza aún se puede saltar; mucho después, no.
run(solo + "var P=platforms[0]; player.x=P.x+P.w-2; player.y=P.y-player.h; player.ground=true; player.face=1; keys.add('ArrowRight'); for (let i=0;i<60 && player.ground;i++) update(1/60); update(1/60); keys.add('Space'); update(1/60)");
assert.ok(run("player.vy") < -400, "coyote");
run(solo + "var P=platforms[0]; player.x=P.x+P.w-2; player.y=P.y-player.h; player.ground=true; keys.add('ArrowRight'); for (let i=0;i<60 && player.ground;i++) update(1/60); for (let i=0;i<12;i++) update(1/60); keys.add('Space'); update(1/60)");
assert.ok(run("player.vy") > 0, "sin coyote pasado el margen");
// Cámara: el héroe arranca en el centro-izquierda y, caminando, sigue en ~35 % (mirada adelante).
run("reset()");
assert.equal(run("player.x"), run("START_X"));
const camPct = () => run("Math.round((player.x - cam) / W * 100)");
assert.ok(camPct() >= 33 && camPct() <= 40, "inicio en el centro-izquierda: " + camPct());
run("enemies.forEach(e=>e.dead=true); player.inv=999; keys.add('ArrowRight'); for (let i=0;i<300;i++) update(1/60); keys.clear()");
assert.ok(camPct() >= 33 && camPct() <= 40, "caminando: " + camPct());
run("keys.add('ArrowLeft'); for (let i=0;i<20;i++) update(1/60); keys.clear(); for (let i=0;i<180;i++) update(1/60)");
assert.ok(camPct() > 40 && camPct() <= 55, "mirando atrás, el encuadre se desliza: " + camPct());
run("respawn()");
assert.ok(camPct() >= 33 && camPct() <= 40, "al reaparecer: " + camPct());
// Narración: rótulo al empezar, se omite con Enter, no reaparece al reaparecer; otro ante el capitán.
run("reset()");
assert.equal(run("world.story.lines === STORY.intro && state"), "playing");
run("for (let i=0;i<60;i++) update(1/60)");
assert.equal(run("world.story.i"), 0);
run("keys.add('Enter'); update(1/60); keys.clear()");
assert.equal(run("world.story"), null);
run("reset(); for (let i=0;i<9*60 && world.story;i++) update(1/60)");
assert.equal(run("world.story"), null, "se va sola en pocos segundos");
assert.ok(STORYLEN(run) <= 2 && run("STORY.intro.every(l => l.text.length <= 90)"), "breve");
function STORYLEN(r) { return r("STORY.intro.length"); }
run("player.x = piles[ARENA_PILE]; player.inv = 999; update(1/60)");
assert.equal(run("world.story && world.story.lines === STORY.boss"), true);
run("world.story = null; player.x += 20; update(1/60)");
assert.equal(run("world.story"), null, "una sola vez");
assert.equal(run("skipStory()"), false);
// Sensación de golpe: congelado breve y sacudida en impactos y derrotas (sin sacudida con
// «reducir movimiento»); update() no cambia, el congelado lo aplica el bucle.
run("reset(); world.story=null; var E1=enemies[1]; E1.hp=3; damageEnemy(E1, 1, 300, E1.x, E1.y)");
assert.ok(run("hitStop") > 0 && run("hitStop") <= 0.1 && run("shakeT") > 0);
run("hitStop=0; E1.hp=1; var n0=particles.length; damageEnemy(E1, 1, 300, E1.x, E1.y)");
assert.ok(run("hitStop") >= 0.06 && run("particles.length - n0") >= 10, "derrota: polvo y estrellitas");
run("hitStop=0.05; var T1=world.time; last=0; loop(16)");
assert.equal(run("world.time"), run("T1"), "hit-stop: el mundo se congela");
run("for (let i=0;i<10;i++) loop(16 + (i+1)*16)");
assert.ok(run("world.time") > run("T1"));
const rm = makeGame({ matchMedia: (q) => ({ matches: q.includes("reduce") }) });
rm("reset(); var E2=enemies[1]; damageEnemy(E2, 1, 300, E2.x, E2.y)");
assert.equal(rm("shakeT"), 0, "sin sacudida con reducir movimiento");
run("reset(); for (let i=0;i<400;i++) addParticle({x:0,y:0,vx:0,vy:0,t:1})");
assert.equal(run("particles.length"), run("MAX_PARTICLES"), "partículas con tope");
// Piedra de fuego: estela de brasas en vuelo y llamarada al impactar.
run("reset(); world.story=null; particles.length=0; player.cool=0; shoot(true); for (let i=0;i<6;i++) update(1/60)");
assert.ok(run("particles.some(p=>p.color==='#ffc93c' || p.color==='#ff7b1c')"));
// Cruceta: sin huecos al deslizar de izquierda a derecha; caminar con el pulgar alto no salta.
for (let dx = -60; dx <= 60; dx += 4) {
  const ks = J(`padKeys(${dx}, -8, 60)`);
  if (Math.abs(dx) >= 11) assert.ok(ks.includes(dx < 0 ? "ArrowLeft" : "ArrowRight"), "sin zona muerta en " + dx);
  assert.ok(!ks.includes("ArrowUp"));
}
assert.deepEqual(J("padKeys(55, -30, 60)"), ["ArrowRight"], "caminar con el pulgar algo alto no salta");
// Arma táctil: un solo botón que rota y salta las armas vacías.
run("reset(); player.weapon='J'");
assert.equal(run("nextWeapon(player)"), "K");
run("player.fire=0");
assert.equal(run("nextWeapon(player)"), "L");
run("player.bola=0");
assert.equal(run("nextWeapon(player)"), "J");
assert.equal(run("nextWeapon(null)"), "J");
// Página: sin zoom (viewport), botón SALTAR propio junto a LANZAR y sin cruceta «abajo» (no se agacha).
{
  const html = fs.readFileSync("index.html", "utf8"),
    css = fs.readFileSync("style.css", "utf8"),
    ui = fs.readFileSync("ui.js", "utf8");
  assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"/);
  assert.match(html, /class="pad-btn jump-btn" data-key="Space"/);
  assert.doesNotMatch(html, /dp-down/);
  assert.match(css, /touch-action: manipulation/);
  assert.match(css, /\.pad \{\s*touch-action: none|\.pad\s*\{[^}]*touch-action: none/);
  for (const ev of ["gesturestart", "gesturechange", "gestureend", "dblclick", "touchmove"]) assert.ok(ui.includes('"' + ev + '"'), ev);
  assert.match(ui, /passive: false/);
}
// Sprites del héroe: más fotogramas en carrera, salto y lanzamiento; todos se construyen.
(() => {
  const ctx = { console, Math };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  const H = ctx.ChankasSprites.list().hero.anims;
  assert.ok(H.run.frames >= 12 && H.jump.frames >= 3 && H.fall.frames >= 3 && H.throw.frames >= 8);
  const d = ctx.ChankasSprites.duration("hero", "throw");
  assert.ok(d > 0.33 && d < 0.42, "el lanzamiento dura lo mismo: " + d);
  for (const a of ["run", "jump", "fall", "throw"]) for (let i = 0; i < H[a].frames; i++) ctx.ChankasSprites._grid("hero", a, i);
})();
console.log("OK: nivel 1 finísimo (aceleración, salto variable, coyote, buffer, cámara, narración, hit-stop, sacudida, partículas, cruceta sin huecos, arma táctil, sin zoom, fotogramas del héroe).");

// Feedback de jugador: una piedra lanzada desde lo alto (salto o terraza) cae en arco y
// alcanza a los enemigos de abajo; desde el suelo sigue recta.
{
  const g = makeGame();
  g("reset()");
  // Sin otros enemigos cerca: solo un soldado de prueba en el suelo.
  g("enemies.forEach(e=>e.dead=true); player.x=1000; player.face=1; player.cool=0");
  g("shoot(false)");
  assert.equal(g("shots[0].arc"), false, "desde el suelo la piedra va recta");
  assert.equal(g("shots[0].vy"), 0);
  const fromAbove = (dx) => {
    g(`shots=[]; player.x=1000; player.y=GROUND-58-104; player.vy=0; player.ground=false; player.cool=0;
       enemies=[{x:1000+${dx},y:GROUND-48,w:30,h:48,hp:3,type:1,cool:9,home:1000+${dx},dead:false,stun:9,...animFields()}];`);
    g("snapCam(); shoot(false)");
    assert.equal(g("shots[0].arc"), true, "en el aire la piedra cae en arco");
    // Solo se mueve la piedra (el resto del mundo no interviene en la medición).
    for (let i = 0; i < 90 && g("shots.length"); i++)
      g("for(const s of shots){s.x+=s.vx/60;s.y+=s.vy/60;s.vy+=STONE_ARC.gravity/60;if(s.y+8>GROUND)s.life=0;else if(hitsEnemy(s,enemies[0])){s.life=0;damageEnemy(enemies[0],1,s.vx,s.x,s.y)}} shots=shots.filter(s=>s.life>0)");
    return g("enemies[0].hp");
  };
  for (const dx of [60, 150, 210, 320, 400]) assert.equal(fromAbove(dx), 2, "desde el ápice del salto alcanza a un soldado a " + dx + " px");
  assert.equal(fromAbove(700), 3, "fuera de alcance la piedra cae al suelo antes");
  // Con la lógica real: la piedra lanzada en el aire termina en el suelo, no sigue volando a 620 px/s.
  g("shots=[]; enemies=[]; player.x=1000; player.y=GROUND-58-104; player.vy=0; player.ground=false; player.cool=0; shoot(false)");
  for (let i = 0; i < 40; i++) g("update(1/60)");
  assert.equal(g("shots.filter(s=>s.good).length"), 0, "la piedra en arco se rompe al tocar el suelo");
}
console.log("OK: piedra en arco desde lo alto (salto o terraza), recta desde el suelo.");
// Feedback de jugador: las teclas se ven junto al juego, sin bajar la página. Cada botón de la
// barra de controles (ratón) lleva su tecla; en táctil se ocultan.
{
  const html = fs.readFileSync("index.html", "utf8"),
    css = fs.readFileSync("style.css", "utf8");
  const bar = html.slice(html.indexOf('<div class="controls" id="controls"'), html.indexOf('<div class="pad" id="pad">'));
  const caps = [...bar.matchAll(/<kbd class="ckey" aria-hidden="true">([^<]+)<\/kbd><\/button>/g)].map((m) => m[1]);
  assert.deepEqual(caps, ["A", "D", "ESP", "J", "K", "L", "H", "E", "P"]);
  assert.match(css, /body\[data-layout="touch"\] \.ckey \{\s*display: none;/);
}
console.log("OK: teclas visibles en la barra de controles (escritorio).");
// Etapa II, Ollantaytambo: Hernando Pizarro a caballo. Carga que se esquiva en los andenes,
// lanzada al frente o hacia arriba, inundación a mitad de vida y retirada final (no muere).
{
  let begun = 0, finished = 0;
  const g = makeGame({ ChankasCompetition: {
    getDifficulty: () => "inka", begin: () => { begun++; }, finish: () => { finished++; }, reset: () => {}, sync: () => {},
  } });
  const J2 = (c) => JSON.parse(g("JSON.stringify(" + c + ")"));
  g("curStage = 1; reset()");
  assert.deepEqual(J2("[STAGE_CONFIG.id, END, piles[ARENA_PILE], platforms.length, BG_OPTS.stage]"), ["ollantaytambo", 6500, 5500, 13, "ollantaytambo"]);
  const HB = "enemies.find(e=>e.type===4)";
  assert.deepEqual(J2(`[${HB}.hp, ${HB}.w, ${HB}.h, enemies.length]`), [36, 104, 88, 14]);
  assert.equal(begun, 0, "el ranking solo cuenta la etapa I");
  // Arena sin soldados: el héroe en el suelo lejos del jinete → se encabrita y carga.
  const arena = `enemies.filter(e=>e.type!==4).forEach(e=>e.dead=true); var HP=${HB}; world.cpPile=ARENA_PILE;
    world.bossTold=true; world.story=null; player.inv=0;`;
  g(arena + "player.x=5600; player.y=GROUND-player.h; player.ground=true; HP.x=6150; HP.cool=0; snapCam(); update(1/60)");
  assert.equal(g("HP.mode"), "rear");
  assert.equal(J2("riderTelegraph(HP)").kind, "charge");
  assert.equal(J2("riderTelegraph(HP)").dir, -1);
  for (let i = 0; i < 70 && g("HP.mode") !== "charge"; i++) g("update(1/60)");
  assert.equal(g("HP.mode"), "charge");
  for (let i = 0; i < 90 && g("HP.mode") === "charge"; i++) g("player.vx=0; update(1/60)");
  assert.ok(g("player.hp") < 6, "la carga atropella al héroe que se queda en el suelo");
  assert.ok(g("HP.x") >= g("piles[ARENA_PILE]+40"), "el caballo no sale de la arena");
  // Sobre un andén la carga pasa por debajo sin tocarlo.
  g("reset();" + arena + "var P=platforms[11]; player.x=P.x+40; player.y=P.y-player.h; player.ground=true; player.hp=6;" +
    "HP.x=6300; HP.mode='charge'; HP.lvx=-430; HP.cool=9");
  for (let i = 0; i < 40; i++) g("update(1/60)");
  assert.equal(g("player.hp"), 6, "en el andén la carga no alcanza");
  // Justo debajo del héroe en el andén: lanzada hacia arriba (y hiere si no se mueve).
  g("HP.mode=''; HP.cool=0; HP.x=player.x+player.w/2-HP.w/2; HP.lvx=0; player.inv=0; update(1/60)");
  assert.equal(g("HP.mode"), "thrustUp");
  for (let i = 0; i < 40; i++) g("player.vx=0; update(1/60)");
  assert.equal(g("player.hp"), 5, "la lanzada alcanza el andén de encima");
  // En el suelo, de cerca: lanzada al frente con aviso previo.
  g("reset();" + arena + "player.x=5700; player.y=GROUND-player.h; player.ground=true; HP.x=player.x+player.w+20; HP.cool=0; snapCam(); update(1/60)");
  assert.equal(g("HP.mode"), "thrust");
  assert.equal(J2("riderTelegraph(HP)").kind, "thrust");
  // Mitad de vida: Manco Inca inunda la llanura; el jinete deja de cargar y vadea despacio.
  g("reset();" + arena + "player.x=5600; player.y=GROUND-player.h; player.ground=true; HP.x=6150; HP.cool=9; HP.hp=19; snapCam();" +
    "damageEnemy(HP, 1, 0, HP.x, HP.y)");
  assert.ok(g("!!world.flood"));
  for (let i = 0; i < 200; i++) g("player.x=5600; player.vx=0; update(1/60)");
  assert.equal(g("floodLevel()"), 24);
  assert.equal(g("inWater(player)"), true);
  g("HP.cool=0; HP.mode=''; HP.x=6150; update(1/60)");
  assert.notEqual(g("HP.mode"), "rear", "con el agua no hay cargas");
  assert.equal(g("HP.anim"), "wade");
  g("player.vx=0; keys.add('ArrowRight'); for(let i=0;i<40;i++) update(1/60); keys.clear()");
  assert.ok(g("player.vx") <= g("MOVE.speed*RIDER.heroWade") + 0.01, "en el agua el héroe va más lento");
  // Derrota: escena de retirada (se encabrita y sale al galope lejos del héroe) y victoria.
  g("reset();" + arena + "player.x=5700; HP.x=6100; HP.hp=1; snapCam(); var HX=HP.x; damageEnemy(HP, 1, 300, HP.x, HP.y)");
  assert.deepEqual(J2("[state, HP.dead, !!world.outro]"), ["playing", true, true]);
  for (let i = 0; i < 400 && g("state") === "playing"; i++) g("update(1/60)");
  assert.equal(g("state"), "won");
  assert.ok(g("HP.x") > g("HX") + 300, "Hernando se retira al galope");
  assert.equal(finished, 0, "la etapa II no envía resultados al ranking");
  assert.match(g("document.querySelector('#message').textContent"), /Hernando Pizarro se retira/);
  // Sin sprites también se dibuja (rectángulos), con el agua y los avisos.
  g("reset();" + arena + "world.flood={t:9}; HP.mode='rear'; HP.wind=0.5; HP.wdir=-1; player.x=5600; snapCam(); draw()");
}
console.log("OK: etapa II (Ollantaytambo): jinete, andenes, inundación y retirada.");
// Sprite del jinete: todas las animaciones se construyen a su tamaño y el tipo 4 es «jinete».
{
  const ctx = { console, Math };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  const S = ctx.ChankasSprites, L = S.list().jinete;
  assert.deepEqual(Object.keys(L.anims).sort(), ["gallop", "hurt", "idle", "rear", "spat", "thrust", "thrustUp", "wade", "walk"]);
  for (const a in L.anims)
    for (let i = 0; i < L.anims[a].frames; i++) {
      const gr = S._grid("jinete", a, i);
      assert.deepEqual([gr.w, gr.h], [240, 176]);
      // en reposo los cascos llegan al suelo del fotograma
      if (a === "idle") assert.ok(Array.from(gr.d).slice(gr.w * (gr.h - 6)).some((c) => c !== "."));
    }
  assert.equal(S.kindFor({ type: 4 }), "jinete");
}
console.log("OK: sprite de Hernando Pizarro a caballo.");
// Fondo de Ollantaytambo: capa propia por etapa, con el estandarte inca en el cerro del Templo.
{
  const ctx = { console, Math };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/background.js", "utf8"), ctx);
  const B = ctx.ChankasBackground;
  const a = B.prepare({ width: 960, height: 540, levelLength: 6500, stage: "sacsayhuaman" });
  const b = B.prepare({ width: 960, height: 540, levelLength: 6500, stage: "ollantaytambo" });
  assert.notEqual(a, b);
  assert.deepEqual([b.stage, b.falls.length, b.incas.length, b.banners.length], ["ollantaytambo", 0, 1, 2]);
  assert.equal(B.prepare({ width: 960, height: 540, levelLength: 6500, stage: "ollantaytambo" }), b);
}
console.log("OK: fondo de Ollantaytambo (qollqas, pueblo, campamento y cerro del Templo).");
// Etapa III, La Convención: cañones, tramos de soga que ceden, honderos, guardianes con rodela y la
// capitana de Amaybamba, que no cae: baja la lanza.
{
  let api = 0;
  const count = () => { api++; };
  const g = makeGame({ ChankasCompetition: { getDifficulty: () => "inka", begin: count, finish: count, reset() {}, sync() {} } });
  const JG = (c) => JSON.parse(g("JSON.stringify(" + c + ")"));
  const steps = (n, extra = "") => g(`for (let i=0;i<${n};i++) { ${extra}; update(1/60); }`);
  const start = "curStage=2; reset(); world.story=null; keys.clear();";
  const calm = "enemies.forEach(e=>{ if (!isBoss(e)) e.dead=e.gone=true; });";
  g(start);
  assert.deepEqual(JG("[STAGE_CONFIG.id, END, STAGE_CONFIG.ranked, enemies.length, enemies.find(isBoss).type, BG_OPTS.stage]"), ["laconvencion", 6500, false, 13, 7, "laconvencion"]);
  // Datos: apachetas y puestos en tierra firme; cada tramo, dentro de un cañón; saltos posibles.
  assert.equal(g("piles.every(x=>!overGap(x,28)) && enemies.every(e=>shoreX(e.home,e.w)===e.home || Math.abs(shoreX(e.home,e.w)-e.home)<9)"), true);
  assert.equal(g("platforms.filter(p=>p.rope).every(p=>overGap(p.x,p.w))"), true);
  for (const { x, w } of JG("gaps")) {
    let from = x;
    for (const p of JG(`platforms.filter(p=>p.rope && p.x>${x} && p.x<${x + w})`)) {
      assert.ok(p.x - from <= 90);
      assert.ok(p.x + p.w - from >= 188, "un salto a fondo no se pasa del tramo en " + p.x);
      from = p.x + p.w;
    }
    assert.ok(x + w - from <= 150, "último salto");
  }
  // Un tramo baja con el peso, lleva consigo al héroe y se recupera al soltarlo.
  const onSpan = "var S=platforms.find(p=>p.rope); player.x=S.x+60; player.y=S.y-player.h; player.vx=player.vy=0; player.ground=true; player.on=S; player.gap=overGap(player.x,player.w);";
  g(start + calm + onSpan);
  steps(30);
  assert.ok(g("S.y") > 465 && g("S.y") < 475, "cede " + g("S.y"));
  assert.equal(g("player.ground && Math.abs(player.y+player.h-S.y)<0.01"), true);
  g("keys.add('Space')"); steps(12);
  assert.ok(g("player.y+player.h") < g("S.y"), "se puede saltar desde un tramo hundido");
  g("keys.clear(); player.x=1900; player.y=GROUND-player.h; player.vy=0"); steps(60);
  assert.equal(g("S.y"), 440);
  // Quedarse quieto: el río cuesta un corazón y devuelve a la última orilla, en tierra firme.
  g(start + calm + "player.x=2020; update(1/60);" + onSpan + "player.inv=0"); steps(150);
  assert.deepEqual(JG("[player.hp, player.ground, !!overGap(player.x,player.w), state]"), [5, true, false, "playing"]);
  assert.ok(g("player.x") > 1900 && g("player.x") < 2060);
  // El rescate no protege de volver a caer: tirarse al río no da invulnerabilidad sin fin…
  const plunge = "player.y=GROUND+90-player.h; player.gap=overGap(player.x=2100,player.w); player.ground=false; player.vy=60; update(1/60);";
  g(start + calm + "player.x=2020; update(1/60); player.inv=0;" + plunge + plunge);
  assert.deepEqual(JG("[player.hp, player.swept]"), [4, true]);
  // …pero a quien acaba de recibir otro golpe la primera caída no le cuesta un segundo corazón.
  g(start + calm + "player.x=2020; update(1/60); player.inv=0; hit(player.x+50);" + plunge);
  assert.equal(g("player.hp"), 5);
  g(plunge);
  assert.equal(g("player.hp"), 4);
  // Rótulo y título del jefe no se tocan, ni ampliados como en un móvil.
  for (const k of [1, 1.35, 2.2]) {
    g(start + `var RR=[], rect0=rect; rect=(x,y,w,h,c)=>RR.push([y,h]); promptScale=${k}; tell('laconvencion_boss'); world.story.t=1; var HS=drawStory(150)`);
    assert.ok(g("HS") >= 64 * Math.min(k, 936 / g("Math.max(420, ctx.measureText(world.story.lines[0].text).width + 36)")) + 8, "escala " + k);
    g("rect=rect0; promptScale=1");
  }
  // Por debajo del borde no se vuelve andando a la orilla.
  g(start + calm + "player.inv=9; player.x=1165; player.y=GROUND-player.h+30; player.vy=0; player.ground=false; player.gap=gaps[0]; keys.add('ArrowLeft'); update(1/60); keys.clear()");
  assert.ok(g("player.x") >= 1160 && g("player.y+player.h") > 460);
  // Último corazón en el río: derrota, y se reaparece en la apacheta con los tramos en su sitio.
  g(start + calm + "player.x=1900; update(1/60);" + onSpan + "player.inv=0; player.hp=1"); steps(150);
  assert.equal(g("state"), "lost");
  g("document.querySelector('#start').onclick({})");
  assert.deepEqual(JG("[state, player.x, player.hp, S.y, world.waves.length]"), ["playing", 1900, 6, 440, 0]);
  // La llama cruza de un salto y nunca se queda sobre el vacío.
  g(start + calm + "player.x=1500; world.llama=1000; player.inv=99"); steps(20);
  assert.ok(g("llamaHop()") >= 0);
  steps(200, "player.x=1500");
  assert.ok(g("world.llama") > 1310 && g("llamaHop()") === 0);
  // Hondero: avisa, marca dónde cae la piedra; hiere si no te mueves y falla si te mueves.
  const hond = start + calm + "var O=enemies[0]; O.dead=O.gone=false; player.x=500; player.inv=0; O.x=O.home=800; O.cool=0; snapCam(); update(1/60);";
  g(hond);
  assert.deepEqual(JG("[O.type, O.anim, O.wind>0.4, shots.length]"), [5, "sling", true, 0]);
  steps(40);
  assert.equal(g("shots.filter(s=>s.lob).length"), 1);
  steps(65);
  assert.equal(g("player.hp"), 5, "quieto, la piedra lo alcanza");
  g(hond); steps(40);
  g("keys.add('ArrowLeft')"); steps(65); g("keys.clear()");
  assert.equal(g("player.hp"), 6, "basta con moverse");
  // Guardián: para la piedra de frente; no la que cae de arriba, el fuego, ni al quedar abierto.
  const guard = start + calm + "var U=enemies[1]; U.dead=U.gone=false; U.stun=0; U.face=-1; U.mode=''; U.wind=U.lunge=0; player.x=700; U.x=U.home=1000; U.cool=9; snapCam(); shots=[];";
  const throwAt = (more) => { g(guard + `var s0={x:U.x-14,y:U.y+20,vx:620,vy:0,life:1,good:true,damage:1,${more}}; shots.push(s0); update(1/60)`); return g("U.hp"); };
  assert.equal(throwAt(""), 3);
  assert.match(g("world.tip.text"), /rodela/);
  assert.equal(throwAt("arc:true"), 2);
  assert.ok(throwAt("fire:true") <= 2);
  g(guard + "U.mode='open'; U.rest=1; shots.push({x:U.x-14,y:U.y+20,vx:620,vy:0,life:1,good:true,damage:1}); update(1/60)");
  assert.equal(g("U.hp"), 2, "tras atacar queda descubierto");
  g(guard + "U.cool=0; player.x=U.x-60; player.inv=0; update(1/60)");
  assert.ok(g("U.wind") >= 0.4, "la lanzada se anuncia");
  // Al perder no salen volando: dejan las armas y se marchan por tierra.
  g(guard + "damageEnemy(U,9,620,U.x,U.y)");
  assert.deepEqual(JG("[U.dead, U.anim, U.gone]"), [true, "yield", false]);
  steps(110);
  assert.equal(g("U.gone && U.y===GROUND-U.h"), true);
  // Capitana: las ondas del puente se anuncian, hieren en el suelo y se saltan.
  const cap = start + calm + "var C=enemies.find(isBoss); world.cpPile=ARENA_PILE; world.checkpoint=piles[ARENA_PILE]; world.bossTold=true; world.spitRescueUsed=true; player.x=5600; player.inv=0; C.x=5900; C.cool=0; snapCam(); update(1/60);";
  g(cap);
  assert.equal(JG("capitanaTelegraph(C)").kind, "raise");
  assert.ok(g("C.wind") >= 0.7);
  for (let i = 0; i < 60 && !g("world.waves.length"); i++) steps(1);
  assert.equal(g("world.waves.length"), 2);
  assert.ok(g("deckLift(world.waves[0].x)") > 10);
  steps(70, "C.cool=9; player.vx=0");
  assert.equal(g("player.hp"), 5, "la onda alcanza a quien pisa el tablero");
  g(cap);
  for (let i = 0; i < 60 && !g("world.waves.length"); i++) steps(1);
  for (let i = 0; i < 90; i++) {
    g("if (world.waves.some(w=>w.v<0 && w.x-player.x<110 && w.x>player.x)) keys.add('Space'); else if (player.vy>0) keys.delete('Space'); C.cool=9; C.x=5900; update(1/60)");
  }
  assert.equal(g("player.hp"), 6, "la onda se salta");
  g("keys.clear()");
  // Segundo ataque: tres piedras por alto; en la roca (sin tablero) solo piedras.
  g(cap + "C.mode=''; C.shotN=1; C.cool=0; C.wind=0; update(1/60)");
  assert.deepEqual(JG("[C.mode, C.left]"), ["sling", 3]);
  g(cap + "C.mode=''; C.shotN=0; C.cool=0; C.wind=0; player.x=5330; C.x=5700; snapCam(); update(1/60)");
  assert.equal(g("C.mode"), "sling");
  g(cap + "C.mode=''; C.wind=0; player.x=C.x-80; update(1/60)");
  assert.equal(JG("capitanaTelegraph(C)").kind, "thrust");
  // Media vida: habla Illari una sola vez y las ondas van de dos en dos.
  g(cap + "damageEnemy(C, C.max/2, 0, C.x, C.y)");
  assert.deepEqual(JG("[C.halved, world.story.lines[0].who, C.mode]"), [true, "ILLARI, GUARDIANA DEL AGUA", "recover"]);
  g("world.story=null; damageEnemy(C,1,0,C.x,C.y)");
  assert.equal(g("world.story"), null);
  g("C.mode=''; C.wind=0; C.cool=0; C.shotN=0; player.inv=99; update(1/60)");
  let sentWaves = 0;
  for (let i = 0, n = 0; i < 170; i++) { steps(1, "C.cool=9; player.x=5600"); const m = g("C.anim==='plant' && C.animT===0 ? 1 : 0"); sentWaves += m && !n; n = m; }
  assert.equal(sentWaves, 2);
  // Aturdirla corta el ataque en curso.
  g(cap + "C.mode='raise'; C.wind=0.3; C.stun=0.5; update(1/60)"); steps(40);
  assert.equal(g("world.waves.length"), 0);
  // Derrota del héroe ante ella: reaparece en la roca y ella recupera hasta el 60 %.
  g(cap + "C.hp=5; world.waves.push({x:6000,v:1}); player.hp=1; player.inv=0; hit(); update(.001)");
  assert.equal(g("state"), "lost");
  g("respawn()");
  assert.deepEqual(JG("[player.x, C.hp, C.x, world.waves.length]"), [5230, Math.ceil(48 * 0.6), 6050, 0]);
  // Final: baja la lanza, se marcha andando, la gente cruza y no hay resultados para la API.
  g(cap + "C.hp=1; var CX=C.x; damageEnemy(C,1,300,C.x,C.y)");
  for (let i = 0; i < 60; i++) g("update(1/60); draw()");
  assert.equal(g("C.anim"), "yield");
  g(OUTRO_RUN);
  assert.deepEqual(JG("[state, C.anim, C.x<CX, world.outro.people.length]"), ["won", "leave", true, 4]);
  assert.equal(api, 0);
  assert.equal(g("document.querySelector('#title').textContent"), "¡La gente cruzó!");
  assert.match(g("document.querySelector('#message').textContent"), /tercera cuerda/);
  // Sin arte también se dibuja, con marcas, ondas y avisos.
  g(cap + "world.waves.push({x:5700,v:1}); lob(C,5650,GROUND); C.mode='raise'; C.wind=.4; draw(); C.mode='thrust'; draw()");
}
console.log("OK: etapa III (La Convención): cañones, sogas, honderos, guardianes, capitana y final.");
// Recorrido completo de la etapa III con eventos de teclado: nada mueve al héroe salvo las teclas.
for (const d of ["chasqui", "inka", "pachacutec"]) {
  const g = makeGame();
  g(fs.readFileSync("tests/bot-convencion.js", "utf8"));
  g(`difficultyId='${d}'; curStage=2; reset()`);
  const held = new Set();
  const release = (keep = []) => { for (const k of [...held]) if (!keep.includes(k)) { g.fire("keyup", { code: k }); held.delete(k); } };
  let frames = 0, deaths = 0, prev = g("player.x"), sweeps = 0;
  const piles = new Set(), spans = new Set();
  while (g("state") !== "won" && frames++ < 60 * 240 && deaths < 6) {
    if (g("state") === "lost") {
      deaths++;
      release();
      g("document.querySelector('#start').onclick({})");
      prev = g("player.x");
      continue;
    }
    const keys = g("botKeys()");
    release([...keys]);
    for (const k of keys) if (!held.has(k)) { g.fire("keydown", { code: k }); held.add(k); }
    g("update(1/60)");
    const [x, cp, span, swept] = JSON.parse(g("JSON.stringify([player.x, world.cpPile, player.on && player.on.rope ? player.on.x : 0, player.inv > 1.45 && player.vx === 0 && player.kb === 0])"));
    if (Math.abs(x - prev) > 12) { assert.ok(swept, "salto de posición en x=" + prev); sweeps++; }
    prev = x;
    piles.add(cp);
    if (span) spans.add(span);
  }
  assert.equal(g("state"), "won", d + ": termina la etapa");
  assert.ok([1, 2, 3, 4, 5, 6].every((i) => piles.has(i)), d + ": pasa por todas las apachetas (la 0 queda detrás de la salida)");
  assert.ok(spans.size >= 5, d + ": pisa los tramos de soga (" + spans.size + ")");
  console.log(`OK: recorrido con teclas de la etapa III en ${d}: ${Math.round(g("world.time"))} s, ${deaths} derrotas, ${sweeps} caídas al río.`);
}
// Arte de la etapa III: sprites, fondo propio y puente.
{
  const ctx = { console, Math };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  vm.runInContext(fs.readFileSync("art/background.js", "utf8"), ctx);
  const S = ctx.ChankasSprites, L = S.list();
  assert.deepEqual([5, 6, 7].map((type) => S.kindFor({ type })), ["hondero", "guardian", "capitana"]);
  for (const k of ["hondero", "guardian", "capitana", "gente"])
    for (const a in L[k].anims)
      for (let i = 0; i < L[k].anims[a].frames; i++) {
        const gr = S._grid(k, a, i);
        assert.deepEqual([gr.w, gr.h], [128, 104]);
        assert.ok(gr.bbox().y1 >= 98, k + " " + a + " pisa el suelo");
      }
  // Todas las animaciones que pide el motor existen.
  for (const [k, list] of Object.entries({
    hondero: "idle walk sling throw stunned spat yield leave", guardian: "idle walk wind thrust open stunned spat yield leave",
    capitana: "idle walk sling throw raise plant thrust hurt spat yield leave",
    gente: "illari_idle illari_walk anciano_idle anciano_walk madre_idle madre_walk joven_walk",
  })) for (const a of list.split(" ")) assert.ok(L[k].anims[a], k + "." + a);
  const B = ctx.ChankasBackground, bg = B.prepare({ width: 960, height: 540, levelLength: 6500, stage: "laconvencion" });
  assert.deepEqual([bg.stage, bg.falls.length, bg.incas.length, bg.banners.length], ["laconvencion", 3, 1, 1]);
  const c = fakeCtx(), span = { x: 40, y: 450, w: 110 };
  B.drawGorge(c, 0, 440, 200, 100, 0, 1);
  B.drawRopeBridge(c, { x: 0, w: 200 }, [span], 440, 0);
  B.drawDeck(c, 200, 440, 700, 100, 0, 1, () => 5);
  B.drawForeground(c, 0, 1, { width: 960, height: 540, stage: "laconvencion" });
}
console.log("OK: arte de La Convención (sprites, fondo, cañones y puente de sogas).");
// Etapa IV, Vilcabamba: casas que arden, antorcheros que van a por ellas, ojeadores en las matas y
// un artillero que acaba dejando el cañón en el barro.
{
  let api = 0;
  const count = () => { api++; };
  const g = makeGame({ ChankasCompetition: { getDifficulty: () => "inka", begin: count, finish: count, reset() {}, sync() {} } });
  const JG = (c) => JSON.parse(g("JSON.stringify(" + c + ")"));
  const steps = (n, extra = "") => g(`for (let i=0;i<${n} && state==='playing';i++) { ${extra}; update(1/60); }`);
  const start = "curStage=3; reset(); world.story=null; keys.clear();";
  const calm = "enemies.forEach(e=>{ if (!isBoss(e)) e.dead=e.gone=true; });";
  g(start);
  assert.deepEqual(JG("[STAGE_CONFIG.id, END, STAGE_CONFIG.ranked, enemies.find(isBoss).type, BG_OPTS.stage, world.houses.length]"), ["vilcabamba", 5900, false, 10, "vilcabamba", 4]);
  assert.ok(g("GROUND - HOUSE.y") < 100, "al techo se llega de un salto");
  // Llegar a la primera casa: ya arde un poco. Desde el suelo, un salto normal alcanza el techo.
  const at = (i) => start + calm + `player.x=world.houses[${i}].x+80; snapCam(); var Hh=world.houses[${i}]; Hh.raid=[[999,1,8]]; Hh.called=false; player.inv=99;`;
  g(at(0) + "update(1/60)");
  assert.deepEqual(JG("[Hh.state, Hh.fire>0.3, /techo/.test(world.tip.text)]"), ["raid", true, true]);
  g("keys.add('Space')"); steps(60); g("keys.clear()");
  assert.equal(g("player.on===Hh.roof"), true, "pisa el techo");
  // Pisarlo lo apaga; sin nadie encima, crece hasta quemar la casa.
  steps(90);
  assert.equal(g("Hh.fire"), 0);
  g(at(1) + "update(1/60); Hh.fire=.2"); steps(60);
  assert.ok(g("Hh.fire") > 0.2 && g("Hh.fire") < 0.25);
  g("Hh.fire=.999"); steps(10);
  assert.deepEqual(JG("[Hh.state, Hh.roof.y, state, Hh.fire]"), ["lost", 396, "playing", 0]);
  // La llama apaga con un escupitajo si no hay soldados encima.
  g(at(1) + "update(1/60); Hh.fire=.4; world.llama=player.x-90; world.spit=3; keys.add('KeyH')"); steps(80); g("keys.clear()");
  assert.equal(g("Hh.fire"), 0, "escupitajo al techo");
  // Asalto rechazado: la casa queda a salvo una vez, con quipu y un corazón (sin pasar del máximo).
  for (const [hp, after] of [[4, 5], [6, 6]]) {
    g(start + calm + `player.x=world.houses[1].x; snapCam(); player.hp=${hp}; player.inv=99; update(1/60); var Hh=world.houses[1], S0=score; Hh.raid.forEach((_,i)=>Hh.down[i]=true); update(1/60); update(1/60)`);
    assert.deepEqual(JG("[Hh.state, score-S0, player.hp]"), ["safe", 150, after]);
  }
  assert.equal(g("world.story.lines===STORY.vilcabamba_mid"), true, "Manco y Anku hablan tras la segunda casa");
  // Antorchero: entra desde fuera de la pantalla, avisa, tira al techo; una piedra derriba la antorcha.
  const torch = start + calm + "player.x=2100; player.inv=99; snapCam(); update(1/60); var Hh=world.houses[1]; Hh.raid=[[999,1,8]]; enemies=enemies.filter(e=>!e.raid); var T=newEnemy(2700,8,0); T.raid={h:1,i:0}; enemies.push(T);";
  g(torch);
  let warned = 0;
  for (let i = 0; i < 260 && !g("shots.some(s=>s.torch)"); i++) { steps(1); warned += g("T.wind>0") ? 1 : 0; }
  assert.ok(warned >= 40, "aviso antes de tirar: " + warned);
  g("var Q=shots.find(s=>s.torch); T.cool=99"); steps(100, "T.cool=99");
  assert.ok(g("Hh.fire") >= 0.2);
  g(torch); for (let i = 0; i < 260 && !g("shots.some(s=>s.torch)"); i++) steps(1);
  g("T.cool=99; var Q=shots.find(s=>s.torch); shots.push({x:Q.x,y:Q.y,vx:0,vy:0,life:1,good:true,damage:1}); update(1/60)"); steps(100, "T.cool=99");
  assert.equal(g("Hh.fire"), 0, "antorcha derribada");
  // Nadie del asalto se queda esperando fuera de la pantalla.
  g(start + calm + "player.x=world.houses[1].x+90; player.inv=99; snapCam(); update(1/60); world.houses[1].t=20; update(1/60)"); steps(260, "player.inv=99");
  assert.ok(g("enemies.filter(e=>e.raid&&!e.dead).length") >= 5);
  assert.equal(g("enemies.filter(e=>e.raid&&e.raid.h===1&&!e.dead).every(e=>Math.abs(e.x-player.x)<470)"), true);
  // Dos casas quemadas: cae el refugio, sin morir. Se vuelve a la apacheta con la última intacta y
  // sin los asaltantes ya vencidos.
  g(start + calm + "world.cpPile=2; world.checkpoint=piles[2]; world.houses[0].state='lost'; player.x=2400; player.inv=99; update(1/60); var Hh=world.houses[1]; Hh.down[0]=true; Hh.fire=.9999"); steps(10);
  assert.deepEqual(JG("[state, player.hp]"), ["lost", 6]);
  assert.equal(g("document.querySelector('#title').textContent"), "El refugio arde");
  g("document.querySelector('#start').onclick({})");
  assert.deepEqual(JG("[state, player.x, Hh.fire, Hh.roof.y, Hh.down[0], world.houses[0].state, enemies.filter(e=>e.raid&&!e.dead).length]"), ["playing", 2060, 0, 346, true, "lost", 0]);
  // Una apacheta más adelantada no vale mientras arde una casa anterior.
  g(start + calm + "player.x=1000; update(1/60); player.inv=99; player.x=piles[2]; player.y=GROUND-player.h; update(1/60)");
  assert.ok(g("world.cpPile") < 2);
  // Ojeador: escondido no hiere; sacude la mata, salta, y descubierto por una piedra sale corriendo.
  const scout = start + calm + "var O=enemies[0]; O.dead=O.gone=false; O.cool=0; player.inv=0;";
  g(scout + "O.cool=9; player.x=O.x; update(1/60)");
  assert.deepEqual(JG("[O.type, scoutHidden(O), player.hp]"), [9, true, 6]);
  g(scout + "player.x=O.x-120; snapCam(); update(1/60)");
  assert.deepEqual(JG("[O.mode, O.wind>=0.5]"), ["rustle", true]);
  steps(40);
  assert.equal(g("O.air && !scoutHidden(O)"), true);
  steps(240);
  assert.equal(g("O.y"), g("GROUND-O.h"));
  assert.ok(g("player.hp") < 6, "quieto, el salto lo alcanza");
  g(scout + "O.cool=9; player.x=O.x-250; snapCam(); update(1/60); damageEnemy(O,1,300,O.x,O.y); O.stun=0; update(1/60); update(1/60)");
  assert.equal(g("O.mode"), "run");
  // Artillero: bala rasa que se salta, ollas por alto (la primera a la casa) y empujón de cerca.
  const art = start + calm + "var A=enemies.find(isBoss); world.cpPile=ARENA_PILE; world.checkpoint=piles[ARENA_PILE]; world.bossTold=true; world.spitRescueUsed=true; player.x=5200; player.inv=0; A.x=5500; A.cool=0; A.face=-1; snapCam(); update(1/60);";
  g(art);
  assert.equal(JG("artilleroTelegraph(A)").kind, "aim");
  assert.ok(g("A.wind") >= 0.7);
  const ballRun = (jump) => { g(art); for (let i = 0; i < 130; i++) { g(`A.cool=9; ${jump ? "if (shots.some(s=>s.ball && s.x-player.x<115 && s.x>player.x)) keys.add('Space'); else if (player.vy>0) keys.delete('Space');" : ""} update(1/60)`); } g("keys.clear()"); return g("player.hp"); };
  assert.equal(ballRun(false), 5);
  assert.equal(ballRun(true), 6, "la bala se salta");
  g(art + "A.mode=''; A.wind=0; A.shotN=1; A.cool=0; update(1/60)");
  assert.deepEqual(JG("[A.mode, A.left]"), ["mortar", 3]);
  steps(60);
  assert.equal(g("shots.some(s=>s.torch && s.house===world.houses[3])"), true, "la primera olla va a la casa");
  g(art + "A.mode=''; A.wind=0; player.x=A.x-60; update(1/60)");
  assert.equal(JG("artilleroTelegraph(A)").kind, "shove");
  // Brasas en el suelo: queman a quien se queda y se apagan solas.
  g(art + "A.cool=99; A.mode='recover'; A.wind=99; world.embers.push({x:player.x+15,t:1}); update(1/60)");
  assert.equal(g("player.hp"), 5);
  steps(70);
  assert.equal(g("world.embers.length"), 0);
  // Media vida: llama antorchas a la última casa, una sola vez.
  g(art + "damageEnemy(A, A.max/2, 0, A.x, A.y)");
  assert.deepEqual(JG("[A.halved, A.mode, world.houses[3].called, world.story.lines===STORY.vilcabamba_half]"), [true, "recover", true, true]);
  steps(5);
  assert.ok(g("enemies.filter(e=>e.raid&&e.raid.h===3).length") >= 1);
  // Aturdirlo corta el ataque; al caer el héroe, reaparece en la arena y el jefe recupera al 60 %.
  g(art + "A.stun=.5; update(1/60)"); steps(40);
  assert.equal(g("shots.length"), 0);
  g(art + "A.hp=5; player.hp=1; player.inv=0; hit(); update(.001)");
  assert.equal(g("state"), "lost");
  g("respawn()");
  assert.deepEqual(JG("[player.x, A.hp, A.x, world.embers.length]"), [4500, Math.ceil(44 * 0.6), 5480, 0]);
  // Final: deja el cañón, Illari ofrece quedarse y Anku elige volver. Se puede omitir.
  const last = art + "var SAID=[], say0=say; say=(e,t,s)=>{SAID.push(t);say0(e,t,s)}; A.hp=1; var AX=A.x; damageEnemy(A,1,300,A.x,A.y);";
  g(last);
  for (let i = 0; i < 730; i++) g("update(1/60); draw()");
  assert.equal(g("state"), "playing");
  assert.deepEqual(JG("[world.outro.people.length, A.x>AX, SAID.length]"), [4, true, 5]);
  assert.match(g("SAID.join('|')"), /Quédate.*Anco Huallu.*Vuelvo/);
  g("say=say0;" + OUTRO_RUN);
  assert.equal(g("state"), "won");
  assert.equal(api, 0);
  assert.equal(g("document.querySelector('#title').textContent"), "¡El refugio resiste!");
  assert.match(g("document.querySelector('#message').textContent"), /cuarta cuerda.*volver/);
  g(last + "say=say0;"); steps(90);
  g("keys.add('Enter'); update(1/60); update(1/60); keys.clear()");
  assert.equal(g("state"), "won", "Enter omite la escena");
  // Sin arte también se dibuja.
  g(art + "world.houses[3].fire=.5; world.houses[3].state='raid'; world.embers.push({x:5200,t:1}); throwTorch(A,world.houses[3]); draw(); player.x=600; snapCam(); draw()");
}
console.log("OK: etapa IV (Vilcabamba): casas y fuego, antorcheros, ojeadores, artillero y final.");
// Quien pasa corriendo sin defender las casas pierde el refugio: la mecánica no se puede ignorar.
{
  const g = makeGame();
  g("difficultyId='inka'; curStage=3; reset(); keys.add('KeyD')");
  for (let i = 0; i < 60 * 120 && g("state") === "playing"; i++) g("player.inv=9; if (player.x>4100) player.x=4100; update(1/60)");
  assert.deepEqual(JSON.parse(g("JSON.stringify([state, world.fell>=0, player.hp])")), ["lost", true, 6]);
}
// Recorrido completo de la etapa IV con eventos de teclado: nada mueve al héroe salvo las teclas.
for (const d of ["chasqui", "inka", "pachacutec"]) {
  const g = makeGame();
  g(fs.readFileSync("tests/bot-vilcabamba.js", "utf8"));
  g(`difficultyId='${d}'; curStage=3; reset()`);
  const held = new Set();
  const release = (keep = []) => { for (const k of [...held]) if (!keep.includes(k)) { g.fire("keyup", { code: k }); held.delete(k); } };
  let frames = 0, deaths = 0, prev = g("player.x"), roof = 0;
  const seen = new Set();
  while (g("state") !== "won" && frames++ < 60 * 240 && deaths < 6) {
    if (g("state") === "lost") {
      deaths++;
      release();
      g("document.querySelector('#start').onclick({})");
      prev = g("player.x");
      continue;
    }
    const keys = g("world.outro ? [] : botKeys()");
    release([...keys]);
    for (const k of keys) if (!held.has(k)) { g.fire("keydown", { code: k }); held.add(k); }
    g("update(1/60)");
    const [x, cp, on] = JSON.parse(g("JSON.stringify([player.x, world.cpPile, !!player.on && player.on.house!=null])"));
    assert.ok(Math.abs(x - prev) <= 12, "salto de posición en x=" + prev);
    prev = x;
    seen.add(cp);
    roof += on ? 1 / 60 : 0;
  }
  assert.equal(g("state"), "won", d + ": termina la etapa");
  assert.ok([1, 2, 3, 4].every((i) => seen.has(i)), d + ": pasa por todas las apachetas (la 0 queda detrás de la salida)");
  assert.ok(roof > 0.5, d + ": apaga fuego desde un techo");
  console.log(`OK: recorrido con teclas de la etapa IV en ${d}: ${Math.round(g("world.time"))} s, ${deaths} derrotas, ${g("world.houses.filter(h=>h.state==='safe').length")} de 4 casas a salvo.`);
}
// Arte de la etapa IV: sprites, fondo, casas y fuego.
{
  const ctx = { console, Math, document: fakeCanvasDoc() };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  vm.runInContext(fs.readFileSync("art/background.js", "utf8"), ctx);
  const S = ctx.ChankasSprites, L = S.list();
  assert.deepEqual([8, 9, 10].map((type) => S.kindFor({ type })), ["antorchero", "ojeador", "artillero"]);
  for (const [k, list] of Object.entries({
    antorchero: "idle walk raise throw stunned spat hit", ojeador: "idle run leap stunned spat hit", mata: "idle eyes shake",
    artillero: "idle walk aim fire raise reload shove hurt spat yield leave", falconete: "idle fire up upfire sunk",
  })) for (const a of list.split(" ")) {
    assert.ok(L[k].anims[a], k + "." + a);
    for (let i = 0; i < L[k].anims[a].frames; i++) {
      const gr = S._grid(k, a, i);
      if (a !== "leap" && a !== "hit") assert.ok(gr.bbox().y1 >= gr.h - 7, `${k} ${a} pisa el suelo (${gr.bbox().y1} de ${gr.h})`);
    }
  }
  const B = ctx.ChankasBackground, bg = B.prepare({ width: 960, height: 540, levelLength: 5900, stage: "vilcabamba" });
  assert.deepEqual([bg.stage, bg.falls.length, bg.incas.length, bg.banners.length], ["vilcabamba", 0, 1, 1]);
  const c = fakeCtx();
  B.drawHouse(c, 40, 346, 190, 94, 0, false, 0);
  B.drawHouse(c, 40, 346, 190, 94, 0, true, 0);
  B.drawFire(c, 40, 346, 190, 0.6, 1, false);
  B.drawForeground(c, 0, 1, { width: 960, height: 540, stage: "vilcabamba" });
}
console.log("OK: arte de Vilcabamba (sprites, fondo, casas y fuego).");
// ---------------------------------------------------------------------------
// Etapa V, El Callao: fogatas, almenaras, estacadas, aguadores, toneleros, armador y final.
{
  const g = makeGame(), JG = (c) => JSON.parse(g(`JSON.stringify(${c})`));
  const steps = (n, code = "") => { for (let i = 0; i < n; i++) g(code + ";update(1/60)"); };
  const start = "difficultyId='inka'; curStage=4; reset(); keys.clear(); world.story=null; world.intro=0;";
  const calm = "enemies.forEach(e=>{ if (!isBoss(e)) { e.dead=e.gone=true; } });";
  const stone = "shots.push({x:player.x+40,y:player.y+23,vx:620,vy:0,life:1.4,good:true,damage:1});";
  g(start);
  assert.deepEqual(JG("[STAGE_CONFIG.ranked, END, world.fires.length, world.signals.length, world.ships.length, enemies.filter(isBoss).length]"), [false, 7500, 5, 3, 2, 1]);
  assert.equal(g("Object.values(STORY).flat().every(l=>l.text.length<=95)"), true);
  // La estacada para al héroe y a las piedras hasta que arde su almenara.
  g(start + calm + "player.x=2000; keys.add('KeyD')"); steps(60);
  assert.equal(g("player.x"), g("world.signals[0].gate-player.w-4"));
  g("keys.clear();" + stone); steps(20);
  assert.equal(g("shots.length"), 0, "la piedra no pasa la estacada");
  // Una piedra normal que cruza la fogata se enciende y prende la almenara; sin fuego, no.
  for (const [out, lit] of [[0, true], [9, false]]) {
    g(start + calm + `player.x=1390; update(1/60); world.fires[0].out=${out};` + stone); steps(60);
    assert.equal(g("world.signals[0].lit"), lit);
  }
  g(start + calm + "player.x=1390; update(1/60);" + stone); steps(150);
  assert.deepEqual(JG("[world.signals[0].open, rightWall()]"), [1, g("world.signals[1].gate-player.w-4")]);
  assert.equal(g("player.fire"), 6, "cada almenara da una piedra de fuego");
  // Las tres se pueden encender desde donde se juega: a ras, sobre el muro y con la cabria abajo.
  g(start + calm + "player.x=3130; player.y=350-player.h; player.vy=0; player.on=platforms.find(p=>p.x===3050); snapCam();" + stone); steps(60);
  assert.equal(g("world.signals[1].lit"), true, "segunda almenara");
  g(start + calm + "world.signals.forEach(q=>{if(q.i<2){q.lit=true;q.open=1}}); player.x=5110; snapCam(); world.time=0;" + stone); steps(60);
  assert.equal(g("world.signals[2].lit"), true, "tercera almenara");
  // Se conserva al caer: almenaras y estacadas siguen abiertas; toneles y refuerzos se van.
  g("world.barrels.push({x:9,y:412,w:28,h:28,v:0,t:0}); crewman(1); player.hp=1; player.inv=0; hit(0); update(.001)");
  assert.equal(g("state"), "lost");
  g("respawn()");
  assert.deepEqual(JG("[state, world.signals.every(q=>q.lit), world.barrels.length, enemies.filter(e=>e.extra).length, player.hp]"), ["playing", true, 0, 0, 6]);
  // Aguador: avisa, apaga la fogata un rato y rebrota; derribarlo antes lo evita.
  const water = start + calm + "var A=enemies.find(e=>e.type===11); A.dead=A.gone=false; A.cool=0; player.x=1300; player.inv=9; snapCam();";
  g(water);
  let warn = 0;
  for (let i = 0; i < 400 && g("world.fires[0].out") === 0; i++) { steps(1); warn += g("A.wind>0") ? 1 : 0; }
  assert.ok(warn >= 40 && g("world.fires[0].out") > 4, "aviso y agua: " + warn);
  steps(320, "A.cool=9");
  assert.equal(g("world.fires[0].out"), 0, "la fogata rebrota");
  g(water + "world.fires.forEach(f=>f.out=99); player.x=A.x-60; player.inv=0"); steps(75);
  assert.equal(g("player.hp"), 6, "el agua empuja, no hiere");
  // Tonelero: avisa, hace rodar un tonel; quieto hiere, saltando no, y con fuego vuela a los suyos.
  const cask = start + calm + "var T=enemies.find(e=>e.type===12); T.dead=T.gone=false; T.cool=0; T.x=T.home=1060; player.x=800; player.inv=0; snapCam(); update(1/60);";
  const roll = (code) => { g(cask); let w = 0; for (let i = 0; i < 190; i++) { w += g("T.wind>0") ? 1 : 0; g(`if (T.wind<=0) T.cool=9; ${code} update(1/60)`); } g("keys.clear()"); return [g("player.hp"), w]; };
  const still = roll("");
  assert.equal(still[0], 5);
  assert.ok(still[1] >= 40, "aviso del tonel");
  assert.equal(roll("if (world.barrels.some(b=>b.x-player.x<75 && b.x>player.x)) keys.add('Space'); else keys.delete('Space');")[0], 6, "el tonel se salta");
  g(cask + "T.cool=9; T.wind=0; world.barrels=[{x:T.x-20,y:412,w:28,h:28,v:0,t:0}]; shots.push({x:T.x-120,y:424,vx:620,vy:0,life:1,good:true,fire:true,damage:3})"); steps(20);
  assert.deepEqual(JG("[world.barrels.length, T.dead]"), [0, true]);
  // Armador: tres tramos. No baja del tramo sin quemar un galeón, y a bordo no se le alcanza.
  const boss = start + calm + "var B=enemies.find(isBoss); world.signals.forEach(q=>{q.lit=true;q.open=1}); world.cpPile=ARENA_PILE; world.checkpoint=piles[ARENA_PILE]; world.bossTold=true; world.spitRescueUsed=true; player.x=6400; player.inv=0; B.x=6640; B.cool=0; B.face=-1; snapCam(); update(1/60);";
  g(boss);
  assert.equal(JG("armadorTelegraph(B)").kind, "wind");
  assert.ok(g("B.wind") >= 0.5, "aviso de la estocada");
  const lunge = (jump) => { g(boss); for (let i = 0; i < 75; i++) g(`${jump ? "if (B.mode==='lunge' || (B.mode==='wind' && B.wind<0.05)) keys.add('Space');" : ""} update(1/60)`); g("keys.clear()"); return g("player.hp"); };
  assert.equal(lunge(false), 5);
  assert.equal(lunge(true), 6, "la estocada se salta");
  g(boss + "damageEnemy(B,999,0,B.x,B.y)");
  assert.equal(g("B.hp"), 48, "el primer tramo no se salta");
  steps(1);
  assert.deepEqual(JG("[B.mode, world.fires[4].out>0, world.story.lines===STORY.callao_ship0]"), ["aboard", true, true]);
  g("damageEnemy(B,5,0,B.x,B.y)");
  assert.equal(g("B.hp"), 48);
  steps(170, "player.inv=9");
  assert.equal(g("shots.some(s=>s.ball&&s.lob)"), true, "andanada");
  // Sin piedras a bordo: los aliados pasan una manta, nunca se atasca.
  g("player.ammo=0; world.arenaReloads=0; world.loads=0; shots=[]; update(1/60)");
  assert.ok(g("player.ammo") > 0);
  // Se quema con piedras a través de la fogata: tres para el primero, cuatro para el segundo.
  const shipShots = () => { let n = 0; for (; n < 9 && g("B.mode") === "aboard"; n++) { g("world.fires[4].out=0; player.x=6460; player.y=GROUND-player.h; player.vy=0; player.kb=0; player.inv=9; enemies.forEach(e=>{if(e.extra)e.dead=true}); shots=[]; snapCam();" + stone); steps(60, "player.inv=9"); } return n; };
  assert.equal(shipShots(), 3);
  assert.deepEqual(JG("[shipsBurnt(), B.mode, B.y+B.h]"), [1, "recover", 440]);
  // Caer en el segundo tramo: el galeón quemado sigue quemado y el jefe no recupera el primer tramo.
  g("player.hp=1; player.inv=0; world.outro=null; hit(0); update(.001); respawn()");
  assert.deepEqual(JG("[player.x, shipsBurnt(), B.hp, B.mode]"), [6000, 1, 48, ""]);
  g("player.x=6400; world.story=null; damageEnemy(B,999,0,B.x,B.y); update(1/60)");
  assert.deepEqual(JG("[B.hp, B.mode]"), [24, "aboard"]);
  // Caer mientras está a bordo tampoco lo atasca: vuelve a subir y el galeón sigue pendiente.
  g("player.hp=1; player.inv=0; hit(0); update(.001); respawn(); player.inv=9; update(1/60)");
  assert.ok(g("B.hp") >= 24);
  g("player.x=6400; world.story=null; damageEnemy(B,999,0,B.x,B.y); update(1/60)");
  assert.equal(g("B.mode"), "aboard");
  assert.equal(shipShots(), 4);
  g("damageEnemy(B,999,300,B.x,B.y)");
  assert.equal(g("!!world.outro"), true);
  // Final: escena, quipu, créditos y tarjeta. Nada promete otra etapa.
  const last = boss + "world.ships.forEach(q=>q.burn=1); var SAID=[], say0=say; say=(e,t,s)=>{SAID.push(t);say0(e,t,s)}; B.hp=1; damageEnemy(B,1,300,B.x,B.y);";
  g(last);
  let n = 0;
  for (; g("state") === "playing" && n < 2400; n++) g("update(1/60); draw(); if (inFinale() && state==='playing') var SEEN=uiView().scene");
  g("say=say0");
  assert.deepEqual([g("state"), g("SEEN"), g("uiView().scene")], ["won", "finale", ""]);
  assert.ok(n / 60 > 30 && n / 60 < 40, "duración " + n / 60);
  assert.match(g("SAID.join('|')"), /Rivales ayer.*Aliados hoy.*Sin amo.*Andahuaylas.*Cuesta arriba/);
  assert.equal(g("document.querySelector('#title').textContent"), "¡Campaña completa!");
  assert.doesNotMatch(g("document.querySelector('#message').textContent"), /próxim|siguiente/i);
  assert.match(g("[drawFinale, CREDITS].map(String).join(' ')"), /nunca ocurrieron/);
  // Cada pulsación de Enter (o toque) pasa una sola parte; mantenerlo no se come el final.
  g(last + "say=say0"); steps(100);
  g("keys.add('Enter')"); steps(30);
  assert.deepEqual(JG("[state, world.outro.t<20]"), ["playing", true]);
  const press = () => { g("keys.clear(); update(1/60); keys.add('Enter'); update(1/60); keys.clear()"); };
  press();
  assert.deepEqual(JG("[state, world.outro.t>=28]"), ["playing", true]);
  press(); steps(2);
  assert.equal(g("state"), "won");
  // Sin arte también se dibuja, y no deja nada encendido en las demás etapas.
  g(boss + "world.ships[0].burn=.5; rollBarrel(B,200); draw(); player.x=1400; snapCam(); draw()");
  g("curStage=0; reset(); update(1/60)");
  assert.deepEqual(JG("[world.fires.length, rightWall()===END-40, inFinale()]"), [0, true, false]);
}
console.log("OK: etapa V (El Callao): fogatas, almenaras, aguadores, toneles, armador en tres tramos y final.");
// Recorridos con eventos de teclado: nada mueve al héroe salvo las teclas.
function playWithKeys(g, label, maxSeconds = 300, maxDeaths = 6) {
  const held = new Set();
  const release = (keep = []) => { for (const k of [...held]) if (!keep.includes(k)) { g.fire("keyup", { code: k }); held.delete(k); } };
  let frames = 0, deaths = 0, prev = g("player.x");
  while (g("state") !== "won" && frames++ < 60 * maxSeconds && deaths < maxDeaths) {
    if (g("state") === "lost") {
      deaths++;
      release();
      g("document.querySelector('#start').onclick({})");
      prev = g("player.x");
      continue;
    }
    const keys = [...g("world.outro ? [] : botKeys()")];
    release(keys);
    for (const k of keys) if (!held.has(k)) { g.fire("keydown", { code: k }); held.add(k); }
    g("update(1/60)");
    const x = g("player.x");
    assert.ok(Math.abs(x - prev) <= 12, label + ": salto de posición en x=" + prev);
    prev = x;
  }
  release();
  assert.equal(g("state"), "won", `${label}: no termina (x=${Math.round(g("player.x"))}, ${deaths} derrotas)`);
  return deaths;
}
for (const d of ["chasqui", "inka", "pachacutec"]) {
  const g = makeGame();
  g(fs.readFileSync("tests/bot-callao.js", "utf8"));
  g(`difficultyId='${d}'; curStage=4; reset()`);
  const deaths = playWithKeys(g, "V " + d);
  assert.deepEqual(JSON.parse(g("JSON.stringify([world.signals.every(s=>s.lit), shipsBurnt()])")), [true, 2]);
  console.log(`OK: recorrido con teclas de la etapa V en ${d}: ${Math.round(g("world.time"))} s, ${deaths} derrotas.`);
}
// Campaña entera desde una partida nueva: I a V en orden, con teclas, recargando la página entre
// etapas. Solo se conserva lo guardado en localStorage.
{
  const store = memStorage(), bots = ["callao", "callao", "convencion", "vilcabamba", "callao"], log = [];
  const open = () => { const g = makeGame({ ChankasMap: MAPSTUB, localStorage: store }); g("openMap()"); return g; };
  for (let i = 0; i < 5; i++) {
    const g = open();
    assert.deepEqual(JSON.parse(g("JSON.stringify([loadProgress(), mapS.selected, [0,1,2,3,4].filter(stagePlayable).length])")), [i, i, i + 1]);
    if (i < 4) assert.equal(g(`playStage(${i + 1})`), false, "la siguiente sigue cerrada");
    g(fs.readFileSync(`tests/bot-${bots[i]}.js`, "utf8"));
    g(`playStage(${i})`);
    log.push(playWithKeys(g, "campaña, etapa " + (i + 1)));
    g("openMap(true)");
  }
  const g = open();
  assert.deepEqual(JSON.parse(g("JSON.stringify([loadProgress(), mapPanelView().rows.every(r=>r.status==='completed')])")), [5, true]);
  console.log(`OK: campaña completa I-V con teclas desde cero y con recargas (derrotas por etapa: ${log.join(", ")}).`);
}
// Arte de la etapa V.
{
  const ctx = { console, Math, document: fakeCanvasDoc() };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  vm.runInContext(fs.readFileSync("art/background.js", "utf8"), ctx);
  const S = ctx.ChankasSprites, L = S.list();
  assert.deepEqual([11, 12, 13].map((type) => S.kindFor({ type })), ["aguador", "tonelero", "armador"]);
  for (const [k, list] of Object.entries({
    aguador: "idle walk raise throw stunned spat hit", tonelero: "idle walk raise throw stunned spat hit",
    armador: "idle walk wind lunge whistle raise throw hurt spat yield leave", anton: "idle walk", tonel: "roll", fogata: "idle", cesta: "idle",
  })) for (const a of list.split(" ")) assert.ok(L[k].anims[a], k + "." + a);
  const B = ctx.ChankasBackground, bg = B.prepare({ width: 960, height: 540, levelLength: 7500, stage: "callao" });
  assert.deepEqual([bg.stage, bg.falls.length, bg.incas.length, bg.banners.length], ["callao", 0, 1, 1]);
  const c = fakeCtx();
  for (const burnt of [false, true]) B.drawShip(c, 40, 220, 266, 250, 0, burnt, 0);
  B.drawPalisade(c, 40, 290, 36, 150);
  B.drawForeground(c, 0, 1, { width: 960, height: 540, stage: "callao" });
}
console.log("OK: arte de El Callao (sprites, mar, galeones y estacada).");
// Con sprites, cada etapa se dibuja entera y también su escena final, fotograma a fotograma: un fallo
// ahí detendría el bucle y la victoria no llegaría nunca. Todo lo que se pide dibujar existe.
{
  const ctx = { console, Math };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(fs.readFileSync("art/sprites.js", "utf8"), ctx);
  const real = ctx.ChankasSprites, L = real.list(), asked = new Set();
  const stub = { ...real, draw: (c, kind, anim) => { asked.add(kind + "." + anim); return true; } };
  for (let i = 0; i < 5; i++) {
    const g = makeGame({ ChankasSprites: stub });
    g(`curStage=${i}; reset(); world.story=null; player.inv=1e9`);
    for (let x = 100; g("state") === "playing" && x < g("END") - 500; x += 60)
      g(`player.x=${x}; player.y=GROUND-player.h; player.vy=0; player.hp=6; player.inv=1e9; snapCam(); world.houses.forEach(h=>{ h.fire=Math.min(h.fire,.5); }); world.signals.forEach(q=>{ if (q.x<player.x+300) q.lit=true; if (q.gate<player.x+80) q.open=1; }); for (let k=0;k<4;k++) { update(1/60); draw(); }`);
    assert.equal(g("state"), "playing", "etapa " + (i + 1));
    g("world.story=null; var J=enemies.find(isBoss); player.x=J.x-150; J.hp=1; world.ships.forEach(q=>q.burn=1); damageEnemy(J,9,300,J.x,J.y)");
    let n = 0;
    for (; g("state") === "playing" && n < 2400; n++) g("update(1/60); draw()");
    assert.equal(g("state"), "won", `etapa ${i + 1}: la escena final termina`);
  }
  const missing = [...asked].filter((k) => { const [a, b] = k.split("."); return !(L[a] && (b === "undefined" || L[a].anims[b])); });
  assert.deepEqual(missing, [], "sprites que no existen");
}
console.log("OK: las cinco etapas y sus escenas finales se dibujan con sprites sin fallos.");
