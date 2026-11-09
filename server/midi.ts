import type { Instrument } from '../shared/schema';
import { MidiKindSchema, type MidiKind } from '../shared/midi-kinds';

export { MidiKindSchema, type MidiKind };

const PPQ = 480;

interface Ev {
  tick: number;
  /** 0 = meta/marker, 1 = note off, 2 = cc, 3 = note on — 같은 tick에서의 정렬 순서 */
  order: number;
  bytes: number[];
}

class Track {
  events: Ev[] = [];
  constructor(private channel: number) {}

  note(tick: number, pitch: number, durTicks: number, velocity: number): void {
    const p = Math.max(0, Math.min(127, Math.round(pitch)));
    const v = Math.max(1, Math.min(127, Math.round(velocity)));
    this.events.push({ tick, order: 3, bytes: [0x90 | this.channel, p, v] });
    this.events.push({ tick: tick + Math.max(1, Math.round(durTicks)), order: 1, bytes: [0x80 | this.channel, p, 0] });
  }

  cc(tick: number, controller: number, value: number): void {
    this.events.push({ tick, order: 2, bytes: [0xb0 | this.channel, controller, Math.max(0, Math.min(127, Math.round(value)))] });
  }

  meta(tick: number, type: number, data: number[]): void {
    this.events.push({ tick, order: 0, bytes: [0xff, type, ...vlq(data.length), ...data] });
  }

  marker(tick: number, text: string): void {
    this.meta(tick, 0x06, [...new TextEncoder().encode(text)]);
  }
}

