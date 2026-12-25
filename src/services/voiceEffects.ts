export type VoiceEffectId =
  | 'normal'
  | 'chipmunk'
  | 'giant'
  | 'robot'
  | 'alien'
  | 'cave_echo'
  | 'cathedral'
  | 'megaphone'
  | 'telephone'
  | 'demon'
  | 'ghost'
  | 'mask'
  | 'vibrato'
  | 'chorus'
  | 'bitcrusher'
  | 'underwater';

export interface VoiceEffectPreset {
  id: VoiceEffectId;
  label: string;
  emoji: string;
  desc: string;
}

/** 15 real-time voice modifiers + Normal (original) */
export const VOICE_EFFECT_PRESETS: VoiceEffectPreset[] = [
  { id: 'normal', label: 'Normal', emoji: '🎙️', desc: 'Voz original' },
  { id: 'chipmunk', label: 'Ardilla', emoji: '🐿️', desc: 'Voz muy aguda' },
  { id: 'giant', label: 'Gigante', emoji: '🗿', desc: 'Voz profunda grave' },
  { id: 'robot', label: 'Robot', emoji: '🤖', desc: 'Metálica robótica' },
  { id: 'alien', label: 'Alien', emoji: '👽', desc: 'Frecuencia espacial' },
  { id: 'cave_echo', label: 'Eco Cueva', emoji: '🦇', desc: 'Repetición larga' },
  { id: 'cathedral', label: 'Catedral', emoji: '🏛️', desc: 'Reverb épica' },
  { id: 'megaphone', label: 'Megáfono', emoji: '📢', desc: 'Potente saturado' },
  { id: 'telephone', label: 'Teléfono', emoji: '☎️', desc: 'Radio clásica' },
  { id: 'demon', label: 'Demonio', emoji: '😈', desc: 'Grave + distorsión' },
  { id: 'ghost', label: 'Fantasma', emoji: '👻', desc: 'Etéreo con eco' },
  { id: 'mask', label: 'Máscara', emoji: '🥷', desc: 'Respiración grave' },
  { id: 'vibrato', label: 'Vibrato', emoji: '〰️', desc: 'Onda loca rápida' },
  { id: 'chorus', label: 'Coro', emoji: '🎶', desc: 'Voces dobles' },
  { id: 'bitcrusher', label: '8-Bit', emoji: '🕹️', desc: 'Pixel retro' },
  { id: 'underwater', label: 'Submarino', emoji: '🌊', desc: 'Bajo el agua' },
];

function createDistortionCurve(amount: number): Float32Array<ArrayBuffer> {
  const samples = 256;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + amount) * x * 20 * deg) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

function createBitcrushCurve(bits: number): Float32Array<ArrayBuffer> {
  const samples = 512;
  const buf = new ArrayBuffer(samples * 4);
  const curve = new Float32Array(buf);
  const step = Math.pow(0.5, bits);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / samples - 1;
    curve[i] = Math.round(x / step) * step;
  }
  return curve;
}

function createReverbImpulse(ctx: AudioContext, duration = 2.6, decay = 2.4): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * duration);
  const impulse = ctx.createBuffer(2, length, rate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    for (let i = 0; i < length; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / length, decay);
    }
  }
  return impulse;
}

/**
 * Real-time Web Audio voice modifier processor.
 * Accepts a raw mic MediaStream, applies one of 15 DSP effects (or bypass),
 * and produces a clean outgoing MediaStream + optional local self-monitor.
 */
export class VoiceEffectProcessor {
  private ctx: AudioContext | null = null;
  private source: MediaStreamAudioSourceNode | null = null;
  private dest: MediaStreamAudioDestinationNode | null = null;
  private monitorGain: GainNode | null = null;
  private cleanupNodes: (() => void)[] = [];
  private activeEffect: VoiceEffectId = 'normal';
  private monitoring = false;
  private rawStream: MediaStream | null = null;

