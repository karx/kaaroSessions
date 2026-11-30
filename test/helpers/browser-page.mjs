/**
 * test/helpers/browser-page.mjs — run whole experience/client/*.js files the way
 * a built page composes them: the client-core globals, then each module in order,
 * in one shared scope. Tests drive the page only through what a page exposes
 * (window.* APIs, DOM clicks), so no test depends on a file's internal layout.
 *
 *   const page = loadPage(['14-pulse-audio.js'], { settings: { soundEnabled: true }, audio });
 *   page.window.playPulse('tool_call', { key: 'read' });
 *   page.runTimers();                      // fire queued setTimeout callbacks
 */
import fs from 'node:fs';
import vm from 'node:vm';
import * as core from '../../experience/client-core.mjs';

const source = name => fs.readFileSync(new URL(`../../experience/client/${name}`, import.meta.url), 'utf8');

/** A vm value as a plain value of this realm, so deepStrictEqual can compare it. */
export const plain = value => JSON.parse(JSON.stringify(value));

/** Minimal element: setting innerHTML replaces the children, as reparsing does in a browser. */
export class Element {
  constructor(tag, props = {}) {
    Object.assign(this, { tagName: tag, children: [], style: {}, dataset: {}, className: '', textContent: '' }, props);
    this._html = '';
    this.listeners = {};
    this.classList = {
      add: c => { this.className = `${this.className} ${c}`.trim(); },
      remove: c => { this.className = this.className.split(' ').filter(x => x !== c).join(' '); },
      toggle: (c, on) => (on ? this.classList.add(c) : this.classList.remove(c)),
    };
  }
  appendChild(child) { this.children.push(child); return child; }
  addEventListener(type, fn) { this.listeners[type] = fn; }
  querySelector() { return null; }
  querySelectorAll() { return []; }
  get innerHTML() { return this._html; }
  set innerHTML(html) {
    this._html = html;
    this.children = [];
    if (this.tagName === 'select') {
      this.value = html.match(/value="([^"]*)" selected/)?.[1] ?? html.match(/value="([^"]*)"/)?.[1];
    }
  }
  descendants() { return this.children.flatMap(child => [child, ...child.descendants()]); }
}

/**
 * A document whose getElementById knows only `ids`, and whose
 * querySelectorAll('.tab…') returns one tab per name in `tabs`.
 */
export function fakeDocument({ ids = [], tabs = [] } = {}) {
  const byId = Object.fromEntries(ids.map(id => [id, new Element('div', { id })]));
  const tabEls = tabs.map(name => new Element('button', { className: 'tab', dataset: { tab: name } }));
  return {
    body: new Element('body'),
    listeners: {},
    createElement: tag => new Element(tag),
    getElementById: id => byId[id] || null,
    querySelector: () => null,
    querySelectorAll: selector => (selector.startsWith('.tab') ? tabEls : []),
    addEventListener(type, fn) { this.listeners[type] = fn; },
    removeEventListener(type) { delete this.listeners[type]; },
    tabs: tabEls,
  };
}

/** The DAW page's document: its root, tab body and the four tabs. */
export const dawDocument = () => fakeDocument({ ids: ['daw-root', 'tab-body'], tabs: ['map', 'synth', 'sim', 'prof'] });

/**
 * @param {string[]} files  experience/client modules, in page order
 * @param {object}   opts
 * @param {Map}      [opts.storage]   localStorage contents (shared across loads to model reopening)
 * @param {object}   [opts.settings]  shorthand: saved kaaro-audio-settings
 * @param {object}   [opts.audio]     the AudioContext the page will construct
 * @param {string}   [opts.protocol]  'http:' adds the live-only wiring (sound button, SSE)
 * @param {object}   [opts.document]  defaults to an empty fakeDocument()
 * @param {object}   [opts.globals]   extra globals (e.g. EventSource)
 */
export function loadPage(files, { storage = new Map(), settings, audio, protocol = 'http:', document = fakeDocument(), globals = {} } = {}) {
  if (settings) storage.set('kaaro-audio-settings', JSON.stringify(settings));
  const timers = [];
  const window = {
    location: { protocol },
    addEventListener() {},
    AudioContext: audio ? function AudioContext() { return audio; } : undefined,
  };
  const context = vm.createContext({
    ...core,
    window, document,
    console: { ...console, log() {} }, // keep boot banners out of test output
    KAARO_TOKENS: {},
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key),
    },
    setTimeout: fn => timers.push(fn),
    clearTimeout() {},
    setInterval: () => 0,
    clearInterval() {},
    requestAnimationFrame: () => 0,
    ...globals,
  });
  for (const file of files) vm.runInContext(source(file), context, { filename: file });
  return {
    window, document, storage,
    runTimers: () => { for (const fn of timers.splice(0)) fn(); },
  };
}
