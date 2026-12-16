import {readFile} from 'node:fs/promises';
import vm from 'node:vm';

const sources = await Promise.all(['gifts.js', 'gift-state.js', 'motion.js', 'app.js'].map(file => readFile(new URL('../../dist/' + file, import.meta.url), 'utf8')));
const html = await readFile(new URL('../../dist/index.html', import.meta.url), 'utf8');

// Virtual browser events/clock for lifecycle tests. This does not simulate GPU painting.
export function createApp({saved = new Map(), preview = false, blockedStorage = false, reduced = true, memory = 8, effects = '', animate} = {}) {
  const metrics = {textWrites: 0, attributeWrites: 0, transforms: 0, styleWrites: 0};
  const frames = new Map();
  const timers = new Map();
  const documentHandlers = new Map();
  const windowHandlers = new Map();
  const motionHandlers = new Map();
  let sequence = 0;
  let time = 0;
  class Element {
    constructor() {
      this.children = [];
      if (animate) this.animate = animate;
      this.handlers = new Map();
      const values = {};
      this.style = new Proxy({setProperty(key, value) { this[key] = value; }}, {
        set(target, key, value) { metrics.styleWrites++; if (key === 'transform') metrics.transforms++; values[key] = value; return true; },
        get(target, key) { return key in target ? target[key] : values[key]; }
      });
      const classes = new Set();
      this.classList = {
        add: value => classes.add(value), remove: value => classes.delete(value), contains: value => classes.has(value),
        toggle(value, force = !classes.has(value)) { if (force) classes.add(value); else classes.delete(value); }
      };
      this.disabled = false;
      this.hidden = false;
      this.open = false;
      this.value = '';
      this.html = '';
    }
    set innerHTML(value) { this.html = value; this.children = []; }
    get innerHTML() { return this.html; }
    set textContent(value) { metrics.textWrites++; this.value = value; }
    get textContent() { return this.value; }
    setAttribute() { metrics.attributeWrites++; }
    appendChild(child) { this.children.push(child); return child; }
    replaceChildren(...children) { this.children = children; this.html = ''; }
    addEventListener(name, handler) { this.handlers.set(name, handler); }
    showModal() { this.open = true; }
    close() { this.open = false; this.handlers.get('close')?.({target: this}); }
    click() { if (!this.disabled) return this.handlers.get('click')?.({}); }
  }
  const elements = new Map([...html.matchAll(/<[^>]*\bid="([^"]+)"[^>]*>/g)].map(match => { const element = new Element(); element.hidden = /\bhidden(?:\s|>|=)/.test(match[0]); return [match[1], element]; }));
  Object.assign(elements.get('meteor-sky'), {clientWidth: 1150, clientHeight: 238});
  const document = {
    hidden: false, documentElement: new Element(),
    getElementById: id => elements.get(id), createElement: () => new Element(),
    querySelectorAll: selector => selector === 'dialog' ? [elements.get('letter-dialog'), elements.get('result-dialog')] : [],
    addEventListener: (name, handler) => documentHandlers.set(name, handler), body: new Element()
  };
  const preference = {matches: reduced, addEventListener: (name, handler) => motionHandlers.set(name, handler)};
  const context = vm.createContext({
    document, matchMedia: () => preference,
    location: {search: '?' + [preview ? 'preview=1' : '', effects ? 'effects=' + effects : ''].filter(Boolean).join('&')},
    URLSearchParams, innerWidth: 1200, innerHeight: 900, performance: {now: () => time},
    navigator: {deviceMemory: memory, hardwareConcurrency: 8},
    addEventListener: (name, handler) => windowHandlers.set(name, handler),
    requestAnimationFrame: callback => { const id = ++sequence; frames.set(id, callback); return id; },
    cancelAnimationFrame: id => frames.delete(id),
    setTimeout: (callback, delay = 0) => { const id = ++sequence; timers.set(id, {callback, due: time + delay}); return id; },
    clearTimeout: id => timers.delete(id),
    localStorage: {
      getItem: key => { if (blockedStorage) throw new Error('Storage unavailable'); return saved.get(key) ?? null; },
      setItem: (key, value) => { if (blockedStorage) throw new Error('Storage unavailable'); saved.set(key, value); }
    },
    crypto: {getRandomValues: values => { values[0] = 1; return values; }}
  });
  context.window = context;
  sources.forEach(source => vm.runInContext(source, context));
  function runTimers() {
    let runs = 0;
    for (;;) {
      const next = [...timers].filter(([, timer]) => timer.due <= time).sort((a, b) => a[1].due - b[1].due)[0];
      if (!next) return;
      if (++runs > 1000) throw new Error('Timer loop did not stop');
      timers.delete(next[0]);
      next[1].callback();
    }
  }
  return {
    elements, saved, metrics, gifts: context.BIRTHDAY_GIFTS,
    get pendingFrames() { return frames.size; }, get pendingTimers() { return timers.size; },
    click: id => elements.get(id).click(),
    resetMetrics() { Object.keys(metrics).forEach(key => { metrics[key] = 0; }); },
    advance(ms) { time += ms; runTimers(); },
    frame(ms = 1000 / 60) {
      time += ms;
      const callbacks = [...frames.values()];
      frames.clear();
      callbacks.forEach(callback => callback(time));
      runTimers();
    },
    flush() {
      let runs = 0;
      while (timers.size) {
        if (++runs > 100) throw new Error('Timers did not settle');
        time = Math.max(time, Math.min(...[...timers.values()].map(timer => timer.due)));
        runTimers();
      }
    },
    hide(hidden = true) { document.hidden = hidden; documentHandlers.get('visibilitychange')?.({}); },
    resize() { windowHandlers.get('resize')?.({}); },
    pagehide() { windowHandlers.get('pagehide')?.({}); },
    pageshow() { windowHandlers.get('pageshow')?.({}); },
    reduceMotion(matches = true) { preference.matches = matches; motionHandlers.get('change')?.({matches}); }
  };
}