  start(rawStream: MediaStream, effect: VoiceEffectId = 'normal'): MediaStream {
    if (this.rawStream !== rawStream) {
      this.stop();
      this.rawStream = rawStream;
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return rawStream;
      this.ctx = new AudioCtx();
      this.source = this.ctx.createMediaStreamSource(rawStream);
      this.dest = this.ctx.createMediaStreamDestination();
      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.value = this.monitoring ? 0.65 : 0;
      this.monitorGain.connect(this.ctx.destination);
    }
    this.setEffect(effect);
    this.ctx?.resume().catch(() => {});
    return this.dest ? this.dest.stream : rawStream;
  }

  getProcessedTrack(): MediaStreamTrack | null {
    return this.dest?.stream.getAudioTracks()[0] || null;
  }

  getEffect(): VoiceEffectId {
    return this.activeEffect;
  }

  setMonitor(enabled: boolean) {
    this.monitoring = enabled;
    if (this.monitorGain && this.ctx) {
      this.monitorGain.gain.setTargetAtTime(enabled ? 0.65 : 0, this.ctx.currentTime, 0.02);
    }
  }

  private clearGraph() {
    this.cleanupNodes.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
    this.cleanupNodes = [];
    if (this.source) {
      try {
        this.source.disconnect();
      } catch {
        // ignore
      }
    }
  }

  private connectOutput(node: AudioNode) {
    if (this.dest) node.connect(this.dest);
    if (this.monitorGain) node.connect(this.monitorGain);
  }

  setEffect(effect: VoiceEffectId) {
    this.activeEffect = effect;
    const ctx = this.ctx;
    const src = this.source;
    if (!ctx || !src || !this.dest) return;
    ctx.resume().catch(() => {});
    this.clearGraph();

    const makeOsc = (type: OscillatorType, freq: number) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.start();
      this.cleanupNodes.push(() => {
        osc.stop();
        osc.disconnect();
      });
      return osc;
    };

    const master = ctx.createGain();
    master.gain.value = 1;
    this.connectOutput(master);
    this.cleanupNodes.push(() => master.disconnect());

    if (effect === 'normal') {
      src.connect(master);
      return;
    }

    if (effect === 'chipmunk') {
      // Bright high-formant + fast micro pitch flutter
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 420;
      const peak = ctx.createBiquadFilter();
      peak.type = 'peaking';
      peak.frequency.value = 2600;
      peak.Q.value = 1.6;
      peak.gain.value = 9;
      const delay = ctx.createDelay(0.1);
      delay.delayTime.value = 0.012;
      const lfo = makeOsc('sawtooth', 16);
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.008;
      lfo.connect(lfoGain).connect(delay.delayTime);
      src.connect(hp).connect(peak).connect(delay).connect(master);
      master.gain.value = 1.25;
      this.cleanupNodes.push(() => {
        hp.disconnect();
        peak.disconnect();
        delay.disconnect();
        lfoGain.disconnect();
      });
      return;
    }

    if (effect === 'giant') {
      // Deep resonant bass boost + heavy low-pass + subtle octave ring
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 780;
      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 220;
      bass.gain.value = 12;
      const ring = ctx.createGain();
      ring.gain.value = 0.5;
      const osc = makeOsc('sine', 42);
      const oscGain = ctx.createGain();
      oscGain.gain.value = 0.25;
      osc.connect(oscGain).connect(ring.gain);
      src.connect(lp).connect(bass);
      bass.connect(master);
      bass.connect(ring).connect(master);
      master.gain.value = 1.15;
      this.cleanupNodes.push(() => {
        lp.disconnect();
        bass.disconnect();
        ring.disconnect();
        oscGain.disconnect();
      });
      return;
    }

    if (effect === 'robot') {
      const ring = ctx.createGain();
      ring.gain.value = 0;
      const osc = makeOsc('sawtooth', 95);
      osc.connect(ring.gain);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1200;
      bp.Q.value = 1.2;
      src.connect(ring).connect(bp).connect(master);
      master.gain.value = 1.8;
      this.cleanupNodes.push(() => {
        ring.disconnect();
        bp.disconnect();
      });
      return;
    }

