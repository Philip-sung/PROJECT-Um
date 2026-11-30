import type { Instrument } from '../../shared/schema';
import { ticksToSeconds, type NoteEvent } from '../../shared/score';

/**
 * 코드 랩의 미리듣기와 가이드 WAV. 실제 악기 소리가 목적이 아니라 코드·리듬·선율을 귀로 확인하고
 * Suno Cover에 넘길 뼈대를 만드는 용도라서, 샘플 없이 Web Audio 기본 오실레이터만 쓴다(라이선스 문제가 없다).
 * 실제 악기 음색이 필요하면 같은 MIDI를 Logic 패치로 bounce한다.
 */

export interface Voice {
  wave: OscillatorType;
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  cutoff: number;
  /** 두 번째 오실레이터의 디튠(cent). 0이면 하나만 쓴다 */
  detune: number;
  gain: number;
}

const pluck = (wave: OscillatorType, decay: number, cutoff: number, gain: number): Voice => ({ wave, attack: 0.003, decay, sustain: 0.04, release: 0.25, cutoff, detune: 0, gain });
const bowed = (wave: OscillatorType, attack: number, cutoff: number, gain: number, detune = 0): Voice => ({ wave, attack, decay: 0.3, sustain: 0.8, release: 0.2, cutoff, detune, gain });

const FAMILY_VOICE: Record<string, Voice> = {
  keys: { wave: 'triangle', attack: 0.004, decay: 0.9, sustain: 0.25, release: 0.35, cutoff: 4200, detune: 0, gain: 0.9 },
  plucked: pluck('sawtooth', 0.55, 2400, 0.55),
  mallets: { wave: 'sine', attack: 0.002, decay: 0.7, sustain: 0, release: 0.5, cutoff: 6000, detune: 0, gain: 1.1 },
  strings: bowed('sawtooth', 0.08, 2200, 0.45, 6),
  woodwinds: bowed('square', 0.04, 1800, 0.32),
  brass: bowed('sawtooth', 0.05, 1500, 0.5),
  bass: { wave: 'triangle', attack: 0.005, decay: 0.5, sustain: 0.6, release: 0.12, cutoff: 1200, detune: 0, gain: 1.2 },
  electronic: bowed('sawtooth', 0.01, 3000, 0.42, 8),
  world: pluck('triangle', 0.6, 3500, 0.85),
  percussion: { wave: 'sine', attack: 0.003, decay: 0.8, sustain: 0, release: 0.4, cutoff: 2000, detune: 0, gain: 1.1 },
};

const ID_VOICE: Record<string, Voice> = {
  'synth-pad': bowed('sawtooth', 0.35, 1800, 0.38, 10),
  'string-ensemble': bowed('sawtooth', 0.18, 2000, 0.4, 9),
  organ: bowed('square', 0.01, 2600, 0.3),
  'pipe-organ': bowed('square', 0.05, 2200, 0.3, 4),
  harpsichord: pluck('sawtooth', 0.45, 5200, 0.45),
  'synth-bass': { wave: 'sawtooth', attack: 0.005, decay: 0.3, sustain: 0.5, release: 0.1, cutoff: 900, detune: 0, gain: 0.8 },
};

export function voiceFor(ins: Instrument | undefined): Voice {
  if (!ins) return FAMILY_VOICE.keys ?? pluck('triangle', 0.8, 3000, 0.8);
  return ID_VOICE[ins.id] ?? FAMILY_VOICE[ins.family] ?? pluck('triangle', 0.8, 3000, 0.8);
}

export interface PlayNote {
  t: number;
  dur: number;
  midi: number;
  vel: number;
  part: number;
}

export function toPlayNotes(notes: NoteEvent[], bpm: number): PlayNote[] {
  return notes.map((n) => ({ t: ticksToSeconds(n.tick, bpm), dur: ticksToSeconds(n.dur, bpm), midi: n.midi, vel: n.vel, part: n.part }));
}

function playNote(ctx: BaseAudioContext, out: AudioNode, at: number, n: PlayNote, v: Voice): void {
  const freq = 440 * 2 ** ((n.midi - 69) / 12);
  const peak = (n.vel / 127) * v.gain * 0.2;
  const end = at + Math.max(n.dur, v.attack + 0.01);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(peak, at + v.attack);
  env.gain.setTargetAtTime(peak * v.sustain, at + v.attack, Math.max(0.01, v.decay / 3));
  env.gain.setTargetAtTime(0, end, Math.max(0.01, v.release / 3));
  const filter = ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = Math.min(16000, v.cutoff * (0.6 + n.vel / 127));
  filter.connect(env);
  env.connect(out);
  const stopAt = end + v.release * 2 + 0.05;
  const oscs = v.detune > 0 ? [0, v.detune] : [0];
  oscs.forEach((cents, i) => {
    const osc = ctx.createOscillator();
    osc.type = v.wave;
    osc.frequency.value = freq;
    osc.detune.value = cents;
    if (i > 0) {
      const half = ctx.createGain();
      half.gain.value = 0.5;
      osc.connect(half).connect(filter);
    } else {
      osc.connect(filter);
    }
    osc.start(at);
    osc.stop(stopAt);
    if (i === 0) osc.onended = () => env.disconnect();
  });
}

