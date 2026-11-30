import { z } from 'zod';
import type { Instrument } from './schema';
import { midiToNote } from './notes';
import { PPQ, Track, encodeSmf } from './smf';

// ─────────────────────────────────────────────────────────────
// Score — 코드 랩의 단일 원천. 미리듣기·MIDI·가이드 WAV·Suno 프롬프트가 모두 이 객체에서 나오므로
// 코드 진행과 BPM이 산출물 사이에서 어긋날 수 없다.
// ─────────────────────────────────────────────────────────────

export const KeyTonicSchema = z.enum(['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']);
export type KeyTonic = z.infer<typeof KeyTonicSchema>;
export const KEY_TONICS = KeyTonicSchema.options;

export const ModeSchema = z.enum(['major', 'minor']);
export type Mode = z.infer<typeof ModeSchema>;

export const MeterSchema = z.enum(['4/4', '3/4', '6/8']);
export type Meter = z.infer<typeof MeterSchema>;

export const SectionTagSchema = z.enum(['Intro', 'Verse', 'Pre-Chorus', 'Chorus', 'Bridge', 'Interlude', 'Outro']);
export type SectionTag = z.infer<typeof SectionTagSchema>;
export const SECTION_TAGS = SectionTagSchema.options;

export const PatternIdSchema = z.enum(['block', 'strum', 'comp', 'arpeggio', 'bass', 'melody']);
export type PatternId = z.infer<typeof PatternIdSchema>;

export const PATTERNS: readonly { id: PatternId; ko: string; en: string; poly: boolean; desc: string }[] = [
  { id: 'block', ko: '블록 화음', en: 'sustained chords', poly: true, desc: '코드가 바뀔 때마다 화음 전체를 길게 누른다. 패드·오르간 역할.' },
  { id: 'strum', ko: '스트럼', en: 'strummed chords', poly: true, desc: '박마다 줄을 훑듯 음을 조금씩 어긋나게 친다. 업 스트럼은 순서를 뒤집고 여리게.' },
  { id: 'comp', ko: '리듬 컴핑', en: 'rhythmic comping chords', poly: true, desc: '당김음 위치에 짧게 끊어 친다. 4/4는 1 · 2& · 4박.' },
  { id: 'arpeggio', ko: '분산화음', en: 'arpeggiated chords', poly: false, desc: '화음을 8분음표로 오르내린다. 단선율 악기도 화성을 드러낼 수 있다.' },
  { id: 'bass', ko: '베이스 라인', en: 'bass line', poly: false, desc: '근음과 5음을 박에 놓고, 다음 코드 앞에서 반음 접근음으로 잇는다.' },
  { id: 'melody', ko: '가이드 선율', en: 'melody lead', poly: false, desc: '코드음만으로 만든 선율. Cover는 선율을 지키므로 코드를 지키게 하는 닻이 된다.' },
];

const idString = z.string().min(1).max(40);

export const SectionSchema = z.object({
  id: idString,
  tag: SectionTagSchema,
  /** 코드 차트: 마디는 `|`, 마디 안의 코드는 공백. `.` 앞 코드 연장, `%` 앞 코드 다시 치기, `NC` 쉼 */
  chart: z.string().max(600),
  repeat: z.number().int().min(1).max(8).default(1),
});
export type Section = z.infer<typeof SectionSchema>;

export const PartSchema = z.object({
  id: idString,
  /** catalog 악기 id (음높이가 있는 악기만) */
  instrument: z.string(),
  pattern: PatternIdSchema,
  octave: z.number().int().min(-2).max(2).default(0),
  velocity: z.number().int().min(20).max(127).default(92),
  muted: z.boolean().default(false),
});
export type Part = z.infer<typeof PartSchema>;

export const ScoreSchema = z.object({
  key: z.object({ tonic: KeyTonicSchema, mode: ModeSchema }),
  bpm: z.number().int().min(40).max(220),
  meter: MeterSchema.default('4/4'),
  sections: z.array(SectionSchema).min(1).max(16),
  parts: z.array(PartSchema).min(1).max(4),
  /** 켜면 앞 화음에서 가장 적게 움직이는 자리바꿈을 고른다. 꺼도 같은 코드는 항상 같은 음이 된다. */
  voiceLeading: z.boolean().default(true),
  genre: z.string().max(200).default(''),
  mood: z.string().max(200).default(''),
});
export type Score = z.infer<typeof ScoreSchema>;

// ─────────────────────────────────────────────────────────────
// 악기 성질
// ─────────────────────────────────────────────────────────────