    if (effect === 'alien') {
      const ring = ctx.createGain();
      ring.gain.value = 0.1;
      const osc = makeOsc('sine', 240);
      const lfo = makeOsc('sine', 6.5);
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 160;
      lfo.connect(lfoGain).connect(osc.frequency);
      osc.connect(ring.gain);
      const delay = ctx.createDelay(0.5);
      delay.delayTime.value = 0.14;
      const fb = ctx.createGain();
      fb.gain.value = 0.35;
      src.connect(ring).connect(master);
      ring.connect(delay).connect(fb).connect(delay);
      delay.connect(master);
      master.gain.value = 1.2;
      this.cleanupNodes.push(() => {
        ring.disconnect();
        lfoGain.disconnect();
        delay.disconnect();
        fb.disconnect();
      });
      return;
    }

    if (effect === 'cave_echo') {
      const delay = ctx.createDelay(1.2);
      delay.delayTime.value = 0.36;
      const fb = ctx.createGain();
      fb.gain.value = 0.56;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2100;
      src.connect(master);
      src.connect(delay).connect(lp).connect(fb).connect(delay);
      lp.connect(master);
      this.cleanupNodes.push(() => {
        delay.disconnect();
        fb.disconnect();
        lp.disconnect();
      });
      return;
    }

    if (effect === 'cathedral') {
      const conv = ctx.createConvolver();
      conv.buffer = createReverbImpulse(ctx, 2.8, 2.0);
      const wet = ctx.createGain();
      wet.gain.value = 0.78;
      const dry = ctx.createGain();
      dry.gain.value = 0.65;
      src.connect(dry).connect(master);
      src.connect(conv).connect(wet).connect(master);
      this.cleanupNodes.push(() => {
        conv.disconnect();
        wet.disconnect();
        dry.disconnect();
      });
      return;
    }

    if (effect === 'megaphone') {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 520;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2900;
      const ws = ctx.createWaveShaper();
      ws.curve = createDistortionCurve(65);
      ws.oversample = '2x';
      src.connect(hp).connect(lp).connect(ws).connect(master);
      master.gain.value = 0.85;
      this.cleanupNodes.push(() => {
        hp.disconnect();
        lp.disconnect();
        ws.disconnect();
      });
      return;
    }

    if (effect === 'telephone') {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1150;
      bp.Q.value = 1.9;
      const ws = ctx.createWaveShaper();
      ws.curve = createDistortionCurve(18);
      src.connect(bp).connect(ws).connect(master);
      master.gain.value = 1.6;
      this.cleanupNodes.push(() => {
        bp.disconnect();
        ws.disconnect();
      });
      return;
    }

    if (effect === 'demon') {
      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 260;
      bass.gain.value = 14;
      const ws = ctx.createWaveShaper();
      ws.curve = createDistortionCurve(120);
      const ring = ctx.createGain();
      ring.gain.value = 0.35;
      const osc = makeOsc('sawtooth', 58);
      osc.connect(ring.gain);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1100;
      src.connect(bass).connect(ws).connect(ring).connect(lp).connect(master);
      master.gain.value = 1.1;
      this.cleanupNodes.push(() => {
        bass.disconnect();
        ws.disconnect();
        ring.disconnect();
        lp.disconnect();
      });
      return;
    }

    if (effect === 'ghost') {
      const conv = ctx.createConvolver();
      conv.buffer = createReverbImpulse(ctx, 3.2, 1.7);
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 380;
      const trem = ctx.createGain();
      trem.gain.value = 0.7;
      const lfo = makeOsc('sine', 3.4);
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.35;
      lfo.connect(lfoGain).connect(trem.gain);
      src.connect(hp).connect(conv).connect(trem).connect(master);
      master.gain.value = 1.25;
      this.cleanupNodes.push(() => {
        conv.disconnect();
        hp.disconnect();
        trem.disconnect();
        lfoGain.disconnect();
      });
      return;
    }

