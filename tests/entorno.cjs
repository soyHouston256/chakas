// Entorno simulado común a las pruebas del juego: canvas y DOM mínimos, mapa real y almacenamiento.
const fs = require("node:fs"),
  vm = require("node:vm");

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
function memStorage(init = {}) {
  const m = { ...init };
  return {
    data: m,
    getItem: (k) => (k in m ? m[k] : null),
    setItem: (k, v) => (m[k] = String(v)),
  };
}

// Carga art/<file>.js con ctx como window. Sin vm: ahí cada Math.floor pasa por el contexto simulado
// y pintar un fondo tarda diez veces más.
function loadArt(file, ctx) {
  new Function("window", "document", fs.readFileSync(`art/${file}.js`, "utf8"))(ctx, ctx.document);
}
// Juega con eventos de teclado las decisiones de un bot (tests/bot-*.js): nada mueve al héroe salvo
// las teclas. each(x, prev) mira cada fotograma y devuelve true si un salto de posición es legítimo.
function playWithKeys(g, label, { maxSeconds = 300, maxDeaths = 6, each = () => false } = {}) {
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
    if (g("talking()")) {
      // La conversación espera: soltar todo y una pulsación de Enter por frase.
      release();
      for (let i = 0; i < 15; i++) g("update(1/60)");
      g.fire("keydown", { code: "Enter" });
      g.fire("keyup", { code: "Enter" });
      continue;
    }
    const keys = [...g("world.outro ? [] : botKeys()")];
    release(keys);
    for (const k of keys) if (!held.has(k)) { g.fire("keydown", { code: k }); held.add(k); }
    g("update(1/60)");
    const x = g("player.x"), ok = each();
    if (Math.abs(x - prev) > 12 && !ok) throw new Error(label + ": salto de posición en x=" + prev);
    prev = x;
  }
  release();
  if (g("state") !== "won") throw new Error(`${label}: no termina (x=${Math.round(g("player.x"))}, ${deaths} derrotas)`);
  return deaths;
}
function newRun(stage, difficulty, bot) {
  const g = makeGame();
  g(fs.readFileSync(`${__dirname}/${bot}`, "utf8"));
  g(`difficultyId='${difficulty}'; curStage=${stage}; reset()`);
  return g;
}
const DIFFICULTIES = ["chasqui", "inka", "pachacutec"];
module.exports = { fakeCtx, makeGame, fakeCanvasDoc, realMap, memStorage, loadArt, playWithKeys, newRun, DIFFICULTIES };