const POLY_FAMILIES = new Set(['keys', 'plucked', 'mallets']);
const POLY_IDS = new Set([
  'string-ensemble', 'horn-section', 'synth-pad', 'synth-pluck', 'mellotron', 'koto', 'guzheng', 'pipa', 'oud', 'bouzouki',
  'balalaika', 'santoor', 'hammered-dulcimer', 'gayageum', 'kalimba', 'steel-drums', 'gamelan',
]);
const BASS_IDS = new Set(['double-bass', 'tuba', 'synth-bass']);

export function isPitched(ins: Instrument): boolean {
  return ins.midi.kind === 'pitched';
}

/** 화음을 한 번에 낼 수 있는 악기. 단선율 악기에는 화음 패턴을 고를 수 없게 한다. */
export function isPolyphonic(ins: Instrument): boolean {
  return POLY_FAMILIES.has(ins.family) || POLY_IDS.has(ins.id);
}

export function patternsFor(ins: Instrument): typeof PATTERNS {
  const poly = isPolyphonic(ins);
  return PATTERNS.filter((p) => poly || !p.poly);
}

export function defaultPattern(ins: Instrument): PatternId {
  if (ins.family === 'bass' || BASS_IDS.has(ins.id)) return 'bass';
  if (ins.family === 'plucked') return 'strum';
  if (isPolyphonic(ins)) return 'block';
  return 'arpeggio';
}

// ─────────────────────────────────────────────────────────────
// 음이름과 조성
// ─────────────────────────────────────────────────────────────

const LETTER: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SHARPS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLATS = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];

const mod12 = (n: number) => ((n % 12) + 12) % 12;

export function tonicPc(tonic: KeyTonic): number {
  return parsePitchName(tonic) ?? 0;
}

