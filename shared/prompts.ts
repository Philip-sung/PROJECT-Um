import type { Instrument, TestId } from './schema';
import { midiToNote } from './notes';
import { PATTERNS, keyLabel, prefersFlats, sectionChords, type Score } from './score';

/** 설계안의 기본 Exclude 목록 */
export const BASE_EXCLUDE = [
  'vocals',
  'singing',
  'backing vocals',
  'drums',
  'percussion',
  'piano',
  'keyboards',
  'synthesizers',
  'orchestral backing',
  'layered instrumentation',
  'accompaniment',
  'ensemble',
  'duet',
  'other instruments',
];

export interface PromptOptions {
  bpm: number;
  dry: boolean;
  /** 혼동 악기(confusedWith)의 이름을 Exclude에 자동 추가 */
  excludeConfusable: boolean;
  /** T2: full | low | mid | high */
  register: 'full' | 'low' | 'mid' | 'high';
  /** T3/T4/T5에서 고른 항목 id. 'tour' 는 전체 순회 */
  itemId: string;
}

export interface BuiltPrompt {
  style: string;
  exclude: string;
}

export interface RegisterBand {
  id: 'low' | 'mid' | 'high';
  lowMidi: number;
  highMidi: number;
  label: string;
}

/** 음역을 3등분해 저·중·고 음역의 실제 음이름을 계산한다. */
export function registerBands(ins: Instrument): RegisterBand[] {
  const { lowMidi, highMidi } = ins.range;
  const span = highMidi - lowMidi;
  const a = lowMidi + Math.round(span / 3);
  const b = lowMidi + Math.round((2 * span) / 3);
  const band = (id: RegisterBand['id'], lo: number, hi: number): RegisterBand => ({
    id,
    lowMidi: lo,
    highMidi: hi,
    label: `${midiToNote(lo)}–${midiToNote(hi)}`,
  });
  return [band('low', lowMidi, a), band('mid', a + 1, b), band('high', b + 1, highMidi)];
}

function sentence(s: string): string {
  const t = s.trim();
  if (t.length === 0) return '';
  const cap = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?]$/.test(cap) ? cap : `${cap}.`;
}

function head(ins: Instrument): string {
  const n = ins.suno.noun;
  return `Solo ${n} performance. Only one ${n} is playing.`;
}

function tail(opts: PromptOptions): string {
  const room = opts.dry
    ? 'Dry, close-miked studio recording, minimal reverb, no layered instruments.'
    : 'Natural room ambience, no layered instruments.';
  return `${room} Instrumental, no vocals. ${opts.bpm} BPM.`;
}