function vlq(n: number): number[] {
  let v = Math.max(0, Math.floor(n));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function encode(track: Track, name: string, bpm: number): Uint8Array {
  const usPerQuarter = Math.round(60_000_000 / bpm);
  track.meta(0, 0x03, [...new TextEncoder().encode(name)]);
  track.meta(0, 0x51, [(usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff]);
  track.meta(0, 0x58, [4, 2, 24, 8]);
  const sorted = [...track.events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let last = 0;
  for (const e of sorted) {
    body.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  body.push(0x00, 0xff, 0x2f, 0x00);
  const header = [0x4d, 0x54, 0x68, 0x64, ...u32(6), 0x00, 0x00, 0x00, 0x01, (PPQ >> 8) & 0xff, PPQ & 0xff];
  const trk = [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
  return new Uint8Array([...header, ...trk]);
}

const MAJOR = [0, 2, 4, 5, 7, 9, 11];
const COMMON_KEYS = new Set([0, 2, 3, 5, 7, 9, 10]); // C D Eb F G A Bb

/** 선율(상대 반음 배열)을 악기의 sweet spot 가운데에 맞춰 넣을 으뜸음을 고른다. */
function fitTonic(ins: Instrument, minRel: number, maxRel: number): number {
  const { sweetLowMidi: sl, sweetHighMidi: sh, lowMidi, highMidi } = ins.range;
  const ideal = (sl + sh) / 2 - (minRel + maxRel) / 2;
  let best = Math.round(ideal);
  let bestScore = Infinity;
  for (let t = Math.round(ideal) - 6; t <= Math.round(ideal) + 6; t++) {
    const outSweet = Math.max(0, sl - (t + minRel)) + Math.max(0, t + maxRel - sh);
    const outRange = Math.max(0, lowMidi - (t + minRel)) + Math.max(0, t + maxRel - highMidi);
    const score = outRange * 100 + outSweet * 10 + Math.abs(t - ideal) + (COMMON_KEYS.has(((t % 12) + 12) % 12) ? 0 : 3);
    if (score < bestScore) {
      bestScore = score;
      best = t;
    }
  }
  return best;
}

/** 음역 밖 음은 옥타브를 접어 안쪽으로 넣는다. */
function clampToRange(ins: Instrument, p: number): number {
  let n = p;
  while (n < ins.range.lowMidi) n += 12;
  while (n > ins.range.highMidi) n -= 12;
  return n < ins.range.lowMidi ? ins.range.lowMidi : n;
}

// 이 프로젝트 고유의 8마디 연습 선율 (반음 오프셋, 박 길이). null = 쉼표
const MELODY: [number | null, number][] = [
  [0, 1], [2, 1], [4, 1], [7, 1],
  [9, 2], [7, 2],
  [5, 1], [4, 1], [2, 1], [4, 1],
  [0, 3], [null, 1],
  [4, 1], [5, 1], [7, 1], [12, 1],
  [11, 2], [9, 1], [7, 1],
  [5, 1], [4, 1], [2, 1], [-1, 1],
  [0, 4],
];

function melody(ins: Instrument, t: Track): void {
  const tonic = fitTonic(ins, -1, 12);
  let tick = 0;
  for (const [rel, beats] of MELODY) {
    if (rel !== null) t.note(tick, clampToRange(ins, tonic + rel), beats * PPQ * 0.95, 88);
    tick += beats * PPQ;
  }
}

function register(ins: Instrument, t: Track): void {
  const { lowMidi, highMidi } = ins.range;
  const tonicPc = lowMidi % 12;
  const scale: number[] = [];
  for (let p = lowMidi; p <= highMidi; p++) if (MAJOR.includes((((p - tonicPc) % 12) + 12) % 12)) scale.push(p);
  let tick = 0;
  t.marker(0, 'Ascending — low to high');
  for (const p of scale) {
    t.note(tick, p, PPQ * 0.95, 80);
    tick += PPQ;
  }
  tick += PPQ;
  t.marker(tick, 'Descending — high to low');
  for (const p of [...scale].reverse()) {
    t.note(tick, p, PPQ * 0.95, 80);
    tick += PPQ;
  }
}

function articulation(ins: Instrument, t: Track): void {
  const tonic = fitTonic(ins, 0, 12);
  const fig = [0, 2, 4, 5, 7, 5, 4, 2].map((r) => clampToRange(ins, tonic + r));
  const half = PPQ / 2;
  let tick = 0;
  const section = (label: string, play: (p: number, i: number, at: number) => void) => {
    t.marker(tick, label);
    for (let rep = 0; rep < 2; rep++) {
      fig.forEach((p, i) => play(p, i, tick + i * half));
      tick += fig.length * half;
    }
    tick += PPQ * 2;
  };
  section('Legato — full length', (p, _i, at) => t.note(at, p, half + 20, 80));
  section('Staccato — short', (p, _i, at) => t.note(at, p, half * 0.3, 80));
  section('Accents — strong / weak', (p, i, at) => t.note(at, p, half * 0.9, i % 4 === 0 ? 120 : 55));
  t.marker(tick, 'Long notes — sustain · tremolo · trill');
  for (const r of [0, 4, 7, 12]) {
    t.note(tick, clampToRange(ins, tonic + r), PPQ * 4 * 0.97, 80);
    tick += PPQ * 4;
  }
}

function dynamics(ins: Instrument, t: Track): void {
  const tonic = fitTonic(ins, 0, 7);
  let tick = 0;
  t.marker(0, 'Velocity ramp pp → ff → pp');
  const vels = [15, 30, 45, 60, 75, 90, 105, 120, 127, 110, 95, 80, 65, 50, 35, 20];
  vels.forEach((v, i) => t.note(tick + i * PPQ, clampToRange(ins, tonic + (i % 2 === 0 ? 0 : 7)), PPQ * 0.9, v));
  tick += vels.length * PPQ + PPQ * 2;
  t.marker(tick, 'Long note swell — CC1 (Mod Wheel) + CC11 (Expression)');
  const len = PPQ * 16;
  t.note(tick, clampToRange(ins, tonic), len, 100);
  for (let i = 0; i <= 64; i++) {
    const phase = i / 64;
    const value = 10 + 117 * Math.sin(Math.PI * phase);
    t.cc(tick + Math.round(phase * len), 1, value);
    t.cc(tick + Math.round(phase * len), 11, value);
  }
}

function pattern(ins: Instrument, t: Track): void {
  // I – vi – IV – V 분산화음, sweet spot 아래쪽 절반에 배치
  const tonic = fitTonic(ins, 0, 16);
  const chords = [[0, 4, 7, 12], [9, 12, 16, 21], [5, 9, 12, 17], [7, 11, 14, 19]];
  let tick = 0;
  for (let bar = 0; bar < 8; bar++) {
    const chord = chords[bar % 4] ?? [0, 4, 7, 12];
    const shape = [0, 1, 2, 3, 2, 1, 2, 1];
    shape.forEach((idx, i) => t.note(tick + (i * PPQ) / 2, clampToRange(ins, tonic + (chord[idx] ?? 0)), (PPQ / 2) * 0.9, i === 0 ? 96 : 72));
    tick += PPQ * 4;
  }
}

const GM = { kick: 36, snare: 38, rim: 37, hhClosed: 42, hhPedal: 44, hhOpen: 46, tomLow: 43, tomMid: 45, tomHigh: 48, tomFloor: 41, crash: 49, ride: 51 };

function drumGroove(t: Track, bars: number, startTick: number): number {
  let tick = startTick;
  for (let bar = 0; bar < bars; bar++) {
    for (let e = 0; e < 8; e++) {
      const at = tick + (e * PPQ) / 2;
      t.note(at, GM.hhClosed, PPQ / 4, e % 2 === 0 ? 96 : 64);
      if (e === 0 || e === 5) t.note(at, GM.kick, PPQ / 4, 110);
      if (e === 2 || e === 6) t.note(at, GM.snare, PPQ / 4, 112);
    }
    tick += PPQ * 4;
  }
  return tick;
}

function drumkit(kind: MidiKind, t: Track): void {
  let tick = 0;
  if (kind === 'register') {
    t.marker(0, 'Kit pieces — low to high');
    for (const p of [GM.kick, GM.tomFloor, GM.tomLow, GM.tomMid, GM.tomHigh, GM.snare, GM.rim, GM.hhPedal, GM.hhClosed, GM.hhOpen, GM.ride, GM.crash]) {
      for (let i = 0; i < 4; i++) t.note(tick + i * PPQ, p, PPQ / 2, 100);
      tick += PPQ * 6;
    }
    return;
  }
  if (kind === 'articulation') {
    t.marker(0, 'Snare: accents & ghost notes');
    for (let i = 0; i < 32; i++) t.note(tick + (i * PPQ) / 4, GM.snare, PPQ / 8, i % 4 === 0 ? 120 : 30);
    tick += PPQ * 10;
    t.marker(tick, 'Hi-hat: closed / open / pedal');
    for (let i = 0; i < 16; i++) t.note(tick + (i * PPQ) / 2, i % 4 === 3 ? GM.hhOpen : i % 4 === 1 ? GM.hhPedal : GM.hhClosed, PPQ / 4, 90);
    tick += PPQ * 10;
    t.marker(tick, 'Roll on snare');
    for (let i = 0; i < 32; i++) t.note(tick + (i * PPQ) / 8, GM.snare, PPQ / 16, 50 + i * 2);
    return;
  }
  if (kind === 'dynamics') {
    t.marker(0, 'Snare & ride velocity ramp');
    for (let i = 0; i < 32; i++) {
      const v = 10 + Math.round((117 * i) / 31);
      t.note(tick + (i * PPQ) / 2, i % 2 === 0 ? GM.snare : GM.ride, PPQ / 4, v);
    }
    return;
  }
  t.marker(0, 'Groove');
  tick = drumGroove(t, 4, 0);
  t.marker(tick, 'Fill');
  [GM.snare, GM.snare, GM.tomHigh, GM.tomHigh, GM.tomMid, GM.tomMid, GM.tomLow, GM.tomFloor].forEach((p, i) =>
    t.note(tick + (i * PPQ) / 2, p, PPQ / 4, 100),
  );
  tick += PPQ * 4;
  t.note(tick, GM.crash, PPQ * 2, 115);
  t.note(tick, GM.kick, PPQ / 4, 115);
  drumGroove(t, 3, tick);
}

function unpitched(ins: Instrument, kind: MidiKind, t: Track): void {
  const n = ins.midi.note ?? ins.range.lowMidi;
  let tick = 0;
  if (kind === 'register') {
    t.marker(0, 'Mapped keys — low to high');
    for (let p = ins.range.lowMidi; p <= ins.range.highMidi; p++) {
      t.note(tick, p, PPQ / 2, 96);
      tick += PPQ;
    }
    return;
  }
  if (kind === 'dynamics') {
    t.marker(0, 'Velocity ramp');
    for (let i = 0; i < 32; i++) t.note(tick + (i * PPQ) / 2, n, PPQ / 4, 10 + Math.round((117 * i) / 31));
    return;
  }
  const grids: [string, number][] = [['Quarter notes', 1], ['Eighth notes', 0.5], ['Sixteenth notes', 0.25]];
  for (const [label, step] of grids) {
    t.marker(tick, label);
    const count = Math.round(8 / step);
    for (let i = 0; i < count; i++) t.note(tick + i * step * PPQ, n, step * PPQ * 0.5, i % Math.round(1 / step) === 0 ? 115 : 70);
    tick += PPQ * 10;
  }
}

export function buildMidi(ins: Instrument, kind: MidiKind, bpm: number): Uint8Array {
  const channel = ins.midi.kind === 'drumkit' ? 9 : 0;
  const t = new Track(channel);
  if (ins.midi.kind === 'drumkit') drumkit(kind, t);
  else if (ins.midi.kind === 'unpitched') unpitched(ins, kind, t);
  else if (kind === 'melody') melody(ins, t);
  else if (kind === 'register') register(ins, t);
  else if (kind === 'articulation') articulation(ins, t);
  else if (kind === 'dynamics') dynamics(ins, t);
  else pattern(ins, t);
  return encode(t, `${ins.nameEn} — ${kind}`, bpm);
}