function masterChain(ctx: BaseAudioContext): AudioNode {
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 3;
  const gain = ctx.createGain();
  gain.gain.value = 0.9;
  comp.connect(gain).connect(ctx.destination);
  return comp;
}

const LOOKAHEAD = 0.15;

/** 짧은 간격으로 앞 0.15초 안의 음만 예약한다. 전부 한 번에 예약하면 긴 곡에서 정지·반복이 둔해진다. */
export class Previewer {
  private ctx: AudioContext | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private t0 = 0;
  private from = 0;
  private span = 0;
  private loop = false;

  get playing(): boolean {
    return this.ctx !== null;
  }

  /** 지금 들리는 지점의 곡 안 시각(초). 재생 중이 아니면 null */
  position(): number | null {
    if (!this.ctx) return null;
    const elapsed = Math.max(0, this.ctx.currentTime - this.t0);
    return this.from + (this.loop && this.span > 0 ? elapsed % this.span : Math.min(elapsed, this.span));
  }

  start(notes: PlayNote[], voices: Voice[], opts: { from: number; total: number; loop: boolean; onEnd: () => void }): void {
    this.stop();
    const ctx = new AudioContext();
    this.ctx = ctx;
    const out = masterChain(ctx);
    const sorted = [...notes].filter((n) => n.t >= opts.from - 1e-6).sort((a, b) => a.t - b.t);
    this.from = opts.from;
    this.span = Math.max(0.1, opts.total - opts.from);
    this.loop = opts.loop;
    this.t0 = ctx.currentTime + 0.08;
    let ptr = 0;
    let cycle = 0;
    const tick = () => {
      if (this.ctx !== ctx) return;
      const horizon = ctx.currentTime + LOOKAHEAD;
      for (;;) {
        const n = sorted[ptr];
        if (!n) {
          if (!this.loop || sorted.length === 0) break;
          cycle += 1;
          ptr = 0;
          continue;
        }
        const at = this.t0 + cycle * this.span + (n.t - this.from);
        if (at > horizon) break;
        playNote(ctx, out, at, n, voices[n.part] ?? voiceFor(undefined));
        ptr += 1;
      }
      if (!this.loop && ptr >= sorted.length && ctx.currentTime > this.t0 + this.span + 0.4) {
        this.stop();
        opts.onEnd();
      }
    };
    tick();
    this.timer = setInterval(tick, 25);
  }

  stop(): void {
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
    const ctx = this.ctx;
    this.ctx = null;
    if (ctx) void ctx.close().catch(() => undefined);
  }
}

export async function renderWav(notes: PlayNote[], voices: Voice[], total: number): Promise<Blob> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, Math.ceil((total + 2) * rate), rate);
  const out = masterChain(ctx);
  for (const n of notes) playNote(ctx, out, n.t, n, voices[n.part] ?? voiceFor(undefined));
  return encodeWav(await ctx.startRendering());
}

/** 16-bit PCM WAV. 피크를 -1 dBFS 근처로 맞춰 Suno 업로드 때 너무 작거나 깨지지 않게 한다. */
function encodeWav(buf: AudioBuffer): Blob {
  const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
  let peak = 0;
  for (const ch of channels) for (let i = 0; i < ch.length; i++) peak = Math.max(peak, Math.abs(ch[i] ?? 0));
  const scale = peak > 0 ? 0.89 / peak : 1;
  const frames = buf.length;
  const bytes = 44 + frames * channels.length * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const str = (o: number, s: string) => [...s].forEach((c, i) => view.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF');
  view.setUint32(4, bytes - 8, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels.length, true);
  view.setUint32(24, buf.sampleRate, true);
  view.setUint32(28, buf.sampleRate * channels.length * 2, true);
  view.setUint16(32, channels.length * 2, true);
  view.setUint16(34, 16, true);
  str(36, 'data');
  view.setUint32(40, frames * channels.length * 2, true);
  let o = 44;
  for (let i = 0; i < frames; i++) {
    for (const ch of channels) {
      const s = Math.max(-1, Math.min(1, (ch[i] ?? 0) * scale));
      view.setInt16(o, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      o += 2;
    }
  }
  return new Blob([view.buffer], { type: 'audio/wav' });
}

export function downloadBlob(blob: Blob, name: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