export function buildExclude(ins: Instrument, all: Instrument[], confusable: boolean): string {
  const remove = new Set(ins.suno.excludeRemove.map((s) => s.toLowerCase()));
  const items = BASE_EXCLUDE.filter((x) => !remove.has(x));
  const extra = [...ins.suno.excludeAdd];
  if (confusable) {
    const head = (noun: string) => noun.toLowerCase().trim().split(/\s+/).pop() ?? '';
    for (const c of ins.confusedWith) {
      const other = all.find((x) => x.id === c.id);
      // 머리 명사가 같은 형제 악기(fretless bass ↔ electric bass, classical ↔ acoustic guitar)를
      // 제외하면 Suno가 목표 악기 자체를 억누를 수 있으므로 자동 제외에서 뺀다.
      if (other && head(other.suno.noun) !== head(ins.suno.noun)) extra.push(other.suno.noun);
    }
  }
  const seen = new Set<string>();
  const merged = [...items, ...extra].filter((x) => {
    const k = x.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  const text = merged.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function testBody(ins: Instrument, test: TestId, opts: PromptOptions): string {
  const n = ins.suno.noun;
  const pitched = ins.midi.kind === 'pitched';
  const sweet = ins.range.sweetSpot;
  switch (test) {
    case 'timbre':
      return pitched
        ? `Play isolated single notes followed by a simple short melody in the ${sweet} range, demonstrating the ${n}'s natural tone, attack and decay. Tone: ${ins.suno.descriptor}.`
        : `Play isolated single hits followed by a simple short pattern, demonstrating the ${n}'s natural tone, attack and decay. Tone: ${ins.suno.descriptor}.`;
    case 'register': {
      if (ins.suno.registerOverride) return sentence(ins.suno.registerOverride);
      if (!pitched) {
        return `Play from the lowest, deepest sounds the ${n} can make to the highest and brightest, one at a time, clearly separated.`;
      }
      if (opts.register === 'full') {
        return `Play a slow scale that climbs from the lowest note (${ins.range.low}) to the highest (${ins.range.high}), then a short phrase in the low, middle and high registers so the change in tone is clearly audible.`;
      }
      const band = registerBands(ins).find((b) => b.id === opts.register);
      const label = band?.label ?? sweet;
      const word = opts.register === 'low' ? 'low' : opts.register === 'mid' ? 'middle' : 'high';
      return `Stay entirely in the ${word} register (${label}) and play a slow, expressive phrase that shows how the ${n} sounds there.`;
    }
    case 'articulation': {
      if (opts.itemId === 'tour') {
        const names = ins.articulations.map((a) => a.name.toLowerCase()).join(', then ');
        return `Demonstrate one playing technique at a time, clearly separated by short pauses: ${names}.`;
      }
      const a = ins.articulations.find((x) => x.id === opts.itemId) ?? ins.articulations[0];
      return a ? `${sentence(a.suno)} Repeat a short phrase several times so the technique is clearly audible.` : '';
    }
    case 'dynamics': {
      const d = ins.dynamics.techniques.find((x) => x.id === opts.itemId) ?? ins.dynamics.techniques[0];
      return d ? sentence(d.suno) : '';
    }
    case 'role': {
      const r = ins.roles.find((x) => x.id === opts.itemId) ?? ins.roles[0];
      return r ? sentence(r.suno) : '';
    }
  }
}

export function buildTestPrompt(ins: Instrument, all: Instrument[], test: TestId, opts: PromptOptions): BuiltPrompt {
  const style = [head(ins), testBody(ins, test, opts), tail(opts)].filter((s) => s.length > 0).join(' ');
  return { style, exclude: buildExclude(ins, all, opts.excludeConfusable) };
}

export function buildSoundsPrompt(
  ins: Instrument,
  kind: 'oneShot' | 'loop',
  opts: { bpm: number; midi: number },
): string {
  const n = ins.suno.noun;
  if (kind === 'oneShot') {
    const pitch = ins.midi.kind === 'pitched' ? ` at ${midiToNote(opts.midi)}` : '';
    return `One single ${n} note${pitch}, ${ins.suno.descriptor}, natural attack with the full decay and release, dry studio recording, no other instruments.`;
  }
  return `Solo ${n} loop: ${ins.suno.loop}, ${ins.suno.descriptor}, ${opts.bpm} BPM, dry studio recording, no other instruments.`;
}

// ─────────────────────────────────────────────────────────────
// 코드 랩 — Score 하나에서 세 갈래 Suno 입력을 만든다
// ─────────────────────────────────────────────────────────────

export interface ScorePrompt {
  /** Custom Mode · Cover의 Style: 장르 → 분위기 → 악기·역할 → BPM → 조 (앞쪽 태그일수록 강하게 반영된다) */
  style: string;
  /** 연주곡이어도 섹션 구조와 코드를 전달하는 태그 */
  lyrics: string;
  exclude: string;
  /** MIDI를 올리는 Simple Mode의 곡 설명 */
  simple: string;
  /** 독주(파트 하나)인가 */
  solo: boolean;
  /** 편성·장르와 부딪혀 Exclude에서 뺀 항목 */
  dropped: string[];
  /** Suno Studio 채팅창에 파트(MIDI 트랙)마다 넣을 문장 */
  studio: { label: string; text: string }[];
}

/** 편성에 실제로 들어간 악기를 빼지 않도록, 편성이 여럿이면 합주를 막는 항목을 걷어낸다. */
const ENSEMBLE_WORDS = new Set(['orchestral backing', 'layered instrumentation', 'accompaniment', 'ensemble', 'duet', 'other instruments']);

const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 0);
const stem = (w: string) => w.replace(/(al|s|a|e)$/, '');

/**
 * Exclude 후보 가운데 지금 편성·장르와 부딪히는 것을 걸러 낸다.
 * - 편성 악기 이름 그대로, 또는 그 머리 명사(guitar, ensemble …)
 * - 편성 악기 이름의 수식어로 시작하는 것 (string ensemble이 있으면 string section·string quartet)
 * - 장르·분위기에 이미 들어 있는 말 (cinematic orchestral이면 orchestra)
 * 같은 머리 명사의 형제 악기(classical guitar 편성의 steel-string guitar)는 카탈로그가 일부러 넣은 구분이라 남긴다.
 */
export function buildScoreExclude(members: Instrument[], all: Instrument[], confusable: boolean, styleText = ''): { text: string; dropped: string[] } {
  const nouns = new Set(members.map((m) => m.suno.noun.toLowerCase()));
  const heads = new Set(members.map((m) => words(m.suno.noun).pop() ?? ''));
  const modifiers = new Set(members.flatMap((m) => words(m.suno.noun).slice(0, -1).map(stem)));
  const styleStems = new Set(words(styleText).map(stem));
  const remove = new Set(members.flatMap((m) => m.suno.excludeRemove.map((s) => s.toLowerCase())));
  const solo = members.length <= 1;
  const items: string[] = BASE_EXCLUDE.filter((x) => !remove.has(x) && (solo || !ENSEMBLE_WORDS.has(x)));
  for (const m of members) items.push(...m.suno.excludeAdd);
  if (confusable) {
    for (const m of members) {
      const head = words(m.suno.noun).pop() ?? '';
      for (const c of m.confusedWith) {
        const other = all.find((x) => x.id === c.id);
        if (other && (words(other.suno.noun).pop() ?? '') !== head) items.push(other.suno.noun);
      }
    }
  }
  const seen = new Set<string>();
  const dropped: string[] = [];
  const merged = items.filter((x) => {
    const k = x.toLowerCase();
    if (seen.has(k)) return false;
    seen.add(k);
    const ws = words(k).map(stem);
    const clash =
      nouns.has(k) ||
      heads.has(k) ||
      modifiers.has(ws[0] ?? '') ||
      (ws.length > 0 && ws.every((w) => styleStems.has(w)));
    if (clash) dropped.push(x);
    return !clash;
  });
  const text = merged.join(', ');
  return { text: text.charAt(0).toUpperCase() + text.slice(1), dropped };
}

export function buildScorePrompt(score: Score, all: Instrument[], confusable: boolean): ScorePrompt {
  const byId = new Map(all.map((i) => [i.id, i]));
  const live = score.parts.filter((p) => !p.muted && byId.has(p.instrument));
  const members = live.map((p) => byId.get(p.instrument)).filter((i): i is Instrument => i !== undefined);
  const solo = live.length <= 1;
  const role = (pattern: string) => PATTERNS.find((x) => x.id === pattern)?.en ?? pattern;
  const roles = live.map((p) => `${solo ? 'solo ' : ''}${byId.get(p.instrument)?.suno.noun ?? p.instrument} ${role(p.pattern)}`);
  const key = keyLabel(score);
  const meter = score.meter === '4/4' ? '' : `${score.meter} time`;
  const genre = score.genre.trim();
  const mood = score.mood.trim();
  const style = [genre, mood, ...roles, `${score.bpm} BPM`, key, meter, 'instrumental'].filter((s) => s.length > 0).join(', ');

  const flats = prefersFlats(score.key.tonic, score.key.mode);
  const lines = ['[Instrumental]'];
  for (const sec of score.sections) {
    const chords = sectionChords(sec, flats);
    if (chords.length === 0) continue;
    for (let i = 0; i < sec.repeat; i++) lines.push(`[${sec.tag}] [${chords.join(' - ')}]`);
  }

  const first = live[0];
  const who =
    solo && first
      ? `Only one ${byId.get(first.instrument)?.suno.noun ?? 'instrument'} plays, as ${role(first.pattern)}.`
      : `The band is exactly: ${roles.join('; ')}.`;
  const simple = [
    `Instrumental ${genre || 'piece'}${mood ? `, ${mood}` : ''}.`,
    who,
    `${score.bpm} BPM in ${key}${meter ? `, ${meter}` : ''}.`,
    `Follow the uploaded MIDI notes and chords exactly. No vocals${solo ? ', no other instruments' : ''}.`,
  ].join(' ');

  const ex = buildScoreExclude(members, all, confusable, `${genre} ${mood}`);
  const studio = live.map((p, i) => {
    const ins = byId.get(p.instrument);
    const noun = ins?.suno.noun ?? p.instrument;
    const text = [`${noun} playing this MIDI clip exactly as ${role(p.pattern)}`, ins?.suno.descriptor ?? '', `${score.bpm} BPM`, key, 'dry studio recording', 'no other instruments']
      .filter((x) => x.length > 0)
      .join(', ');
    return { label: `${i + 1}. ${noun}`, text };
  });
  return { style, lyrics: lines.join('\n'), exclude: ex.text, simple, solo, dropped: ex.dropped, studio };
}

export const TESTS: readonly { id: TestId; code: string; ko: string; en: string; goal: string }[] = [
  { id: 'timbre', code: 'T1', ko: '기본 음색', en: 'Timbre', goal: '단음과 짧은 음형으로 소리 자체(어택·지속·감쇠)를 관찰한다.' },
  { id: 'register', code: 'T2', ko: '음역', en: 'Register', goal: '저음부터 고음까지 올라가며 음역마다 음색이 어떻게 변하는지 듣는다.' },
  { id: 'articulation', code: 'T3', ko: '주법', en: 'Articulation', goal: '이 악기 고유의 연주 기법을 하나씩 분리해서 듣는다.' },
  { id: 'dynamics', code: 'T4', ko: '강약·표현', en: 'Dynamics', goal: '같은 음형을 여리게부터 세게까지 연주해 셈여림에 따른 음색 변화를 듣는다.' },
  { id: 'role', code: 'T5', ko: '음악적 역할', en: 'Musical Role', goal: '편곡 안에서 이 악기가 맡는 역할(선율·화성·리듬)을 혼자 연주시켜 듣는다.' },
];