function parsePitchName(name: string): number | null {
  const m = /^([A-G])([#b]?)$/.exec(name);
  if (!m) return null;
  const base = LETTER[m[1] ?? ''];
  if (base === undefined) return null;
  return mod12(base + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0));
}

/** 조표가 플랫 쪽인 조는 플랫으로, 아니면 샤프로 음이름을 쓴다. */
export function prefersFlats(tonic: KeyTonic, mode: Mode): boolean {
  if (mode === 'major' && tonic === 'F#') return false;
  const relativeMajor = mode === 'major' ? tonicPc(tonic) : mod12(tonicPc(tonic) + 3);
  return [5, 10, 3, 8, 1, 6].includes(relativeMajor);
}

export function pcName(pc: number, flats: boolean): string {
  return (flats ? FLATS : SHARPS)[mod12(pc)] ?? 'C';
}

export function keyLabel(score: Pick<Score, 'key'>): string {
  return `${score.key.tonic} ${score.key.mode}`;
}

export function noteName(midi: number, flats: boolean): string {
  return `${pcName(midi, flats)}${Math.floor(midi / 12) - 1}`;
}

// ─────────────────────────────────────────────────────────────
// 코드 기호
// ─────────────────────────────────────────────────────────────

interface Quality {
  suffixes: string[];
  iv: number[];
  minor: boolean;
  mark: string;
}

/** 지원하는 코드 성질. 이 표에 없는 기호는 오류로 표시되므로 존재하지 않는 코드가 산출물에 들어갈 수 없다. */
const QUALITIES: readonly Quality[] = [
  { suffixes: [''], iv: [0, 4, 7], minor: false, mark: '' },
  { suffixes: ['m', 'min', '-'], iv: [0, 3, 7], minor: true, mark: '' },
  { suffixes: ['5'], iv: [0, 7], minor: false, mark: '5' },
  { suffixes: ['7'], iv: [0, 4, 7, 10], minor: false, mark: '7' },
  { suffixes: ['maj7', 'M7', 'Δ', 'Δ7'], iv: [0, 4, 7, 11], minor: false, mark: 'maj7' },
  { suffixes: ['m7', 'min7', '-7'], iv: [0, 3, 7, 10], minor: true, mark: '7' },
  { suffixes: ['mMaj7', 'm(maj7)', 'mM7'], iv: [0, 3, 7, 11], minor: true, mark: '(maj7)' },
  { suffixes: ['dim', '°', 'o'], iv: [0, 3, 6], minor: true, mark: '°' },
  { suffixes: ['dim7', '°7', 'o7'], iv: [0, 3, 6, 9], minor: true, mark: '°7' },
  { suffixes: ['m7b5', 'ø', 'ø7'], iv: [0, 3, 6, 10], minor: true, mark: 'ø7' },
  { suffixes: ['aug', '+'], iv: [0, 4, 8], minor: false, mark: '+' },
  { suffixes: ['sus2'], iv: [0, 2, 7], minor: false, mark: 'sus2' },
  { suffixes: ['sus4', 'sus'], iv: [0, 5, 7], minor: false, mark: 'sus4' },
  { suffixes: ['7sus4', '7sus'], iv: [0, 5, 7, 10], minor: false, mark: '7sus4' },
  { suffixes: ['6'], iv: [0, 4, 7, 9], minor: false, mark: '6' },
  { suffixes: ['m6'], iv: [0, 3, 7, 9], minor: true, mark: '6' },
  { suffixes: ['add9'], iv: [0, 4, 7, 14], minor: false, mark: 'add9' },
  { suffixes: ['madd9'], iv: [0, 3, 7, 14], minor: true, mark: 'add9' },
  { suffixes: ['9'], iv: [0, 4, 7, 10, 14], minor: false, mark: '9' },
  { suffixes: ['maj9'], iv: [0, 4, 7, 11, 14], minor: false, mark: 'maj9' },
  { suffixes: ['m9'], iv: [0, 3, 7, 10, 14], minor: true, mark: '9' },
];

export const SUPPORTED_SUFFIXES = QUALITIES.map((q) => q.suffixes[0] ?? '').filter((s) => s !== '');

export interface Chord {
  /** 사용자가 쓴 기호 그대로 */
  symbol: string;
  root: number;
  /** 슬래시 코드의 베이스 음 (없으면 근음) */
  bass: number;
  iv: number[];
  minor: boolean;
  mark: string;
}

export function parseChord(symbol: string): Chord | null {
  const m = /^([A-G][#b]?)([^/]*)(?:\/([A-G][#b]?))?$/.exec(symbol);
  if (!m) return null;
  const root = parsePitchName(m[1] ?? '');
  if (root === null) return null;
  const q = QUALITIES.find((x) => x.suffixes.includes(m[2] ?? ''));
  if (!q) return null;
  const bass = m[3] !== undefined ? parsePitchName(m[3]) : root;
  if (bass === null) return null;
  return { symbol, root, bass, iv: q.iv, minor: q.minor, mark: q.mark };
}

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** 조성 안에서의 화성 기능 표기 (예: F minor에서 Db → VI) */
export function romanOf(chord: Chord, key: Score['key']): string {
  const rel = mod12(chord.root - tonicPc(key.tonic));
  const scale = key.mode === 'major' ? MAJOR_SCALE : MINOR_SCALE;
  let degree = scale.indexOf(rel);
  let acc = '';
  if (degree < 0) {
    degree = scale.indexOf(mod12(rel + 1));
    acc = 'b';
    if (degree < 0) {
      degree = scale.indexOf(mod12(rel - 1));
      acc = '#';
    }
  }
  const base = ROMAN[degree] ?? '?';
  const numeral = chord.minor ? base.toLowerCase() : base;
  return `${acc}${numeral}${chord.mark}${slashFigure(chord, key)}`;
}

function slashFigure(chord: Chord, key: Score['key']): string {
  if (chord.bass === chord.root) return '';
  const rel = mod12(chord.bass - chord.root);
  const has = chord.iv.some((i) => mod12(i) === rel);
  if (has && (rel === 3 || rel === 4)) return '/3';
  if (has && rel >= 6 && rel <= 8) return '/5';
  if (has && (rel === 10 || rel === 11)) return '/7';
  return `/${pcName(chord.bass, prefersFlats(key.tonic, key.mode))}`;
}

/** 조성의 다이아토닉 코드. 단조에는 화성단음계의 V도 함께 준다. */
export function diatonicChords(key: Score['key'], sevenths: boolean): { symbol: string; roman: string }[] {
  const scale = key.mode === 'major' ? MAJOR_SCALE : MINOR_SCALE;
  const t = tonicPc(key.tonic);
  const flats = prefersFlats(key.tonic, key.mode);
  const out: { symbol: string; roman: string }[] = [];
  const at = (i: number) => (scale[i % 7] ?? 0) + (i >= 7 ? 12 : 0);
  for (let d = 0; d < 7; d++) {
    const third = mod12(at(d + 2) - at(d));
    const fifth = mod12(at(d + 4) - at(d));
    const seventh = mod12(at(d + 6) - at(d));
    let suffix = third === 4 ? (fifth === 8 ? 'aug' : '') : fifth === 6 ? 'dim' : 'm';
    if (sevenths) {
      if (third === 4 && fifth === 7) suffix = seventh === 11 ? 'maj7' : '7';
      else if (third === 3 && fifth === 7) suffix = 'm7';
      else if (third === 3 && fifth === 6) suffix = seventh === 10 ? 'm7b5' : 'dim7';
    }
    out.push(named(t + (scale[d] ?? 0), suffix, flats, key));
    if (key.mode === 'minor' && d === 4) out.push(named(t + 7, sevenths ? '7' : '', flats, key));
  }
  return out;
}

function named(pc: number, suffix: string, flats: boolean, key: Score['key']): { symbol: string; roman: string } {
  const symbol = `${pcName(pc, flats)}${suffix}`;
  const chord = parseChord(symbol);
  return { symbol, roman: chord ? romanOf(chord, key) : '?' };
}

// ─────────────────────────────────────────────────────────────
// 진행 프리셋 — 으뜸음 기준 반음 오프셋으로 적어 두고 고른 조로 옮긴다
// ─────────────────────────────────────────────────────────────

export interface Preset {
  id: string;
  ko: string;
  mode: Mode;
  /** 마디마다 [으뜸음 기준 반음, 코드 성질 접미사] */
  bars: [number, string][];
}

export const PRESETS: readonly Preset[] = [
  { id: 'pop', ko: 'I–V–vi–IV 팝', mode: 'major', bars: [[0, ''], [7, ''], [9, 'm'], [5, '']] },
  { id: '50s', ko: 'I–vi–IV–V 50년대', mode: 'major', bars: [[0, ''], [9, 'm'], [5, ''], [7, '']] },
  { id: 'canon', ko: '캐논 진행', mode: 'major', bars: [[0, ''], [7, ''], [9, 'm'], [4, 'm'], [5, ''], [0, ''], [5, ''], [7, '']] },
  { id: 'two-five', ko: 'ii–V–I 재즈', mode: 'major', bars: [[2, 'm7'], [7, '7'], [0, 'maj7'], [0, 'maj7']] },
  { id: 'cinematic', ko: 'i–VI–III–VII 시네마틱', mode: 'minor', bars: [[0, 'm'], [8, ''], [3, ''], [10, '']] },
  { id: 'andalusian', ko: 'i–VII–VI–V 안달루시아', mode: 'minor', bars: [[0, 'm'], [10, ''], [8, ''], [7, '']] },
  { id: 'ballad', ko: 'i–iv–VII–III 단조 발라드', mode: 'minor', bars: [[0, 'm'], [5, 'm'], [10, ''], [3, '']] },
  {
    id: 'blues', ko: '12마디 블루스', mode: 'major',
    bars: [[0, '7'], [0, '7'], [0, '7'], [0, '7'], [5, '7'], [5, '7'], [0, '7'], [0, '7'], [7, '7'], [5, '7'], [0, '7'], [7, '7']],
  },
];

export function presetChart(p: Preset, tonic: KeyTonic): string {
  const flats = prefersFlats(tonic, p.mode);
  return p.bars.map(([off, suf]) => `${pcName(tonicPc(tonic) + off, flats)}${suf}`).join(' | ');
}

// ─────────────────────────────────────────────────────────────
// 차트 파싱
// ─────────────────────────────────────────────────────────────

export type Token =
  | { kind: 'chord'; text: string; chord: Chord }
  | { kind: 'hold'; text: string }
  | { kind: 'repeat'; text: string }
  | { kind: 'rest'; text: string }
  | { kind: 'error'; text: string; message: string };

export function parseChart(chart: string): Token[][] {
  const bars = chart
    .split('|')
    .map((b) => b.trim())
    .filter((b, i, all) => b.length > 0 || (i > 0 && i < all.length - 1));
  return bars.map((bar) => {
    const words = bar.split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0) return [{ kind: 'hold', text: '.' }];
    return words.map((w): Token => {
      if (w === '.' || w === '-') return { kind: 'hold', text: w };
      if (w === '%') return { kind: 'repeat', text: w };
      if (/^n\.?c\.?$/i.test(w)) return { kind: 'rest', text: w };
      const chord = parseChord(w);
      if (chord) return { kind: 'chord', text: w, chord };
      return { kind: 'error', text: w, message: /^[A-G]/.test(w) ? `지원하지 않는 코드 성질: ${w}` : `코드가 아님: ${w}` };
    });
  });
}

/** 차트 안의 코드만 반음 단위로 옮긴다. 구분자와 코드 성질 표기는 그대로 둔다. */
export function transposeChart(chart: string, semis: number, flats: boolean): string {
  return chart
    .split(/(\s+|\|)/)
    .map((tok) => {
      const chord = parseChord(tok);
      if (!chord) return tok;
      const suffix = /^[A-G][#b]?([^/]*)/.exec(tok)?.[1] ?? '';
      const bass = chord.bass !== chord.root ? `/${pcName(chord.bass + semis, flats)}` : '';
      return `${pcName(chord.root + semis, flats)}${suffix}${bass}`;
    })
    .join('');
}

export function tonicFromPc(pc: number): KeyTonic {
  return KEY_TONICS[mod12(pc)] ?? 'C';
}

export function chartErrors(chart: string): string[] {
  return parseChart(chart)
    .flat()
    .flatMap((t) => (t.kind === 'error' ? [t.message] : []));
}

// ─────────────────────────────────────────────────────────────
// 타임라인
// ─────────────────────────────────────────────────────────────

export interface MeterInfo {
  barTicks: number;
  /** 박(펄스) 길이 — 4/4·3/4는 4분음표, 6/8은 8분음표 */
  pulse: number;
  pulses: number;
  strong: number[];
  num: number;
  den: number;
}

export function meterInfo(meter: Meter): MeterInfo {
  if (meter === '3/4') return { barTicks: PPQ * 3, pulse: PPQ, pulses: 3, strong: [0], num: 3, den: 4 };
  if (meter === '6/8') return { barTicks: PPQ * 3, pulse: PPQ / 2, pulses: 6, strong: [0, 3], num: 6, den: 8 };
  return { barTicks: PPQ * 4, pulse: PPQ, pulses: 4, strong: [0, 2], num: 4, den: 4 };
}

export interface Slot {
  start: number;
  dur: number;
  chord: Chord | null;
  section: number;
  pass: number;
  bar: number;
  /** 연주 전체에서의 마디 번호 (0부터) */
  globalBar: number;
}

export interface BarMark {
  tick: number;
  section: number;
  pass: number;
  bar: number;
}

export function timeline(score: Score): { slots: Slot[]; bars: BarMark[]; totalTicks: number } {
  const m = meterInfo(score.meter);
  const slots: Slot[] = [];
  const bars: BarMark[] = [];
  let tick = 0;
  let globalBar = 0;
  let prev: Chord | null = null;
  score.sections.forEach((sec, si) => {
    const parsed = parseChart(sec.chart);
    for (let pass = 0; pass < sec.repeat; pass++) {
      parsed.forEach((tokens, bi) => {
        bars.push({ tick, section: si, pass, bar: bi });
        const step = m.barTicks / tokens.length;
        tokens.forEach((tok, ti) => {
          const start = Math.round(tick + ti * step);
          const end = Math.round(tick + (ti + 1) * step);
          const last = slots[slots.length - 1];
          if (tok.kind === 'hold' || tok.kind === 'error') {
            if (last && last.start + last.dur === start) last.dur = end - last.start;
            else slots.push({ start, dur: end - start, chord: null, section: si, pass, bar: bi, globalBar });
            return;
          }
          const chord = tok.kind === 'chord' ? tok.chord : tok.kind === 'repeat' ? prev : null;
          slots.push({ start, dur: end - start, chord, section: si, pass, bar: bi, globalBar });
          if (tok.kind === 'chord') prev = tok.chord;
        });
        tick += m.barTicks;
        globalBar += 1;
      });
    }
  });
  return { slots, bars, totalTicks: tick };
}

// ─────────────────────────────────────────────────────────────
// 보이싱
// ─────────────────────────────────────────────────────────────

export interface Voicing {
  bass: number | null;
  upper: number[];
}

function chordPcs(chord: Chord): number[] {
  const seen = new Set<number>();
  const out: number[] = [];
  for (const i of chord.iv) {
    const pc = mod12(chord.root + i);
    if (!seen.has(pc)) {
      seen.add(pc);
      out.push(pc);
    }
  }
  return out;
}

function stack(pcs: number[], from: number): number[] {
  const notes: number[] = [];
  let floor = from;
  for (const pc of pcs) {
    let n = floor + mod12(pc - floor);
    if (notes.length > 0 && n <= (notes[notes.length - 1] ?? 0)) n += 12;
    notes.push(n);
    floor = n;
  }
  return notes;
}

function rangePenalty(notes: number[], ins: Instrument): number {
  let p = 0;
  for (const n of notes) {
    p += Math.max(0, ins.range.lowMidi - n, n - ins.range.highMidi) * 100;
    p += Math.max(0, ins.range.sweetLowMidi - n, n - ins.range.sweetHighMidi) * 2;
  }
  return p;
}

function movement(a: number[], b: number[]): number {
  return b.reduce((sum, n) => sum + Math.min(...a.map((p) => Math.abs(p - n))), 0);
}

/** 옥타브를 음역 끝까지 밀어도 기준점은 음역 안쪽에 머물게 한다. */
function clampCenter(center: number, ins: Instrument): number {
  const { lowMidi: lo, highMidi: hi } = ins.range;
  const margin = Math.min(6, Math.floor((hi - lo) / 4));
  return Math.max(lo + margin, Math.min(hi - margin, center));
}

function centerOf(ins: Instrument, octave: number, bias = 0.5): number {
  const { sweetLowMidi: sl, sweetHighMidi: sh } = ins.range;
  return clampCenter(Math.round(sl + (sh - sl) * bias) + octave * 12, ins);
}

/** MIDI에 그 악기가 낼 수 없는 음이 들어가지 않도록, 음역 밖 음은 옥타브를 접어 넣는다(음이름은 그대로라 코드음이 유지된다). */
function foldIntoRange(midi: number, ins: Instrument): number {
  let n = midi;
  while (n < ins.range.lowMidi) n += 12;
  while (n > ins.range.highMidi) n -= 12;
  return n < ins.range.lowMidi ? ins.range.lowMidi : n;
}

function pickUpper(pcs: number[], ins: Instrument, center: number, prev: number[] | null, firstPc: number | null): number[] {
  let best: number[] = [];
  let bestScore = Infinity;
  for (let r = 0; r < pcs.length; r++) {
    const rotated = [...pcs.slice(r), ...pcs.slice(0, r)];
    if (firstPc !== null && rotated[0] !== firstPc) continue;
    for (let base = center - 18; base <= center + 6; base++) {
      if (mod12(base) !== rotated[0]) continue;
      const notes = stack(rotated, base);
      const mid = ((notes[0] ?? 0) + (notes[notes.length - 1] ?? 0)) / 2;
      const lead = prev && prev.length > 0 ? movement(prev, notes) : Math.abs(mid - center) * 1.5 + r * 0.5;
      const score = rangePenalty(notes, ins) + lead;
      if (score < bestScore) {
        bestScore = score;
        best = notes;
      }
    }
  }
  return best;
}

/**
 * 자리바꿈과 옥타브 후보 가운데 음역 안에 들고, voiceLeading이면 앞 화음에서 가장 적게 움직이는 배치를 고른다.
 * 입력이 같으면 결과도 항상 같다. 베이스 음을 따로 둘 수 없으면 슬래시 코드의 베이스를 맨 아래 성부로 내린다.
 */
export function voiceChord(chord: Chord, ins: Instrument, octave: number, prev: number[] | null, maxBassGap: number): Voicing {
  const pcs = chordPcs(chord);
  const center = centerOf(ins, octave, 0.55);
  const slash = chord.bass !== chord.root;
  const forced = slash && !pcs.includes(chord.bass) ? [chord.bass, ...pcs] : pcs;
  if (maxBassGap > 0) {
    const upper = pickUpper(pcs, ins, center, prev, null);
    const lowest = upper[0];
    if (lowest !== undefined) {
      for (let n = lowest - 3; n >= ins.range.lowMidi && n >= lowest - maxBassGap; n--) {
        if (mod12(n) === chord.bass) return { bass: n, upper };
      }
    }
    if (!slash) return { bass: null, upper };
  }
  return { bass: null, upper: pickUpper(forced, ins, center, prev, slash ? chord.bass : null) };
}

// ─────────────────────────────────────────────────────────────
// 컴파일 — Score를 파트별 음표로
// ─────────────────────────────────────────────────────────────

export interface NoteEvent {
  part: number;
  tick: number;
  dur: number;
  midi: number;
  vel: number;
}

export interface Compiled {
  slots: Slot[];
  bars: BarMark[];
  totalTicks: number;
  notes: NoteEvent[];
  /** 파트별·슬롯별 보이싱 (화면 표시용) */
  voicings: (Voicing | null)[][];
  meter: MeterInfo;
}

const STRUM_GAP = Math.round(PPQ / 40);

export function compile(score: Score, instruments: (id: string) => Instrument | undefined): Compiled {
  const tl = timeline(score);
  const m = meterInfo(score.meter);
  const notes: NoteEvent[] = [];
  const voicings: (Voicing | null)[][] = [];

  score.parts.forEach((part, pi) => {
    const ins = instruments(part.instrument);
    const row: (Voicing | null)[] = [];
    voicings.push(row);
    if (!ins || !isPitched(ins)) return;
    const pattern = PATTERNS.find((p) => p.id === part.pattern && (isPolyphonic(ins) || !p.poly))?.id ?? defaultPattern(ins);
    const add = (tick: number, dur: number, midi: number, vel: number) => {
      if (part.muted) return;
      notes.push({ part: pi, tick, dur: Math.max(10, Math.round(dur)), midi: foldIntoRange(midi, ins), vel: Math.max(1, Math.min(127, Math.round(vel * (part.velocity / 100)))) });
    };
    let prevUpper: number[] | null = null;
    let melodyPrev: number | null = null;
    let bassPrev: number | null = null;
    let direction = 1;

    tl.slots.forEach((slot, si) => {
      const chord = slot.chord;
      if (!chord) {
        row.push(null);
        return;
      }
      const chordal = pattern === 'block' || pattern === 'strum' || pattern === 'comp';
      const raw = voiceChord(chord, ins, part.octave, score.voiceLeading ? prevUpper : null, chordal ? 24 : pattern === 'arpeggio' ? 12 : 0);
      const v: Voicing = { bass: raw.bass === null ? null : foldIntoRange(raw.bass, ins), upper: raw.upper.map((n) => foldIntoRange(n, ins)) };
      prevUpper = v.upper;
      row.push(v);
      const all = v.bass !== null ? [v.bass, ...v.upper] : v.upper;
      const end = slot.start + slot.dur;
      const pulseAt = (t: number) => Math.round((t % m.barTicks) / m.pulse);
      const strong = (t: number) => m.strong.includes(pulseAt(t));
      const waltz = m.num === 3 && m.den === 4;

      if (pattern === 'block') {
        for (const n of all) add(slot.start, slot.dur - 12, n, 84);
        return;
      }

      if (pattern === 'strum') {
        const hits: number[] = [];
        for (let t = slot.start; t < end - 1; t += m.pulse) {
          if (m.den === 8 && ![0, 2, 3, 5].includes(pulseAt(t))) continue;
          hits.push(t);
        }
        hits.forEach((t, hi) => {
          const next = hits[hi + 1] ?? end;
          const up = !strong(t);
          const order = up ? [...all].reverse() : all;
          order.forEach((n, k) => add(t + k * STRUM_GAP, next - t - k * STRUM_GAP - 8, n, (strong(t) ? 96 : 70) - k * 2));
        });
        return;
      }

      if (pattern === 'comp') {
        const eighth = PPQ / 2;
        const spots = waltz ? [2, 4] : m.den === 8 ? [0, 3] : [0, 3, 6];
        for (let t = slot.start; t < end - 1; t += eighth) {
          const e = Math.round((t % m.barTicks) / eighth);
          if (waltz && e === 0 && v.bass !== null) add(t, PPQ * 0.9, v.bass, 92);
          if (!spots.includes(e)) continue;
          for (const n of waltz ? v.upper : all) add(t, eighth * 0.75, n, e === 0 ? 96 : 82);
        }
        return;
      }

      if (pattern === 'arpeggio') {
        const seq = [...all];
        const root = v.upper[0];
        if (v.upper.length === 3 && root !== undefined && root + 12 <= ins.range.highMidi) seq.push(root + 12);
        const bounce = [...seq, ...seq.slice(1, -1).reverse()];
        const step = PPQ / 2;
        let k = 0;
        for (let t = slot.start; t < end - 1; t += step, k++) {
          const n = bounce[k % bounce.length];
          if (n !== undefined) add(t, step * 0.92, n, strong(t) ? 94 : 76);
        }
        return;
      }

      if (pattern === 'bass') {
        const anchor = clampCenter(Math.round(ins.range.lowMidi + (ins.range.sweetLowMidi - ins.range.lowMidi) * 0.5 + 5) + part.octave * 12, ins);
        const root = nearestPc(chord.bass, bassPrev === null ? anchor : Math.round((bassPrev + anchor) / 2), ins);
        bassPrev = root;
        const fifthUp = root + 7 <= ins.range.highMidi ? root + 7 : root - 5 >= ins.range.lowMidi ? root - 5 : root;
        const nextChord = tl.slots[si + 1]?.chord;
        const beats: number[] = [];
        const beat = m.den === 8 ? m.pulse * 3 : m.pulse;
        for (let t = slot.start; t < end - 1; t += beat) beats.push(t);
        beats.forEach((t, bi) => {
          let n = root;
          if (bi > 0) n = bi % 2 === 0 ? root : fifthUp;
          if (bi === beats.length - 1 && beats.length >= 3 && nextChord && nextChord.bass !== chord.bass) {
            const nextRoot = nearestPc(nextChord.bass, root, ins);
            n = nextRoot > root && nextRoot - 1 >= ins.range.lowMidi ? nextRoot - 1 : nextRoot + 1;
          }
          add(t, beat * 0.9, n, bi === 0 ? 100 : 84);
        });
        return;
      }

      // melody — 코드음만 쓰는 두 음짜리 가이드 선율. 너무 멀어지면 가운데로 방향을 튼다
      const center = centerOf(ins, part.octave, 0.65);
      const pcs = new Set(chordPcs(chord));
      const tones: number[] = [];
      for (let n = center - 12; n <= center + 12; n++) if (pcs.has(mod12(n)) && n >= ins.range.lowMidi && n <= ins.range.highMidi) tones.push(n);
      if (tones.length === 0) return;
      const from = melodyPrev ?? center;
      const first = [...tones].sort((a, b) => Math.abs(a - from) - Math.abs(b - from) || b - a)[0] ?? center;
      if (first > center + 5) direction = -1;
      else if (first < center - 5) direction = 1;
      const halves = slot.dur >= m.pulse * 2;
      if (!halves) {
        add(slot.start, slot.dur * 0.95, first, 100);
        melodyPrev = first;
        return;
      }
      const idx = tones.indexOf(first);
      const second = tones[idx + direction] ?? tones[idx - direction] ?? first;
      const half = Math.round(slot.dur / 2 / m.pulse) * m.pulse;
      add(slot.start, half * 0.95, first, 100);
      add(slot.start + half, (slot.dur - half) * 0.95, second, 90);
      melodyPrev = second;
      direction = -direction;
    });
  });

  notes.sort((a, b) => a.tick - b.tick || a.part - b.part || a.midi - b.midi);
  return { slots: tl.slots, bars: tl.bars, totalTicks: tl.totalTicks, notes, voicings, meter: m };
}

function nearestPc(pc: number, target: number, ins: Instrument): number {
  let best = target;
  let bestD = Infinity;
  for (let n = target - 7; n <= target + 7; n++) {
    if (mod12(n) !== pc) continue;
    const d = Math.abs(n - target) + (n < ins.range.lowMidi || n > ins.range.highMidi ? 100 : 0);
    if (d < bestD) {
      bestD = d;
      best = n;
    }
  }
  return best;
}

// ─────────────────────────────────────────────────────────────
// 산출물
// ─────────────────────────────────────────────────────────────

export function ticksToSeconds(ticks: number, bpm: number): number {
  return (ticks / PPQ) * (60 / bpm);
}

export function scoreMidi(score: Score, compiled: Compiled, instruments: (id: string) => Instrument | undefined): Uint8Array {
  const flats = prefersFlats(score.key.tonic, score.key.mode);
  const markers = new Track(0);
  compiled.bars.forEach((b) => {
    if (b.bar === 0) {
      const sec = score.sections[b.section];
      if (sec) markers.marker(b.tick, sec.repeat > 1 ? `${sec.tag} ${b.pass + 1}/${sec.repeat}` : sec.tag);
    }
  });
  compiled.slots.forEach((s) => {
    if (s.chord) markers.text(s.start, displayChord(s.chord, flats));
  });
  const tracks = score.parts.map((p, i) => {
    const ins = instruments(p.instrument);
    const pattern = PATTERNS.find((x) => x.id === p.pattern);
    const t = new Track(i, `${ins?.nameEn ?? p.instrument} — ${pattern?.en ?? p.pattern}`);
    for (const n of compiled.notes) if (n.part === i) t.note(n.tick, n.midi, n.dur, n.vel);
    return t;
  });
  return encodeSmf(tracks, { name: `${keyLabel(score)} · ${score.bpm} BPM`, bpm: score.bpm, meter: [compiled.meter.num, compiled.meter.den], markers });
}

/** 사용자가 쓴 철자를 살리되, 같은 코드가 다른 철자로 섞이지 않도록 조의 철자로 맞춘다. */
export function displayChord(chord: Chord, flats: boolean): string {
  const m = /^([A-G][#b]?)([^/]*)/.exec(chord.symbol);
  const suffix = m?.[2] ?? '';
  const bass = chord.bass !== chord.root ? `/${pcName(chord.bass, flats)}` : '';
  return `${pcName(chord.root, flats)}${suffix}${bass}`;
}

/** 섹션 하나의 코드 흐름 (같은 코드가 이어지면 한 번만) */
export function sectionChords(section: Section, flats: boolean): string[] {
  const out: string[] = [];
  let prev = '';
  for (const tok of parseChart(section.chart).flat()) {
    let name = '';
    if (tok.kind === 'chord') name = displayChord(tok.chord, flats);
    else if (tok.kind === 'rest') name = 'N.C.';
    else if (tok.kind === 'repeat') name = prev;
    else continue;
    if (name && name !== out[out.length - 1]) out.push(name);
    if (tok.kind === 'chord') prev = name;
  }
  return out;
}

export function scoreSummary(score: Score): string {
  const flats = prefersFlats(score.key.tonic, score.key.mode);
  const body = score.sections
    .map((s) => `${s.tag}${s.repeat > 1 ? ` ×${s.repeat}` : ''}: ${sectionChords(s, flats).join(' - ')}`)
    .join(' / ');
  return `${keyLabel(score)} · ${score.bpm} BPM · ${score.meter} · ${body}`;
}

export function rangeText(ins: Instrument): string {
  return `${midiToNote(ins.range.lowMidi)}–${midiToNote(ins.range.highMidi)}`;
}

let seq = 0;
export function newId(prefix: string): string {
  seq += 1;
  return `${prefix}${Date.now().toString(36)}${seq.toString(36)}`;
}

export function defaultScore(ins: Instrument, bpm: number): Score {
  return {
    key: { tonic: 'C', mode: 'major' },
    bpm,
    meter: '4/4',
    sections: [
      { id: newId('s'), tag: 'Intro', chart: 'C | G | Am | F', repeat: 1 },
      { id: newId('s'), tag: 'Verse', chart: 'C | G | Am | F', repeat: 2 },
    ],
    parts: [{ id: newId('p'), instrument: ins.id, pattern: defaultPattern(ins), octave: 0, velocity: 92, muted: false }],
    voiceLeading: true,
    genre: '',
    mood: '',
  };
}
