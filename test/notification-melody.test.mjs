/**
 * test/notification-melody.test.mjs → experience/client/14-pulse-audio.js turn / input melodies
 *
 * The whole engine runs against a recording AudioContext: live phrases are read
 * from window._scheduledVoices, previews from the oscillators the context started.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, plain } from './helpers/browser-page.mjs';
import { FakeAudioContext } from './helpers/fake-audio.mjs';

const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-8, `${actual} ≉ ${expected}`);
const ratio = semitones => 2 ** (semitones / 12);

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

test('Notifications play scale degrees 1,3,5,7 and their reverse, on half beats', () => {
  for (const [scale, intervals] of [['major', [0, 4, 7, 11]], ['dorian', [0, 3, 7, 10]]]) {
    const up = livePhrase('turn_complete', { scale });
    // turn_complete sounds an octave lower by default; align them to compare pitches.
    const down = livePhrase('input_required', { scale, octaves: { input_required: -1 } });
    intervals.forEach((semitones, i) => near(up[i].hz, up[0].hz * ratio(semitones)));
    assert.deepEqual(down.map(n => n.hz), up.map(n => n.hz).reverse(), scale);
    up.forEach((note, i) => near(note.offset, i * 0.25));
  }
});

test('Short scales continue into the next octave, and octave controls transpose the whole phrase', () => {
  const first = livePhrase('turn_complete', { scale: 'major_pentatonic' });
  [0, 4, 9, 14].forEach((semitones, i) => near(first[i].hz, first[0].hz * ratio(semitones)));
  const lowered = livePhrase('turn_complete', { scale: 'major_pentatonic', octave: -1, octaves: { turn_complete: -1 } });
  first.forEach((note, i) => near(lowered[i].hz, note.hz / 4));
  assert.equal(livePhrase('words', { scale: 'major_pentatonic' }).length, 1, 'ordinary events are one note');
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
