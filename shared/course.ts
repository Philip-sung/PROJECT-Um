import { z } from 'zod';
import type { Instrument } from './schema';
import { ScoreSchema, defaultScore, isPitched, type PatternId, type Score } from './score';

// ─────────────────────────────────────────────────────────────
// 실습 코스 — 전문가의 작업 흐름(의도 → Suno 아이디어 → Stem·MIDI 추출 → DAW 재구성 → 믹스·출시)을
// 악기 하나(악기별) 또는 여러 악기(앙상블)로 끝까지 밟아 Logic Pro 결과물까지 가는 프로젝트.
// ─────────────────────────────────────────────────────────────

export const StageIdSchema = z.enum(['intent', 'generate', 'extract', 'rebuild', 'mix', 'review']);
export type StageId = z.infer<typeof StageIdSchema>;
export const STAGE_IDS = StageIdSchema.options;

/** any = 휴대폰으로도 된다, pc = Suno 웹·Studio(Windows·Mac), mac = Logic Pro */
export type StageWhere = 'any' | 'pc' | 'mac';

export interface StageDef {
  id: StageId;
  title: string;
  where: StageWhere;
  goal: string;
}

export const STAGES: readonly StageDef[] = [
  { id: 'intent', title: '작곡·편곡 의도', where: 'any', goal: '장면, 조·BPM, 코드 진행, 파트마다 맡을 역할을 정하고 미리 들어 본다. 이 진행이 이후 모든 단계의 정답지가 된다.' },
  { id: 'generate', title: 'Suno로 아이디어 생성', where: 'any', goal: '정한 진행으로 Suno 에서 여러 번 생성해 의도에 가장 가까운 테이크 하나를 고른다.' },
  { id: 'extract', title: 'Stem·MIDI 추출', where: 'pc', goal: 'Suno Studio 에서 고른 테이크를 스템으로 나누고, 파트마다 Get MIDI 로 MIDI 를 뽑는다.' },
  { id: 'rebuild', title: 'Logic에서 재구성', where: 'mac', goal: '정답 MIDI 와 추출한 MIDI 를 Logic 에 올려 파트마다 고품질 가상악기로 다시 연주시킨다.' },
  { id: 'mix', title: '믹싱·마스터링·바운스', where: 'mac', goal: '밸런스·공간·음량을 다듬어 최종 WAV 로 내보낸다.' },
  { id: 'review', title: '비교·회고', where: 'any', goal: 'Suno 테이크와 Logic 최종본을 나란히 듣고, 무엇을 살리고 무엇을 바꿨는지 남긴다.' },
];

export const WHERE_LABEL: Record<StageWhere, string> = { any: '모바일 가능', pc: 'PC', mac: 'Mac · Logic' };

export const ProjectStageSchema = z.object({
  done: z.boolean().default(false),
  note: z.string().max(4000).default(''),
  /** Suno 곡 링크 등 */
  links: z.array(z.string().max(500)).max(30).default([]),
});
export type ProjectStage = z.infer<typeof ProjectStageSchema>;

const projectId = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);

export const ProjectSchema = z.object({
  id: projectId,
  title: z.string().max(120),
  kind: z.enum(['solo', 'ensemble']),
  /** 악기별이면 악기 id, 앙상블이면 프리셋 id */
  template: z.string(),
  intent: z.string().max(4000).default(''),
  score: ScoreSchema,
  /** 키는 StageId. 없는 단계는 아직 손대지 않은 것이다 */
  stages: z.record(z.string(), ProjectStageSchema).default({}),
  createdAt: z.string().default(''),
  updatedAt: z.string().default(''),
});
export type Project = z.infer<typeof ProjectSchema>;

export const ProjectIdSchema = projectId;

export function stageOf(p: Project, id: StageId): ProjectStage {
  return p.stages[id] ?? ProjectStageSchema.parse({});
}

// ─────────────────────────────────────────────────────────────
// 앙상블 프리셋 — 편성마다 배울 것이 다르게 고른다
// ─────────────────────────────────────────────────────────────

