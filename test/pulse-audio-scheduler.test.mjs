/**
 * test/pulse-audio-scheduler.test.mjs → experience/client/14-pulse-audio.js beat scheduler
 *
 * The whole engine runs against a recording AudioContext whose state the test
 * controls; pulses go in through window.playPulse, voices are read back from
 * window._scheduledVoices.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, plain } from './helpers/browser-page.mjs';
import { FakeAudioContext } from './helpers/fake-audio.mjs';

function soundOn(state) {
  const audio = new FakeAudioContext({ state });
  const page = loadPage(['14-pulse-audio.js'], { settings: { soundEnabled: true }, audio });
  /** Queue pulses into one batch; flush() fires the batch timer. */
  const pulse = (event, data, times = 1) => { for (let i = 0; i < times; i++) page.window.playPulse(event, data); };
  const play = (...args) => { pulse(...args); page.runTimers(); };
  return { audio, pulse, play, flush: page.runTimers, voices: () => plain(page.window._scheduledVoices) };
}

test('Suspended AudioContext (autoplay blocked): pulses schedule no voices', () => {
  const { audio, play, voices } = soundOn('suspended');
  play('tool_call', { key: 'read' }, 20);
  assert.equal(voices().length, 0);
  assert.equal(audio.started.length, 0);
});

test('After resume only new pulses sound, on the current beat — no backlog burst', () => {
  const { audio, play, voices } = soundOn('suspended');
  play('tool_call', { key: 'read' }, 20);
  audio.state = 'running';
  audio.currentTime = 5;
  play('words', { word_count: 12 });
  const [only, ...rest] = voices();
  assert.equal(only.key, 'words');
  assert.equal(rest.length, 0);
  assert.ok(only.at >= 5 && only.at < 5.1, `scheduled at ${only.at}`);
});

test('Burst reduction cannot discard or reharmonize a notification phrase', () => {
  const { pulse, flush, voices } = soundOn('running');
  pulse('tool_call', { key: 'read' }, 30);
  pulse('turn_complete', {});
  flush();
  const phrase = voices().filter(v => v.key === 'turn_complete');
  assert.equal(phrase.length, 4);
  assert.deepEqual(phrase.map(v => Math.round((v.at - phrase[0].at) * 1000)), [0, 250, 500, 750]);
  assert.ok(phrase.every((v, i) => i === 0 || v.hz > phrase[i - 1].hz), 'ascending');
});
