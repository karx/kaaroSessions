/**
 * test/notification-melody.test.mjs → experience/client/14-pulse-audio.js turn / input melodies
 *
 * The phrase itself (degrees, half beats) is client-core notificationNotes,
 * tested in client-core.test.mjs. Here the whole engine runs against a recording
 * AudioContext to check it plays that phrase live and in previews.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, plain } from './helpers/browser-page.mjs';
import { FakeAudioContext } from './helpers/fake-audio.mjs';
import { notificationNotes, AUDIO_SCALES } from '../experience/client-core.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≉ ${expected}`);

function engine(settings = {}) {
  const audio = new FakeAudioContext();
  const page = loadPage(['14-pulse-audio.js'], { settings: { soundEnabled: true, bpm: 120, ...settings }, audio });
  return { audio, window: page.window, runTimers: page.runTimers };
}

/** The notes one live pulse schedules, as { hz, offset } from its first note. */
function livePhrase(event, settings) {
  const { window, runTimers } = engine(settings);
  window.playPulse(event, {});
  runTimers();
  const voices = plain(window._scheduledVoices);
  return voices.map(v => ({ hz: v.hz, offset: v.at - voices[0].at }));
}

test('A live alert plays the notification phrase at the session root, scale and tempo', () => {
  // No project → root C4 (MIDI 60); turn_complete sounds an octave lower by default.
  for (const [event, rootMidi] of [['turn_complete', 48], ['input_required', 60]]) {
    for (const scale of ['major', 'dorian']) {
      const live = livePhrase(event, { scale, bpm: 90 });
      const expected = notificationNotes(event, { rootMidi, intervals: AUDIO_SCALES[scale], bpm: 90 });
      assert.equal(live.length, 4, event);
      live.forEach((note, i) => { near(note.hz, expected[i].hz); near(note.offset, expected[i].offset); });
    }
  }
});

test('Octave controls transpose the whole phrase; ordinary events are one note', () => {
  const first = livePhrase('turn_complete', { scale: 'major_pentatonic' });
  const lowered = livePhrase('turn_complete', { scale: 'major_pentatonic', octave: -1, octaves: { turn_complete: -1 } });
  first.forEach((note, i) => near(lowered[i].hz, note.hz / 4));
  assert.equal(livePhrase('words', { scale: 'major_pentatonic' }).length, 1);
});

test('Preview plays all four notes for alerts but just one for ordinary rows', () => {
  const { audio, window } = engine();
  const pitches = () => audio.started.filter(s => s.kind === 'oscillator').map(s => s.hz);
  window.previewInstrument('bell', 'turn_complete');
  const up = pitches();
  assert.equal(up.length, 4);
  assert.ok(up.every((hz, i) => i === 0 || hz > up[i - 1]), 'ascending');
  window.previewInstrument('bell', 'input_required');
  const down = pitches().slice(4);
  assert.equal(down.length, 4);
  assert.ok(down.every((hz, i) => i === 0 || hz < down[i - 1]), 'descending');
  window.previewInstrument('bell', 'read');
  assert.equal(pitches().length, 9);
});
