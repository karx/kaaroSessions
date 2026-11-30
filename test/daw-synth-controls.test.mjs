/**
 * test/daw-synth-controls.test.mjs → 14-pulse-audio.js settings + 19-daw-builder.js Synth / PROF tabs
 *
 * Pages are loaded whole (test/helpers/browser-page.mjs): the engine on its own,
 * or engine + DAW on the DAW's document, driven by tab and button clicks.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, dawDocument, plain } from './helpers/browser-page.mjs';
import { FakeAudioContext } from './helpers/fake-audio.mjs';

const calmInstruments = {
  read:'hat', write:'bass', edit:'pling', bash_git:'harp', bash_run:'harp', bash_other:'hat',
  grep_glob:'snare', agent:'bell', other:'kick', web:'bell', tokens:'snare', words:'hat',
  turn_complete:'bell', input_required:'pling', thinking:'shaker', human_turn:'bell',
  chirp:'tom', compact:'woodblock', permission:'hat', mode_shift:'hat',
  attachment:'woodblock', scaffold:'hat', tool_error:'buzz', api_error:'buzz', interrupt:'buzz',
};
const calmOctaves = Object.fromEntries(Object.keys(calmInstruments).map(key =>
  [key, ({ read:-2, edit:-1, bash_run:1, agent:-1, human_turn:-1, interrupt:-1 })[key] ?? 0]));

const engine = opts => loadPage(['14-pulse-audio.js'], opts);

/** The DAW page (engine + builder). tab(name) clicks a tab and returns its rendered body. */
function daw(opts) {
  const page = loadPage(['14-pulse-audio.js', '19-daw-builder.js'], { document: dawDocument(), ...opts });
  const body = page.document.getElementById('tab-body');
  const tab = name => { page.document.tabs.find(t => t.dataset.tab === name).onclick(); return body; };
  const find = predicate => body.descendants().find(predicate);
  const applyPreset = name => {
    const card = tab('prof').descendants().find(el => el.className === 'preset-card' && el.children[0].textContent === name);
    card.descendants().find(el => el.className.includes('preset-apply')).onclick();
  };
  return { ...page, tab, find, applyPreset, settings: () => plain(page.window.AUDIO_SETTINGS) };
}

// ── Saved settings ──────────────────────────────────────────────────────────

test('Fresh visits start with the screenshot Calm Groove settings', () => {
  for (const raw of [undefined, '{invalid']) {
    const storage = new Map(raw ? [['kaaro-audio-settings', raw]] : []);
    const settings = plain(engine({ storage }).window.AUDIO_SETTINGS);
    assert.deepEqual(settings.instruments, calmInstruments);
    assert.deepEqual(settings.octaves, calmOctaves);
    assert.equal(settings.scale, 'dorian');
    assert.equal(settings.noteMode, 'random');
    assert.equal(settings.octave, 0);
    assert.equal(settings.clickTrack, false);
  }
});

test('Saved choices override Calm Groove defaults and survive reopening', () => {
  const storage = new Map([['kaaro-audio-settings', JSON.stringify({ instruments: { thinking:'flute' }, octaves: { read:1 }, scale:'blues' })]]);
  for (let visit = 0; visit < 2; visit++) {
    const { window } = engine({ storage });
    assert.equal(window.AUDIO_SETTINGS.instruments.thinking, 'flute');
    assert.equal(window.AUDIO_SETTINGS.instruments.chirp, 'tom');
    assert.equal(window.AUDIO_SETTINGS.octaves.read, 1);
    assert.equal(window.AUDIO_SETTINGS.octaves.human_turn, -1);
    assert.equal(window.AUDIO_SETTINGS.scale, 'blues');
    window.updateAudioSettings({ bpm:95 });
  }
});

test('Manually selected scale overrides a saved profile when a new window loads', () => {
  const storage = new Map([['kaaro-audio-profile', JSON.stringify({ scale: 'major_pentatonic' })]]);
  engine({ storage }).window.updateAudioSettings({ scale: 'blues', noteMode: 'random', bpm: 95, octave: -2, octaves: { read: -1 } });
  engine({ storage }).window.updateAudioSettings({ octaves: { words: -2 } });
  const next = plain(engine({ storage }).window.AUDIO_SETTINGS);
  assert.equal(next.scale, 'blues');
  assert.equal(next.noteMode, 'random');
  assert.equal(next.bpm, 95);
  assert.equal(next.octave, -2);
  assert.equal(next.octaves.read, -1);
  assert.equal(next.octaves.words, -2);
});

test('Audio enabled choice survives new windows and turning it off is remembered', () => {
  const storage = new Map();
  const load = () => {
    const page = engine({ storage });
    return { window: page.window, button: page.document.body.children[0], listeners: page.document.listeners };
  };
  const first = load();
  assert.equal(first.window._getAudioMuted(), true);
  first.window._setAudioMuted(false);
  const next = load();
  assert.equal(next.window._getAudioMuted(), false);
  assert.equal(next.button.textContent, '♪ ON');
  assert.equal(typeof next.listeners.pointerdown, 'function', 'first interaction can unlock browser audio');
  next.window._setAudioMuted(true);
  const off = load();
  assert.equal(off.window._getAudioMuted(), true);
  assert.equal(off.button.textContent, '♪ OFF');
});

// ── Pitch ───────────────────────────────────────────────────────────────────

