/**
 * test/live-updates.test.mjs → live SSE subscribe + live encoder
 *
 * Graph/DAW hear a pulse only when 13-live-updates.js calls playPulse.
 * thinking is on that list. unknown / silent / tool_result stay wire-only.
 * The live encoder (14-pulse-audio.js) must name a Playable Instrument for
 * thinking so startVoice does not harp.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LIVE_COGNITION_EVENTS, LIVE_PLAYPULSE_EVENTS } from '../experience/client-core.mjs';
import { loadPage, dawDocument } from './helpers/browser-page.mjs';

const liveSrc = fs.readFileSync(new URL('../experience/client/13-live-updates.js', import.meta.url), 'utf8');
const captureSrc = fs.readFileSync(new URL('../scripts/capture-live-feed.mjs', import.meta.url), 'utf8');

test('DAW subscribes to and forwards every event played by Graph exactly once', () => {
  const listeners = new Map(), played = [];
  class EventSource {
    addEventListener(event, callback) {
      assert.ok(!listeners.has(event), 'duplicate subscription: ' + event);
      listeners.set(event, callback);
    }
  }
  const { window } = loadPage(['14-pulse-audio.js', '19-daw-builder.js'], { document: dawDocument(), globals: { EventSource } });
  window.playPulse = (event, data) => played.push({ event, data });
  assert.deepEqual([...listeners.keys()].sort(), [...LIVE_PLAYPULSE_EVENTS].sort());
  for (const event of LIVE_PLAYPULSE_EVENTS) listeners.get(event)({ data: '{"slug":"test"}' });
  assert.equal(played.length, LIVE_PLAYPULSE_EVENTS.length);
  assert.ok(played.every(p => p.data.slug === 'test'));
});

test('13-live-updates — cognition loop iterates LIVE_COGNITION_EVENTS', () => {
  assert.match(liveSrc, /for \(const cogEvent of LIVE_COGNITION_EVENTS\)/);
});

test('LIVE_COGNITION_EVENTS — matches the live cognition subscribe contract', () => {
  assert.deepEqual(LIVE_COGNITION_EVENTS, [
    'turn_complete', 'input_required',
    'human_turn', 'compact', 'permission', 'mode_shift',
    'tool_error', 'api_error', 'chirp', 'attachment', 'scaffold',
    'thinking',
  ]);
});

test('LIVE_PLAYPULSE_EVENTS — thinking in, unknown/silent/tool_result out', () => {
  assert.ok(LIVE_PLAYPULSE_EVENTS.includes('thinking'));
  for (const skip of ['unknown', 'silent', 'tool_result']) {
    assert.ok(!LIVE_PLAYPULSE_EVENTS.includes(skip), skip + ' stays wire-only');
  }
});

test('14-pulse-audio — thinking has a bell fallback and Calm Groove shaker default', () => {
  const { window } = loadPage(['14-pulse-audio.js']);
  assert.equal(window.AUDIO_SETTINGS.instruments.thinking, 'shaker');
  assert.equal(window.TOOL_FAMILY.thinking, 'context');
  delete window.AUDIO_SETTINGS.instruments.thinking;
  assert.equal(window.resolveSonicForEvent('thinking', {}).instrument, 'bell');
});

test('capture-live-feed — playPulse set is LIVE_PLAYPULSE_EVENTS', () => {
  assert.match(captureSrc, /LIVE_PLAYPULSE_EVENTS/);
});

test('All Graph sounds have a visible DAW family and mixer assignment', () => {
  const { window } = loadPage(['14-pulse-audio.js']);
  for (const event of LIVE_PLAYPULSE_EVENTS) {
    const sonic = window.resolveSonicForEvent(event, { key: event === 'tool_call' ? 'read' : event });
    assert.ok(['file', 'system', 'ai', 'context'].includes(sonic.fam), event + ' needs a DAW lane');
  }
});
