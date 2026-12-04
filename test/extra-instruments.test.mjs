import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { coalesceVoices, INSTRUMENT_IDS, PERC_VOICES } from '../experience/client-core.mjs';
import { loadPage } from './helpers/browser-page.mjs';
import { FakeAudioContext } from './helpers/fake-audio.mjs';

const source = name => fs.readFileSync(new URL('../experience/client/' + name, import.meta.url), 'utf8');
const percussion = ['rimshot', 'clap', 'shaker', 'tom', 'woodblock'];
const added = [...percussion, 'marimba'];

/** The engine's voice table: synth functions and their durations. */
const { INSTS, INST_DUR } = loadPage(['14-pulse-audio.js']).window;

test('The engine synthesises exactly the catalogue voices, each with a duration', () => {
  assert.deepEqual(Object.keys(INSTS).sort(), [...INSTRUMENT_IDS].sort());
  assert.deepEqual(Object.keys(INST_DUR).sort(), [...INSTRUMENT_IDS].sort());
  for (const name of added) assert.ok(INSTRUMENT_IDS.includes(name), name);
});

test('Client modules keep no instrument list of their own — menus derive from the catalogue', () => {
  const handList = /['"](?:harp|bass|bell)['"]\s*,\s*['"](?:harp|bass|bell)['"]|\['harp','Harp'\]/;
  for (const name of ['14-pulse-audio.js', '15-audio-settings.js', '19-daw-builder.js']) {
    assert.doesNotMatch(source(name), handList, name + ' hand-lists instruments');
    assert.doesNotMatch(source(name), /new Set\(\['snare'/, name + ' hand-lists percussion');
  }
  assert.match(source('15-audio-settings.js'), /INSTRUMENT_OPTIONS/);
  assert.match(source('19-daw-builder.js'), /INSTRUMENT_OPTIONS/);
});

test('New percussion bursts collapse into one hit rather than pitched chords', () => {
  for (const name of percussion) {
    const voices = Array.from({ length: 8 }, () => ({ name, hz: 440, vol: 0.2, sonic: { key: 'read', fam: 'file' } }));
    const { audible } = coalesceVoices(voices);
    assert.equal(audible.length, 1, name);
    assert.equal(audible[0].name, name);
  }
});

test('All new synths schedule finite bounded voices and connect to the supplied output', () => {
  for (const name of added) {
    assert.equal(PERC_VOICES.has(name), percussion.includes(name), name + ' uses the correct signature');
    const c = new FakeAudioContext();
    const output = { connect() {} };
    if (PERC_VOICES.has(name)) INSTS[name](c, 1, 0.2, output);
    else INSTS[name](c, 1, 220, 0.2, output);
    const sources = c.nodes.filter(n => n.kind === 'oscillator' || n.kind === 'buffer-source');
    assert.ok(c.nodes.some(n => n.outputs.includes(output)), name + ' reaches output');
    assert.ok(sources.length > 0 && c.started.length === sources.length, name + ' starts every source');
    assert.ok(sources.every(n => n.stoppedAt > 1 && n.stoppedAt <= 1 + INST_DUR[name] + 1e-9),
      name + ' stops within its advertised duration');
    const automation = c.nodes.flatMap(n => [n.gain, n.frequency, n.Q].filter(Boolean).flatMap(p => p.events));
    assert.ok(automation.every(([method, value, time]) => Number.isFinite(value) && Number.isFinite(time)
      && (method !== 'exponentialRampToValueAtTime' || value > 0)), name + ' automation is finite');
  }
});