test('An overall octave down halves live pitch; individual offsets add to mapping rules', () => {
  const liveHz = settings => {
    const page = engine({ settings: { soundEnabled: true, noteMode: 'root', instruments: { read: 'harp' }, ...settings },
      audio: new FakeAudioContext() });
    page.window.playPulse('tool_call', { key: 'read' });
    page.runTimers();
    return page.window._scheduledVoices[0].hz;
  };
  assert.equal(liveHz({ octave: -1 }), liveHz({ octave: 0 }) / 2);

  const { window } = engine({ settings: { octaves: { read: -2 } } });
  window.AUDIO_PROFILE.mappings = [{ match: { key: 'read' }, set: { octave: 1 } }];
  assert.equal(window.resolveSonicForEvent('tool_call', { key: 'read' }).octave, -1);
});

test('Instrument previews use the same overall and per-key pitch as live events', () => {
  const audio = new FakeAudioContext();
  const { window } = engine({ audio, settings: { octaves: { read: 0 } } });
  const previewHz = () => {
    const before = audio.started.length;
    window.previewInstrument('harp', 'read');
    return audio.started[before].hz;
  };
  const first = previewHz();
  window.updateAudioSettings({ octave: -1, octaves: { read: -1 } });
  assert.equal(previewHz(), first / 4);
});

test('Snare rolls off harsh highs and fades into its attack', () => {
  const c = new FakeAudioContext();
  engine().window.INSTS.snare(c, 0, undefined, { connect() {} });
  assert.ok(c.nodes.some(n => n.kind === 'filter' && n.type === 'lowpass' && n.frequency.value <= 4000));
  const envelope = c.nodes.find(n => n.kind === 'gain' && n.gain.events.length).gain.events;
  assert.equal(envelope[0][1], 0.0001);
  assert.ok(envelope.some(([method, , time]) => method === 'linearRampToValueAtTime' && time >= 0.004));
});

// ── DAW Synth tab ───────────────────────────────────────────────────────────

test('Synth preview buttons retain click handlers after the entire tab is built', () => {
  const page = daw({ settings: { instruments: { read: 'harp' } } });
  const previews = [];
  page.window.previewInstrument = name => previews.push(name);
  const buttons = page.tab('synth').descendants().filter(el => el.className === 'btn inst-prev');
  assert.equal(buttons.length, 25);
  buttons[0].onclick();
  assert.deepEqual(previews, ['harp']);
});

test('Synth scale changes survive leaving and rebuilding the tab', () => {
  const page = daw();
  const scaleSelect = () => page.tab('synth').descendants().find(el => el.tagName === 'select' && el._html.includes('Maj Pentatonic'));
  const scale = scaleSelect();
  scale.value = 'blues';
  scale.onchange();
  assert.equal(page.settings().scale, 'blues');
  page.tab('map');
  assert.equal(scaleSelect().value, 'blues');
});

test('Synth offers persisted overall and individual octave controls', () => {
  const page = daw();
  page.tab('synth');
  const input = title => page.find(el => el.title === title);
  input('Overall octave').value = '-2'; input('Overall octave').onchange();
  input('Read octave').value = '-1'; input('Read octave').onchange();
  assert.equal(page.settings().octave, -2);
  assert.equal(page.settings().octaves.read, -1);
  page.tab('synth');
  assert.equal(Number(input('Overall octave').value), -2);
  assert.equal(Number(input('Read octave').value), -1);
});

test('Every Graph sound has a Synth row, including thinking, errors, and short replies', () => {
  const labels = daw().tab('synth').descendants().filter(el => el.className === 'inst-key').map(el => el.textContent);
  for (const label of ['Web', 'Thinking', 'User Prompt', 'Short Reply', 'Compaction',
    'Permission Mode', 'Mode Change', 'Attachment', 'System Message', 'Tool Error', 'API Error', 'Interrupt']) {
    assert.ok(labels.includes(label), 'Missing Synth row: ' + label);
  }
});

test('Thinking instrument and octave can be changed and restored when the tab is rebuilt', () => {
  const page = daw({ settings: { instruments: { thinking: 'bell' } } });
  const row = () => page.tab('synth').descendants().find(el => el.children.some(child => child.textContent === 'Thinking'));
  const select = row().children.find(el => el.tagName === 'select');
  assert.equal(select.value, 'bell');
  select.value = 'off'; select.onchange();
  const octave = row().children.find(el => el.title === 'Thinking octave');
  octave.value = '-2'; octave.onchange();
  const restored = row();
  assert.equal(restored.children.find(el => el.tagName === 'select').value, 'off');
  assert.equal(restored.children.find(el => el.title === 'Thinking octave').value, '-2');
});

// ── DAW presets ─────────────────────────────────────────────────────────────

test('Calm Groove preset restores the screenshot instruments and octaves', () => {
  const page = daw({ settings: { instruments: { read: 'flute', thinking: 'kick' }, octaves: { read: 3 }, scale: 'blues', octave: 2 } });
  page.applyPreset('Calm Groove');
  const settings = page.settings();
  assert.deepEqual(settings.instruments, calmInstruments);
  assert.deepEqual(settings.octaves, calmOctaves);
  assert.equal(settings.scale, 'dorian');
  assert.equal(settings.noteMode, 'random');
  assert.equal(settings.octave, 0);
  assert.equal(settings.clickTrack, false);
});

test('Applying a preset replaces instruments from the defaults — earlier choices do not leak through', () => {
  const fresh = daw();
  fresh.applyPreset('Cognitive Flow');
  const edited = daw();
  edited.window.updateAudioSettings({ instruments: { thinking: 'flute', web: 'off', human_turn: 'kick' } });
  edited.applyPreset('Thrash Detector');
  edited.applyPreset('Cognitive Flow');
  assert.deepEqual(edited.settings().instruments, fresh.settings().instruments);
  assert.equal(fresh.settings().instruments.thinking, 'shaker');
});
