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

/** Exclude 에 자주 들어가는 말의 한국어. 없는 말은 카탈로그의 악기 이름으로 찾고, 그래도 없으면 영어 그대로 둔다. */
const EXCLUDE_KO: Record<string, string> = {
  vocals: '보컬',
  singing: '노래',
  'backing vocals': '백보컬',
  choir: '합창',
  drums: '드럼',
  percussion: '타악기',
  piano: '피아노',
  keyboards: '건반',
  synthesizers: '신시사이저',
  synth: '신스',
  'orchestral backing': '관현악 반주',
  'layered instrumentation': '겹쳐 쌓은 편성',
  accompaniment: '반주',
  ensemble: '합주',
  duet: '이중주',
  'other instruments': '다른 악기',
  'string section': '현악 섹션',
  'string quartet': '현악 사중주',
  orchestra: '오케스트라',
  strings: '현악기',
  'electric guitar': '일렉트릭 기타',
  bass: '베이스',
  'bass guitar': '베이스 기타',
  'drum machine': '드럼 머신',
  reverb: '잔향',
  'heavy reverb': '짙은 잔향',
  distortion: '디스토션',
  'modern pop production': '현대 팝 프로덕션',
  'pop production': '팝 프로덕션',
  'electronic beats': '전자 비트',
  'brass section': '금관 섹션',
  'woodwind section': '목관 섹션',
  'big band': '빅밴드',
  'rock drums': '록 드럼',
  'hip hop beat': '힙합 비트',
  'cinematic orchestra': '영화풍 오케스트라',
};

export interface PromptOptions {
  bpm: number;
  dry: boolean;
  /** 혼동 악기(confusedWith)의 이름을 Exclude에 자동 추가 */
  excludeConfusable: boolean;
  /** 음역 단계: full | low | mid | high */
  register: 'full' | 'low' | 'mid' | 'high';
  /** 주법·강약·역할의 항목 id. 거장 양식 틀을 씌울 때 비우면 그 양식이 즐겨 쓰는 주법·셈여림·역할을 요구한다 */
  itemId: string;
  /** 거장 양식의 틀. 있으면 분리 실험 대신 그 양식의 완성된 소품으로 요청한다 */
  frame?: { en: string; ko: string } | null;
}

export interface BuiltPrompt {
  style: string;
  exclude: string;
  /** style 이 무엇을 요구하는지 한국어로 */
  styleKo: string;
  /** exclude 가 무엇을 막는지 한국어로 */
  excludeKo: string;
}

export interface Bilingual {
  en: string;
  ko: string;
}

function koKeywords(ins: Instrument): string {
  // 카탈로그 키워드는 "밝은 bright" 처럼 한국어 다음에 영어가 붙어 있다
  return ins.timbre.keywords.map((k) => k.split(' ')[0] ?? k).join('·');
}

export function descriptorKo(ins: Instrument): string {
  return ins.suno.descriptorKo ?? `${koKeywords(ins)} 음색`;
}

/** Exclude 원문을 한국어로 읽기 쉽게 풀어 쓴다. */
export function excludeGloss(text: string, all: Instrument[]): string {
  const byNoun = new Map(all.map((i) => [i.suno.noun.toLowerCase(), i.nameKo]));
  const items = text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s.length > 0)
    .map((s) => {
      const k = s.toLowerCase();
      return EXCLUDE_KO[k] ?? byNoun.get(k) ?? s;
    });
  if (items.length === 0) return '';
  return `결과에 다음 소리가 섞이지 않게 막는다: ${items.join(', ')}.`;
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

function head(ins: Instrument, frame: PromptOptions['frame']): Bilingual {
  const n = ins.suno.noun;
  if (frame) {
    return {
      en: `Solo ${n} piece in the manner of ${frame.en.replace(/[.\s]+$/, '')}. Only one ${n} is playing.`,
      ko: `${ins.nameKo} 한 대만 연주하는 독주곡을 이 양식으로 요청한다: ${frame.ko}`,
    };
  }
  return { en: `Solo ${n} performance. Only one ${n} is playing.`, ko: `${ins.nameKo} 한 대만 연주하는 독주를 요청한다.` };
}