    if (effect === 'mask') {
      const bp = ctx.createBiquadFilter();
      bp.type = 'lowpass';
      bp.frequency.value = 920;
      bp.Q.value = 4.2;
      const bass = ctx.createBiquadFilter();
      bass.type = 'lowshelf';
      bass.frequency.value = 180;
      bass.gain.value = 9;
      const delay = ctx.createDelay(0.1);
      delay.delayTime.value = 0.028;
      const fb = ctx.createGain();
      fb.gain.value = 0.48;
      src.connect(bp).connect(bass);
      bass.connect(master);
      bass.connect(delay).connect(fb).connect(delay);
      delay.connect(master);
      master.gain.value = 1.05;
      this.cleanupNodes.push(() => {
        bp.disconnect();
        bass.disconnect();
        delay.disconnect();
        fb.disconnect();
      });
      return;
    }

    if (effect === 'vibrato') {
      const delay = ctx.createDelay(0.1);
      delay.delayTime.value = 0.022;
      const lfo = makeOsc('sine', 9.5);
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 0.008;
      lfo.connect(lfoGain).connect(delay.delayTime);
      src.connect(delay).connect(master);
      this.cleanupNodes.push(() => {
        delay.disconnect();
        lfoGain.disconnect();
      });
      return;
    }

    if (effect === 'chorus') {
      const d1 = ctx.createDelay(0.1);
      d1.delayTime.value = 0.024;
      const d2 = ctx.createDelay(0.1);
      d2.delayTime.value = 0.036;
      const lfo1 = makeOsc('sine', 1.4);
      const lfo2 = makeOsc('sine', 1.9);
      const g1 = ctx.createGain();
      g1.gain.value = 0.004;
      const g2 = ctx.createGain();
      g2.gain.value = 0.005;
      lfo1.connect(g1).connect(d1.delayTime);
      lfo2.connect(g2).connect(d2.delayTime);
      const wet = ctx.createGain();
      wet.gain.value = 0.55;
      src.connect(master);
      src.connect(d1).connect(wet).connect(master);
      src.connect(d2).connect(wet);
      this.cleanupNodes.push(() => {
        d1.disconnect();
        d2.disconnect();
        g1.disconnect();
        g2.disconnect();
        wet.disconnect();
      });
      return;
    }

    if (effect === 'bitcrusher') {
      const ws = ctx.createWaveShaper();
      ws.curve = createBitcrushCurve(3);
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2400;
      src.connect(ws).connect(lp).connect(master);
      master.gain.value = 0.9;
      this.cleanupNodes.push(() => {
        ws.disconnect();
        lp.disconnect();
      });
      return;
    }

    if (effect === 'underwater') {
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 460;
      lp.Q.value = 3.2;
      const lfo = makeOsc('sine', 1.2);
      const lfoGain = ctx.createGain();
      lfoGain.gain.value = 180;
      lfo.connect(lfoGain).connect(lp.frequency);
      const delay = ctx.createDelay(0.4);
      delay.delayTime.value = 0.16;
      const fb = ctx.createGain();
      fb.gain.value = 0.35;
      src.connect(lp).connect(master);
      lp.connect(delay).connect(fb).connect(delay);
      delay.connect(master);
      master.gain.value = 1.4;
      this.cleanupNodes.push(() => {
        lp.disconnect();
        lfoGain.disconnect();
        delay.disconnect();
        fb.disconnect();
      });
    }
  }

  stop() {
    this.clearGraph();
    if (this.monitorGain) {
      try {
        this.monitorGain.disconnect();
      } catch {
        // ignore
      }
      this.monitorGain = null;
    }
    if (this.dest) {
      this.dest.stream.getTracks().forEach((t) => t.stop());
      this.dest = null;
    }
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
    this.source = null;
    this.rawStream = null;
  }
}
