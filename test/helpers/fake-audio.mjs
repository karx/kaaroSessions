/**
 * test/helpers/fake-audio.mjs — a recording stand-in for the Web Audio API.
 *
 * Every node the engine creates lands in `ctx.nodes`; every `start(at)` lands in
 * `ctx.started` as `{ kind, at, hz }` (hz = the oscillator's frequency.value at
 * start time). Params record their automation calls in `events`.
 */

function param(value = 0) {
  const p = { value, events: [] };
  for (const method of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'setTargetAtTime']) {
    p[method] = (v, t) => { p.events.push([method, v, t]); };
  }
  return p;
}

export class FakeAudioContext {
  constructor({ state = 'running', currentTime = 0 } = {}) {
    this.state = state;
    this.currentTime = currentTime;
    this.sampleRate = 1000;
    this.nodes = [];
    this.started = [];
    this.destination = this.#node('destination');
  }

  resume() { return Promise.resolve(); }

  #node(kind, fields = {}) {
    const node = {
      kind, outputs: [], stoppedAt: null, ...fields,
      connect: target => { node.outputs.push(target); return target; },
      start: at => { this.started.push({ kind, at, hz: node.frequency?.value }); },
      stop: at => { node.stoppedAt = at; },
    };
    this.nodes.push(node);
    return node;
  }

  createGain()         { return this.#node('gain', { gain: param(1) }); }
  createOscillator()   { return this.#node('oscillator', { type: 'sine', frequency: param() }); }
  createBiquadFilter() { return this.#node('filter', { type: 'lowpass', frequency: param(), Q: param() }); }
  createBufferSource() { return this.#node('buffer-source', { buffer: null }); }
  createConvolver()    { return this.#node('convolver', { buffer: null }); }
  createStereoPanner() { return this.#node('panner', { pan: param() }); }
  createBuffer(channels, length) { return { getChannelData: () => new Float32Array(length) }; }
}