function tail(opts: Pick<PromptOptions, 'dry' | 'bpm'>): Bilingual {
  const room = opts.dry
    ? { en: 'Dry, close-miked studio recording, minimal reverb, no layered instruments.', ko: '마이크를 가까이 댄 건조한 녹음으로 잔향을 줄이고, 다른 악기를 겹치지 않는다.' }
    : { en: 'Natural room ambience, no layered instruments.', ko: '자연스러운 방 울림을 살리되 다른 악기를 겹치지 않는다.' };
  return { en: `${room.en} Instrumental, no vocals. ${opts.bpm} BPM.`, ko: `${room.ko} 보컬 없는 연주곡이고 템포는 ${opts.bpm} BPM 이다.` };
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

const REGISTER_WORD: Record<'low' | 'mid' | 'high', Bilingual> = {
  low: { en: 'low', ko: '낮은' },
  mid: { en: 'middle', ko: '가운데' },
  high: { en: 'high', ko: '높은' },
};

const NONE: Bilingual = { en: '', ko: '' };

function testBody(ins: Instrument, test: TestId, opts: PromptOptions): Bilingual {
  const n = ins.suno.noun;
  const pitched = ins.midi.kind === 'pitched';
  const sweet = ins.range.sweetSpot;
  const framed = Boolean(opts.frame);
  switch (test) {
    case 'timbre': {
      const tone: Bilingual = { en: `Tone: ${ins.suno.descriptor}.`, ko: `음색은 ${descriptorKo(ins)}으로 묘사한다.` };
      if (framed) {
        return pitched
          ? {
              en: `Let the ${n}'s natural tone speak in its sweet spot (${sweet}): long held notes and clearly finished phrase endings, so the attack, sustain and decay of each note can be heard. ${tone.en}`,
              ko: `가장 아름답게 울리는 구간(${sweet})에서 이 악기 본래의 음색이 드러나게 한다. 음을 길게 끌고 악구 끝을 또렷이 맺어, 음마다 어택·지속·감쇠가 들리게 한다. ${tone.ko}`,
            }
          : {
              en: `Let the ${n}'s natural sound speak through clear, unhurried strokes with space between them, so the attack and the ring of each hit can be heard. ${tone.en}`,
              ko: `서두르지 않는 또렷한 타격과 그 사이의 여백으로, 타격마다 어택과 울림이 들리게 한다. ${tone.ko}`,
            };
      }
      return pitched
        ? {
            en: `Play isolated single notes followed by a simple short melody in the ${sweet} range, demonstrating the ${n}'s natural tone, attack and decay. ${tone.en}`,
            ko: `${sweet} 구간에서 단음을 하나씩 낸 뒤 짧고 단순한 선율을 이어, 이 악기 본래의 음색과 어택·감쇠를 보여 달라고 요구한다. ${tone.ko}`,
          }
        : {
            en: `Play isolated single hits followed by a simple short pattern, demonstrating the ${n}'s natural tone, attack and decay. ${tone.en}`,
            ko: `단발 타격을 하나씩 낸 뒤 짧은 패턴을 이어, 이 악기 본래의 음색과 어택·감쇠를 보여 달라고 요구한다. ${tone.ko}`,
          };
    }
    case 'register': {
      if (ins.suno.registerOverride) {
        return {
          en: sentence(ins.suno.registerOverride),
          ko: '음높이가 뚜렷하지 않은 악기라, 가장 낮고 깊은 소리에서 가장 높고 밝은 소리까지 차례로 또렷이 나눠 들려 달라고 요구한다.',
        };
      }
      if (!pitched) {
        return {
          en: `Play from the lowest, deepest sounds the ${n} can make to the highest and brightest, one at a time, clearly separated.`,
          ko: '가장 낮고 깊은 소리에서 가장 높고 밝은 소리까지 하나씩 또렷이 나눠 들려 달라고 요구한다.',
        };
      }
      if (opts.register === 'full') {
        return framed
          ? {
              en: `Lay the piece out so it travels from the lowest register (${ins.range.low}) through the middle to the highest register (${ins.range.high}), lingering in each so the change of color is clearly audible.`,
              ko: `곡이 최저 음역(${ins.range.low})에서 가운데를 거쳐 최고 음역(${ins.range.high})까지 옮겨 가고, 음역마다 머물러 음색이 바뀌는 것이 또렷이 들리게 한다.`,
            }
          : {
              en: `Play a slow scale that climbs from the lowest note (${ins.range.low}) to the highest (${ins.range.high}), then a short phrase in the low, middle and high registers so the change in tone is clearly audible.`,
              ko: `최저음(${ins.range.low})에서 최고음(${ins.range.high})까지 느린 음계로 올라간 뒤, 낮은·가운데·높은 음역에서 짧은 악구를 하나씩 연주해 음색 변화를 들려 달라고 요구한다.`,
            };
      }
      const band = registerBands(ins).find((b) => b.id === opts.register);
      const label = band?.label ?? sweet;
      const word = REGISTER_WORD[opts.register];
      return framed
        ? {
            en: `Keep the whole piece in the ${word.en} register (${label}) and let the color of that register carry the music.`,
            ko: `곡 전체를 ${word.ko} 음역(${label}) 안에서만 연주해, 그 음역의 색이 음악을 끌고 가게 한다.`,
          }
        : {
            en: `Stay entirely in the ${word.en} register (${label}) and play a slow, expressive phrase that shows how the ${n} sounds there.`,
            ko: `${word.ko} 음역(${label})에만 머물며 느리고 표현적인 악구로 그 음역의 소리를 들려 달라고 요구한다.`,
          };
    }
    case 'articulation': {
      if (framed && opts.itemId === '') {
        return {
          en: `Let the playing techniques this style is known for carry the piece, each one clearly audible on the ${n}.`,
          ko: '이 양식이 즐겨 쓰는 연주 기법이 곡을 끌고 가게 하고, 기법마다 이 악기에서 또렷이 들리게 한다.',
        };
      }
      if (opts.itemId === 'tour') {
        const names = ins.articulations.map((a) => a.name.toLowerCase()).join(', then ');
        return {
          en: `Demonstrate one playing technique at a time, clearly separated by short pauses: ${names}.`,
          ko: `주법을 하나씩, 짧은 쉼으로 또렷이 나눠 차례로 시연해 달라고 요구한다: ${ins.articulations.map((a) => a.name).join(' · ')}.`,
        };
      }
      const a = ins.articulations.find((x) => x.id === opts.itemId) ?? ins.articulations[0];
      if (!a) return NONE;
      return framed
        ? {
            en: `${sentence(a.suno)} Make this technique the main idea of the piece so it is clearly audible.`,
            ko: `「${a.name}」 주법을 요구한다. ${a.ko} 이 주법을 곡의 중심 아이디어로 삼아 또렷이 들리게 한다.`,
          }
        : {
            en: `${sentence(a.suno)} Repeat a short phrase several times so the technique is clearly audible.`,
            ko: `「${a.name}」 주법을 요구한다. ${a.ko} 짧은 악구를 여러 번 되풀이해 주법이 또렷이 들리게 한다.`,
          };
    }
    case 'dynamics': {
      if (framed && opts.itemId === '') {
        return {
          en: 'Shape the piece with wide dynamic contrasts, from pianissimo to fortissimo, with swells and accents, so the change of tone color with loudness is clearly audible.',
          ko: 'pianissimo 에서 fortissimo 까지 넓은 셈여림 대비와 부풀림, 악센트로 곡을 빚어, 세기에 따라 음색이 바뀌는 것이 또렷이 들리게 한다.',
        };
      }
      const d = ins.dynamics.techniques.find((x) => x.id === opts.itemId) ?? ins.dynamics.techniques[0];
      return d ? { en: sentence(d.suno), ko: `「${d.name}」 강약 표현을 요구한다. ${d.ko}` } : NONE;
    }
    case 'role': {
      if (framed && opts.itemId === '') {
        return {
          en: `Play the part the ${n} takes in this style, performed alone so its function in the texture is clearly audible.`,
          ko: '이 양식에서 이 악기가 맡는 파트를 혼자 연주해, 짜임새 속에서 맡는 역할이 또렷이 들리게 한다.',
        };
      }
      const r = ins.roles.find((x) => x.id === opts.itemId) ?? ins.roles[0];
      return r ? { en: sentence(r.suno), ko: `편곡 속 「${r.name}」 역할을 혼자 연주해 달라고 요구한다. ${r.ko}` } : NONE;
    }
  }
}

export function buildTestPrompt(ins: Instrument, all: Instrument[], test: TestId, opts: PromptOptions): BuiltPrompt {
  const parts = [head(ins, opts.frame), testBody(ins, test, opts), tail(opts)];
  const exclude = buildExclude(ins, all, opts.excludeConfusable);
  return {
    style: parts.map((p) => p.en).filter((s) => s.length > 0).join(' '),
    exclude,
    styleKo: parts.map((p) => p.ko).filter((s) => s.length > 0).join(' '),
    excludeKo: excludeGloss(exclude, all),
  };
}

export type SoundsRegister = RegisterBand['id'];

export interface SoundsPrompt {
  text: string;
  ko: string;
  /** Sounds 화면의 칸에 넣을 값 */
  type: 'One Shot' | 'Loop';
  bpm?: number;
  key?: string;
}

export const LOOP_KEYS = ['C major', 'G major', 'D major', 'F major', 'Bb major', 'A minor', 'E minor', 'D minor', 'G minor', 'C minor'] as const;

function keyKoLabel(key: string): string {
  return key.replace(/ major$/, ' 장조').replace(/ minor$/, ' 단조');
}

/**
 * Suno 는 약 15초 독주 선율보다 작은 단위를 만들지 않아서 One Shot 도 단음이 아니라 15초 독주로 요청한다.
 * 문장 속 음 이름이 지켜진다는 근거가 없어 음역은 낱말로만 적는다.
 */
export function buildSoundsPrompt(ins: Instrument, kind: 'oneShot' | 'loop', opts: { bpm: number; register: SoundsRegister; key: string }): SoundsPrompt {
  const n = ins.suno.noun;
  const pitched = ins.midi.kind === 'pitched';
  if (kind === 'oneShot') {
    if (!pitched) {
      return {
        text: `A 15 second long one-shot of a solo ${n} playing a few sparse single hits, each allowed to sound and fade away completely before the next, with silence in between: ${ins.suno.descriptor}, dry studio recording, no other instruments.`,
        ko: `${ins.nameKo} 독주로 드문드문 친 단발 타격 몇 개를 15초 길이의 원샷으로 요청한다. 타격마다 소리가 끝까지 사라지게 두고 다음 타격 전에 침묵을 둔다. 음색은 ${descriptorKo(ins)}. 건조한 스튜디오 녹음에 다른 악기는 넣지 않는다.`,
        type: 'One Shot',
      };
    }
    const word = REGISTER_WORD[opts.register];
    return {
      text: `A 15 second long one-shot of a solo ${n} playing a few slow, sparse notes in its ${word.en} register, each allowed to sound and fade away completely before the next, with silence in between: ${ins.suno.descriptor}, ${opts.key}, dry studio recording, no other instruments.`,
      ko: `${ins.nameKo} 독주로 ${word.ko} 음역에서 느리게 드문드문 낸 음 몇 개를 15초 길이의 원샷으로 요청한다. 음마다 소리가 끝까지 사라지게 두고 다음 음 전에 침묵을 둔다. 음색은 ${descriptorKo(ins)}. ${keyKoLabel(opts.key)}, 건조한 스튜디오 녹음, 다른 악기 없음.`,
      type: 'One Shot',
      key: opts.key,
    };
  }
  const loopKo = ins.suno.loopKo ?? ins.suno.loop;
  return {
    text: `A seamless 4-bar loop of a solo ${n}: ${ins.suno.loop}, ${ins.suno.descriptor}, ${opts.bpm} BPM${pitched ? `, ${opts.key}` : ''}, dry studio recording, no other instruments.`,
    ko: `${ins.nameKo} 독주로 끊김 없이 반복되는 4마디 루프를 요청한다. 반복 음형은 ${loopKo}. 음색은 ${descriptorKo(ins)}. 템포 ${opts.bpm} BPM${pitched ? `, ${keyKoLabel(opts.key)}` : ''}, 건조한 스튜디오 녹음, 다른 악기 없음.`,
    type: 'Loop',
    bpm: opts.bpm,
    key: pitched ? opts.key : undefined,
  };
}

/** 단계 MIDI 를 Studio 에 올렸을 때 Chat Bar 에 넣을 문장 */
export function buildStudioPrompt(ins: Instrument, test: TestId, opts: Pick<PromptOptions, 'bpm' | 'itemId'>): Bilingual {
  const n = ins.suno.noun;
  const art = test === 'articulation' ? ins.articulations.find((a) => a.id === opts.itemId) : undefined;
  const dyn = test === 'dynamics' ? ins.dynamics.techniques.find((d) => d.id === opts.itemId) : undefined;
  const how = art ? `, played ${art.name.toLowerCase()}` : dyn ? `, shaped with ${dyn.name.toLowerCase()}` : '';
  const howKo = art ? ` 주법은 「${art.name}」 이다.` : dyn ? ` 강약 표현은 「${dyn.name}」 이다.` : '';
  return {
    en: `Generate a solo ${n} audio stem that plays this MIDI clip exactly, note for note${how}: ${ins.suno.descriptor}, ${opts.bpm} BPM, dry studio recording, no other instruments.`,
    ko: `이 MIDI 클립의 음을 하나도 바꾸지 말고 그대로 연주하는 ${ins.nameKo} 독주 오디오 스템을 만들어 달라고 요구한다.${howKo} 음색은 ${descriptorKo(ins)}. ${opts.bpm} BPM, 건조한 스튜디오 녹음, 다른 악기 없음.`,
  };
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
  studio: { label: string; text: string; ko: string }[];
  /** 각 원문이 무엇을 요구하는지 한국어로 */
  styleKo: string;
  lyricsKo: string;
  excludeKo: string;
  simpleKo: string;
}

function keyKo(score: Pick<Score, 'key'>): string {
  return `${score.key.tonic} ${score.key.mode === 'major' ? '장조' : '단조'}`;
}

const METER_KO: Record<string, string> = { '4/4': '', '3/4': '3/4박자', '6/8': '6/8박자' };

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
  const roleKo = (pattern: string) => PATTERNS.find((x) => x.id === pattern)?.ko ?? pattern;
  const nameKo = (id: string) => byId.get(id)?.nameKo ?? id;
  const studio = live.map((p, i) => {
    const ins = byId.get(p.instrument);
    const noun = ins?.suno.noun ?? p.instrument;
    const text = [`${noun} playing this MIDI clip exactly as ${role(p.pattern)}`, ins?.suno.descriptor ?? '', `${score.bpm} BPM`, key, 'dry studio recording', 'no other instruments']
      .filter((x) => x.length > 0)
      .join(', ');
    const ko = `${nameKo(p.instrument)}이(가) 이 MIDI 클립의 음을 그대로 ${roleKo(p.pattern)}(으)로 연주하게 한다.${ins ? ` 음색은 ${descriptorKo(ins)}.` : ''} ${score.bpm} BPM, ${keyKo(score)}, 건조한 스튜디오 녹음, 다른 악기 없음.`;
    return { label: `${i + 1}. ${noun}`, text, ko };
  });

  const meterKo = METER_KO[score.meter] ?? score.meter;
  const lineup = live.map((p) => `${nameKo(p.instrument)} ${roleKo(p.pattern)}`).join(', ');
  const styleKo = [
    genre ? `장르는 ${genre}` : '',
    mood ? `분위기는 ${mood}` : '',
    `편성은 ${solo ? '독주 ' : ''}${lineup}`,
    `템포 ${score.bpm} BPM, ${keyKo(score)}${meterKo ? `, ${meterKo}` : ''}`,
    '보컬 없는 연주곡',
  ]
    .filter((s) => s.length > 0)
    .join('. ')
    .concat('. 앞쪽 말일수록 Suno 가 더 강하게 반영한다.');
  const lyricsKo = '첫 줄의 [Instrumental] 태그가 보컬을 막고, 섹션마다 [섹션 이름] [코드 진행] 태그를 한 줄씩 적어 곡의 구조와 코드 순서를 전달한다.';
  const simpleKo = `MIDI 를 올릴 때 붙이는 곡 설명이다. ${genre || '연주곡'}${mood ? `(${mood})` : ''}을 ${solo ? `${lineup} 독주로` : `${lineup} 편성으로`}, ${score.bpm} BPM ${keyKo(score)}${meterKo ? ` ${meterKo}` : ''}로 연주하되, 올린 MIDI 의 음과 코드를 그대로 따르고 보컬${solo ? '과 다른 악기' : ''}는 넣지 말라고 요구한다.`;
  return {
    style,
    lyrics: lines.join('\n'),
    exclude: ex.text,
    simple,
    solo,
    dropped: ex.dropped,
    studio,
    styleKo,
    lyricsKo,
    excludeKo: excludeGloss(ex.text, all),
    simpleKo,
  };
}

export const TESTS: readonly { id: TestId; code: string; ko: string; en: string; goal: string }[] = [
  { id: 'timbre', code: 'T1', ko: '음색', en: 'Timbre', goal: '무엇이 진동해서 이 소리가 나는지 알고, 이 악기 본래의 음색과 어택·지속·감쇠를 귀에 붙인다.' },
  { id: 'register', code: 'T2', ko: '음역', en: 'Register', goal: '낮은 음역에서 높은 음역까지 옮겨 가며 음역마다 음색이 어떻게 변하는지 듣는다.' },
  { id: 'articulation', code: 'T3', ko: '주법', en: 'Articulation', goal: '이 악기 고유의 연주 기법을 하나씩 분리해서 듣는다.' },
  { id: 'dynamics', code: 'T4', ko: '강약·표현', en: 'Dynamics', goal: '같은 음형을 여리게부터 세게까지 연주해 셈여림에 따른 음색 변화를 듣는다.' },
  { id: 'role', code: 'T5', ko: '역할', en: 'Musical Role', goal: '편곡 안에서 이 악기가 맡는 역할(선율·화성·리듬)을 듣는다.' },
];