export interface EnsemblePreset {
  id: string;
  title: string;
  /** 이 편성으로 배우는 것 */
  focus: string;
  score: Score;
}

const part = (instrument: string, pattern: PatternId, octave = 0): Score['parts'][number] => ({
  id: `p-${instrument}-${pattern}`,
  instrument,
  pattern,
  octave,
  velocity: 92,
  muted: false,
});

const sec = (id: string, tag: Score['sections'][number]['tag'], chart: string, repeat = 1): Score['sections'][number] => ({ id, tag, chart, repeat });

export const ENSEMBLES: readonly EnsemblePreset[] = [
  {
    id: 'cinematic',
    title: '시네마틱 소품',
    focus: '기획서의 예시 편성. 선율(바이올린) · 분산화음(기타) · 패드(현악 합주)가 한 진행을 어떻게 나눠 맡는지 듣는다.',
    score: {
      key: { tonic: 'F', mode: 'minor' }, bpm: 72, meter: '4/4', voiceLeading: true, genre: 'cinematic orchestral', mood: 'melancholic',
      sections: [sec('s1', 'Intro', 'Fm | Db | Ab | Eb'), sec('s2', 'Chorus', 'Db | Eb | Fm | Fm Eb/G', 2)],
      parts: [part('violin', 'melody'), part('classical-guitar', 'arpeggio'), part('string-ensemble', 'block')],
    },
  },
  {
    id: 'string-quartet',
    title: '현악 사중주',
    focus: '같은 계열 악기 넷이 음역으로 역할을 나눈다. 바이올린 두 대 · 비올라 · 첼로의 음색 경계를 듣는다.',
    score: {
      key: { tonic: 'D', mode: 'major' }, bpm: 84, meter: '4/4', voiceLeading: true, genre: 'classical chamber', mood: 'warm',
      sections: [sec('s1', 'Verse', 'D | A/C# | Bm | G', 2), sec('s2', 'Chorus', 'G | A | D | D')],
      parts: [part('violin', 'melody'), part('violin', 'arpeggio', -1), part('viola', 'arpeggio'), part('cello', 'bass')],
    },
  },
  {
    id: 'jazz-trio',
    title: '재즈 트리오',
    focus: '7화음 컴핑과 워킹에 가까운 베이스, 색소폰 선율. ii–V 진행에서 각 파트가 박을 어떻게 나누는지 듣는다.',
    score: {
      key: { tonic: 'Bb', mode: 'major' }, bpm: 100, meter: '4/4', voiceLeading: true, genre: 'jazz ballad', mood: 'calm',
      sections: [sec('s1', 'Verse', 'Bbmaj7 | G7 | Cm7 | F7', 2), sec('s2', 'Bridge', 'Ebmaj7 | Edim7 | Bbmaj7/F | F7')],
      parts: [part('piano', 'comp'), part('upright-bass', 'bass'), part('alto-sax', 'melody')],
    },
  },
  {
    id: 'acoustic-band',
    title: '어쿠스틱 팝 밴드',
    focus: '스트럼 기타 · 로즈 · 일렉 베이스가 만드는 리듬 섹션. 같은 코드를 세 악기가 어떻게 겹치지 않게 나누는지 듣는다.',
    score: {
      key: { tonic: 'G', mode: 'major' }, bpm: 96, meter: '4/4', voiceLeading: true, genre: 'acoustic folk', mood: 'uplifting',
      sections: [sec('s1', 'Verse', 'G | D | Em | C', 2), sec('s2', 'Chorus', 'C | G | D | Em')],
      parts: [part('acoustic-guitar', 'strum'), part('rhodes', 'block'), part('electric-bass', 'bass')],
    },
  },
  {
    id: 'brass',
    title: '브라스 섹션',
    focus: '트럼펫 · 호른 · 트롬본 · 튜바의 음역 층. 금관의 세기와 밝기가 음역마다 어떻게 달라지는지 듣는다.',
    score: {
      key: { tonic: 'Eb', mode: 'major' }, bpm: 108, meter: '4/4', voiceLeading: true, genre: 'cinematic orchestral', mood: 'epic',
      sections: [sec('s1', 'Verse', 'Eb | Cm | Ab | Bb', 2), sec('s2', 'Chorus', 'Ab | Bb | Cm | Bb/D')],
      parts: [part('trumpet', 'melody'), part('french-horn', 'arpeggio'), part('trombone', 'arpeggio', -1), part('tuba', 'bass')],
    },
  },
  {
    id: 'woodwinds',
    title: '목관 앙상블',
    focus: '플루트 · 클라리넷 · 바순. 숨으로 내는 소리의 어택과 음색 차이를 한 진행 안에서 비교한다.',
    score: {
      key: { tonic: 'F', mode: 'major' }, bpm: 80, meter: '3/4', voiceLeading: true, genre: 'classical chamber', mood: 'dreamy',
      sections: [sec('s1', 'Verse', 'F | Dm | Bb | C', 2), sec('s2', 'Outro', 'Bb | C | F | F')],
      parts: [part('flute', 'melody'), part('clarinet', 'arpeggio'), part('bassoon', 'bass')],
    },
  },
  {
    id: 'korean-fusion',
    title: '국악 퓨전',
    focus: '대금 선율과 가야금 분산화음 위에 현악 합주 패드. 국악기가 서양 화성 위에서 어떻게 들리는지 듣는다.',
    score: {
      key: { tonic: 'A', mode: 'minor' }, bpm: 76, meter: '4/4', voiceLeading: true, genre: 'korean traditional fusion', mood: 'nostalgic',
      sections: [sec('s1', 'Intro', 'Am | F | C | G'), sec('s2', 'Verse', 'Am | F | C | G', 2)],
      parts: [part('daegeum', 'melody'), part('gayageum', 'arpeggio'), part('string-ensemble', 'block')],
    },
  },
  {
    id: 'lofi',
    title: '로파이 비트',
    focus: '로즈 컴핑 · 신스 베이스 · 신스 패드. 9화음·7화음의 색과 전자악기의 질감을 듣는다.',
    score: {
      key: { tonic: 'C', mode: 'major' }, bpm: 80, meter: '4/4', voiceLeading: true, genre: 'lo-fi hip hop', mood: 'calm',
      sections: [sec('s1', 'Verse', 'Dm9 | G7 | Cmaj7 | Am7', 2)],
      parts: [part('rhodes', 'comp'), part('synth-bass', 'bass'), part('synth-pad', 'block')],
    },
  },
];

export const soloProjectId = (insId: string) => `solo-${insId}`;
export const ensembleProjectId = (presetId: string) => `ens-${presetId}`;

/** 코스 프로젝트를 처음 열 때 만드는 초기 상태. 악기별은 그 악기 코드 랩의 진행이 있으면 이어받는다. */
export function projectFromTemplate(id: string, lookup: (id: string) => Instrument | undefined, bpm: number, existingScore?: Score): Project | null {
  const now = new Date().toISOString();
  if (id.startsWith('solo-')) {
    const ins = lookup(id.slice('solo-'.length));
    if (!ins || !isPitched(ins)) return null;
    return {
      id,
      title: `${ins.nameKo} 솔로 프로덕션`,
      kind: 'solo',
      template: ins.id,
      intent: '',
      score: existingScore ?? defaultScore(ins, bpm),
      stages: {},
      createdAt: now,
      updatedAt: now,
    };
  }
  if (id.startsWith('ens-')) {
    const preset = ENSEMBLES.find((e) => `ens-${e.id}` === id);
    if (!preset) return null;
    return { id, title: preset.title, kind: 'ensemble', template: preset.id, intent: '', score: preset.score, stages: {}, createdAt: now, updatedAt: now };
  }
  return null;
}
