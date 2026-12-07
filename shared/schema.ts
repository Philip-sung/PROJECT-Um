import { z } from 'zod';
import { ScoreSchema } from './score';

// ─────────────────────────────────────────────────────────────
// Catalog (shipped, read-only content under catalog/)
// ─────────────────────────────────────────────────────────────

const kebab = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'kebab-case id');

export const FamilySchema = z.object({
  id: kebab,
  order: z.number().int(),
  nameKo: z.string(),
  nameEn: z.string(),
  /** 계열 공통의 발음 원리 — 이 군을 묶는 이유 */
  principle: z.string(),
  description: z.string(),
  /** OKLCH hue (0–360), 군별 색상 */
  hue: z.number().min(0).max(360),
});
export type Family = z.infer<typeof FamilySchema>;

export const CurriculumStageSchema = z.object({
  stage: z.number().int().positive(),
  title: z.string(),
  focus: z.string(),
  instruments: z.array(kebab).min(2),
  why: z.string(),
});
export type CurriculumStage = z.infer<typeof CurriculumStageSchema>;

/** 악기 한 대를 정복하는 다섯 단계. 악기 페이지와 ▶ 플레이어가 이 순서대로 간다 */
export const TestIdSchema = z.enum(['timbre', 'register', 'articulation', 'dynamics', 'role']);
export const TEST_IDS = TestIdSchema.options;
export type TestId = z.infer<typeof TestIdSchema>;

/** Suno 프롬프트에 끼워 넣을 영어 구절과 한국어 설명을 함께 가진 항목 */
const PromptItemSchema = z.object({
  id: kebab,
  /** 공식 영어 명칭 (예: Pizzicato, Flutter-tongue) */
  name: z.string(),
  /** 한국어 설명: 어떻게 연주하고 어떤 소리가 나는지 */
  ko: z.string(),
  /** Suno Style 문장에 그대로 들어가는 영어 지시문 (완결된 문장) */
  suno: z.string(),
  /** Logic Pro 패치의 Articulation Set 이름과 대응될 때 (예: "Pizzicato") */
  logic: z.string().optional(),
});
export type PromptItem = z.infer<typeof PromptItemSchema>;

export const InstrumentSchema = z.object({
  id: kebab,
  family: kebab,
  /** 군 페이지 안에서 묶어 보여줄 소분류 (예: "현", "관", "타") */
  subgroup: z.string().optional(),
  nameKo: z.string(),
  nameEn: z.string(),
  aka: z.array(z.string()).default([]),
  /** 한두 문장 요약: 어떤 악기이고 어떤 성격의 소리인지 */
  summary: z.string(),
  /** 발음 원리: 무엇이 진동하고 무엇이 소리를 결정하는지 */
  mechanism: z.string(),
  range: z.object({
    /** 실음(sounding pitch) 기준, 과학적 표기(C4 = 가온 C = MIDI 60) */
    low: z.string(),
    high: z.string(),
    lowMidi: z.number().int().min(0).max(127),
    highMidi: z.number().int().min(0).max(127),
    /** 가장 아름답게 울리는 구간 (실음, 예: "C4–A5") */
    sweetSpot: z.string(),
    sweetLowMidi: z.number().int().min(0).max(127),
    sweetHighMidi: z.number().int().min(0).max(127),
    /** 이조 악기·옥타브 기보 등 메모 */
    notes: z.string().optional(),
  }),
  timbre: z.object({
    /** "따뜻한 warm" 처럼 한국어+영어 형용사 */
    keywords: z.array(z.string()).min(3),
    low: z.string(),
    mid: z.string(),
    high: z.string(),
  }),
  articulations: z.array(PromptItemSchema).min(2),
  dynamics: z.object({
    /** 강약 표현의 특징 (한국어) */
    overview: z.string(),
    techniques: z.array(PromptItemSchema).min(1),
  }),
  roles: z.array(PromptItemSchema).min(2),
  /** 귀로 확인할 포인트 (한국어 문장) */
  listenFor: z.array(z.string()).min(3),
  confusedWith: z.array(z.object({ id: kebab, tip: z.string() })).default([]),
  /** 프롬프트 없이 듣기만 하는 기준 연주. test 단계 한 곳에만 나온다 */
  references: z
    .array(z.object({ title: z.string(), by: z.string(), why: z.string(), test: TestIdSchema }))
    .default([]),
  suno: z.object({
    /** 프롬프트 속 단수 명사 (예: "viola", "drum kit") */
    noun: z.string(),
    /** 영어 음색 묘사 한 구절 (예: "warm, dusky alto string tone") */
    descriptor: z.string(),
    /** descriptor 의 한국어 풀이 */
    descriptorKo: z.string().optional(),
    /** Loop 생성용 반복 음형 묘사 (예: "repeating arpeggiated figure") */
    loop: z.string(),
    /** loop 의 한국어 풀이 */
    loopKo: z.string().optional(),
    /** 기본 Exclude 목록에 더할 항목 */
    excludeAdd: z.array(z.string()).default([]),
    /** 기본 Exclude 목록에서 뺄 항목 (자기 자신이 포함된 경우, 예: piano 악기에서 "piano") */
    excludeRemove: z.array(z.string()).default([]),
    /** 음높이가 없는 악기(drumkit/unpitched)용 음역 단계 지시문 — 기본 음역 문장을 대체한다 */
    registerOverride: z.string().optional(),
    /** 단계 예시 중 이 악기에만 있는 것: 들을 연주와 그것을 재현하는 프롬프트. test 단계 한 곳에만 나온다 */
    examples: z
      .array(
        z.object({
          test: TestIdSchema,
          title: z.string(),
          goal: z.string(),
          style: z.string().max(1000),
          /** 영어 style 이 무엇을 표현하고 요구하는지 한국어로 풀어 쓴 것 */
          ko: z.string().optional(),
          exclude: z.string().optional(),
          /** 같은 관용구를 보여 주는, 음악사에서 모두가 인정하는 레퍼런스 */
          ref: z.object({ title: z.string(), by: z.string() }).optional(),
        }),
      )
      .default([]),
  }),
  logic: z.object({
    /** catalog/logic-patches.json 의 path 값 (예: "Studio Strings/Studio Violas") */
    patches: z.array(z.object({ path: z.string(), hint: z.string() })).default([]),
    tips: z.string(),
  }),
  midi: z
    .object({
      kind: z.enum(['pitched', 'drumkit', 'unpitched']).default('pitched'),
      /** unpitched 악기를 Logic에서 칠 때 쓸 노트 번호 */
      note: z.number().int().min(0).max(127).optional(),
    })
    .default({ kind: 'pitched' }),
});
export type Instrument = z.infer<typeof InstrumentSchema>;
export type InstrumentInput = z.input<typeof InstrumentSchema>;

export const InstrumentFileSchema = z.array(InstrumentSchema);

// ─────────────────────────────────────────────────────────────
// Logic Pro patch snapshot (generated by scripts/scan-logic.ts)
// ─────────────────────────────────────────────────────────────

export const LogicPatchSchema = z.object({
  /** "Studio Strings/Studio Violas" — Patches/Instrument 기준 상대 경로 (확장자 제외) */
  path: z.string(),
  category: z.string(),
  /** 중간 폴더 (예: "Strings", "z01 Section Instruments") — 없으면 "" */
  folder: z.string(),
  name: z.string(),
  articulations: z.array(z.string()),
  /** 이 패치가 요구하는 샘플/악기 파일 절대 경로 (설치 여부 판정용) */
  requires: z.array(z.string()),
  /** 스캔한 Mac에서의 설치 여부. Logic 라이브러리가 없는 서버(클러스터)는 이 기록을 쓴다 */
  installed: z.boolean().optional(),
});
export type LogicPatch = z.infer<typeof LogicPatchSchema>;

export const LogicSnapshotSchema = z.object({
  scannedAt: z.string(),
  logicApp: z.string(),
  logicVersion: z.string(),
  patches: z.array(LogicPatchSchema),
});
export type LogicSnapshot = z.infer<typeof LogicSnapshotSchema>;

// ─────────────────────────────────────────────────────────────
// User lab state (written under library/)
// ─────────────────────────────────────────────────────────────

export const ScoresSchema = z.object({
  purity: z.number().int().min(0).max(5),
  timbre: z.number().int().min(0).max(5),
  technique: z.number().int().min(0).max(5),
  natural: z.number().int().min(0).max(5),
  learning: z.number().int().min(0).max(5),
});
export type Scores = z.infer<typeof ScoresSchema>;

/** 코드 랩 결과가 Suno에 들어간 길 */
export const SunoRouteSchema = z.enum(['', 'midi', 'cover', 'custom', 'studio']);
export type SunoRoute = z.infer<typeof SunoRouteSchema>;

export const GenerationSchema = z.object({
  id: z.string(),
  /** sounds · explore 는 단계가 다섯으로 합쳐지기 전의 기록이다. 새 기록에는 쓰지 않지만 옛 lab.json 을 읽으려고 남긴다 */
  test: z.union([TestIdSchema, z.literal('sounds'), z.literal('explore'), z.literal('chords')]),
  createdAt: z.string(),
  sunoUrl: z.string().default(''),
  model: z.string().default(''),
  style: z.string().default(''),
  exclude: z.string().default(''),
  midi: z.string().default(''),
  /** library 내 instrument 폴더 기준 상대 경로 */
  file: z.string().default(''),
  scores: ScoresSchema,
  note: z.string().default(''),
  route: SunoRouteSchema.default(''),
  lyrics: z.string().default(''),
  /** 코드 랩에서 만든 진행의 요약 (조 · BPM · 섹션별 코드) */
  chart: z.string().default(''),
  /** 결과가 정한 코드 진행을 지켰는가 (0 = 평가 안 함). 25점 합계와 별도로 본다. */
  chordHold: z.number().int().min(0).max(5).default(0),
  /** 거장 양식 예시로 만든 결과의 레슨 id */
  lesson: z.string().default(''),
});
export type Generation = z.infer<typeof GenerationSchema>;
export const GenerationInputSchema = GenerationSchema.omit({ id: true, createdAt: true });
export type GenerationInput = z.infer<typeof GenerationInputSchema>;

export const ChecklistIdSchema = z.enum([
  'timbre', 'register', 'articulation', 'dynamics', 'role', 'chords', 'logic', 'mine', 'study', 'blind',
]);
export type ChecklistId = z.infer<typeof ChecklistIdSchema>;
export const CHECKLIST: readonly { id: ChecklistId; label: string; short: string }[] = [
  { id: 'timbre', label: '음색 정복', short: '음색' },
  { id: 'register', label: '음역 정복', short: '음역' },
  { id: 'articulation', label: '주법 정복', short: '주법' },
  { id: 'dynamics', label: '강약·표현 정복', short: '강약' },
  { id: 'role', label: '음악적 역할 정복', short: '역할' },
  { id: 'chords', label: '코드 랩: 정한 코드 진행으로 Suno 결과를 만들고 코드 유지 확인', short: '코드 랩' },
  { id: 'logic', label: 'Logic 패치 전부 듣고 느낌 메모, 단음 MIDI로 어택·잔향 듣기', short: 'Logic 패치' },
  { id: 'mine', label: 'MIDI controller로 같은 음형 직접 녹음', short: '내 연주' },
  { id: 'study', label: '노트 정리', short: '노트' },
  { id: 'blind', label: '블라인드 테스트로 소리만 듣고 구분', short: '블라인드' },
];

/** 음높이가 없는 악기는 코드 랩을 할 수 없으므로 체크리스트에서 뺀다. */
export function checklistFor(ins: Instrument): readonly { id: ChecklistId; label: string }[] {
  return ins.midi.kind === 'pitched' ? CHECKLIST : CHECKLIST.filter((c) => c.id !== 'chords');
}

export const LabStateSchema = z.object({
  checklist: z.record(z.string(), z.boolean()).default({}),
  generations: z.array(GenerationSchema).default([]),
  links: z.array(z.object({ id: z.string(), title: z.string(), url: z.string() })).default([]),
  /** 코드 랩의 작업 중인 진행 */
  score: ScoreSchema.optional(),
  updatedAt: z.string().default(''),
});
export type LabState = z.infer<typeof LabStateSchema>;

export const PatchNoteSchema = z.object({
  listened: z.boolean().default(false),
  rating: z.number().int().min(0).max(5).default(0),
  feel: z.string().default(''),
  tags: z.array(z.string()).default([]),
  updatedAt: z.string().default(''),
});
export type PatchNote = z.infer<typeof PatchNoteSchema>;
export const PatchNotesSchema = z.record(z.string(), PatchNoteSchema);

/**
 * 레퍼런스 연주를 앱 안에서 재생하는 YouTube 영상. 키는 "제목 — 연주자".
 * catalog 는 카탈로그(catalog/videos.json)에 골라 둔 것, auto 는 서버가 YouTube Data API 로 찾은 것,
 * manual 은 사용자가 직접 붙여 넣은 주소다. 사용자가 정한 것이 언제나 먼저다.
 */
export const VideoRefSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string(),
  channel: z.string(),
  source: z.enum(['catalog', 'auto', 'manual']),
  at: z.string(),
});

/** 카탈로그에 골라 둔 영상. scripts/pick-videos.ts 가 쓰고 git 으로 함께 배포된다 */
export const CatalogVideoSchema = z.object({ id: z.string().regex(/^[A-Za-z0-9_-]{11}$/), title: z.string(), channel: z.string() });
export type CatalogVideo = z.infer<typeof CatalogVideoSchema>;
export const CatalogVideosSchema = z.record(z.string(), CatalogVideoSchema);
export type VideoRef = z.infer<typeof VideoRefSchema>;
export const VideoMapSchema = z.record(z.string(), VideoRefSchema);

export function videoKey(title: string, by: string): string {
  return `${title.trim()} — ${by.trim()}`;
}

export const QuizResultSchema = z.object({
  at: z.string(),
  answer: z.string(),
  guess: z.string(),
  file: z.string(),
});
export const QuizLogSchema = z.array(QuizResultSchema);
export type QuizResult = z.infer<typeof QuizResultSchema>;

export const SunoPlanSchema = z.enum(['pro', 'premier']);
export type SunoPlan = z.infer<typeof SunoPlanSchema>;

/** Suno 공식 요금표 기준(2026-12). 다운로드 한도는 월 단위이고 남은 횟수는 이월되지 않는다. */
export const SUNO_PLANS: Record<SunoPlan, { label: string; credits: number; downloads: number; studio: boolean; uploadMinutes: string }> = {
  pro: { label: 'Pro', credits: 2500, downloads: 20, studio: false, uploadMinutes: '8분' },
  premier: { label: 'Premier', credits: 10000, downloads: 60, studio: true, uploadMinutes: '30분' },
};

export const SettingsSchema = z.object({
  defaultBpm: z.number().int().min(40).max(200).default(80),
  dry: z.boolean().default(true),
  monthlyGenerationBudget: z.number().int().min(1).default(40),
  monthlyDownloadBudget: z.number().int().min(1).default(60),
  sunoModel: z.string().default('v6'),
  sunoPlan: SunoPlanSchema.default('premier'),
});
export type Settings = z.infer<typeof SettingsSchema>;

// ─────────────────────────────────────────────────────────────
// Journey — 여러 학습 경로를 ▶ 버튼 하나로 순회하기 위한 상태와 기록
// ─────────────────────────────────────────────────────────────

export const DEFAULT_ACTIVE_PATHS = ['curriculum', 'logic'];

export const JourneyActionSchema = z.enum(['done', 'skip', 'back', 'resume', 'jump', 'switch', 'reopen']);
export type JourneyAction = z.infer<typeof JourneyActionSchema>;

export const JourneyEventSchema = z.object({
  at: z.string(),
  action: JourneyActionSchema,
  /** 경로 id (curriculum · logic · family:<id>) */
  path: z.string(),
  /** 단계 키 (i:<악기>:<단계> · cmp:<단계> · fam:<군> · p:<Logic 패치 경로>) */
  key: z.string(),
});
export type JourneyEvent = z.infer<typeof JourneyEventSchema>;

export const JourneyStateSchema = z.object({
  /** ▶ 버튼이 순회하는 경로 목록 (순서대로 돌아가며 진행) */
  active: z.array(z.string()).default(DEFAULT_ACTIVE_PATHS),
  /** 지금 재생 중인 경로 */
  current: z.string().nullable().default(null),
  /** 경로별 현재 위치 (단계 키) — 경로를 오가도 각자 위치를 기억한다 */
  cursors: z.record(z.string(), z.string()).default({}),
});
export type JourneyState = z.infer<typeof JourneyStateSchema>;

export const JourneySchema = JourneyStateSchema.extend({
  history: z.array(JourneyEventSchema).default([]),
});
export type Journey = z.infer<typeof JourneySchema>;

export const JourneyUpdateSchema = z.object({
  state: JourneyStateSchema,
  event: JourneyEventSchema.omit({ at: true }).optional(),
  /** 'done' 과 함께 서버가 원자적으로 반영할 부수 효과 */
  effects: z
    .object({
      /** done 이 false 면 체크를 푼다 (완료 취소) */
      checklist: z.object({ instrument: z.string(), item: ChecklistIdSchema, done: z.boolean().default(true) }).optional(),
      patchListened: z.string().optional(),
      patchUnlistened: z.string().optional(),
      /** 실습 코스의 단계 완료 · 완료 취소 */
      projectStage: z.object({ id: z.string(), stage: z.string(), done: z.boolean() }).optional(),
    })
    .default({}),
  /** 변경 기록에 남길 이름 (예: "▶ 완료 · 피아노 · Sounds") */
  label: z.string().max(200).optional(),
});
export type JourneyUpdate = z.input<typeof JourneyUpdateSchema>;

// ─────────────────────────────────────────────────────────────
// Library file listing (API response)
// ─────────────────────────────────────────────────────────────

export const SlotIdSchema = z.enum([
  'sounds', 'timbre', 'register', 'articulation', 'dynamics', 'role', 'explore', 'logic', 'mine', 'study', 'chords',
]);
export const SLOT_IDS = SlotIdSchema.options;
export type SlotId = z.infer<typeof SlotIdSchema>;

export const LibFileSchema = z.object({
  /** instrument 폴더 기준 상대 경로 */
  rel: z.string(),
  name: z.string(),
  slot: SlotIdSchema,
  /** 'suno' | 'mine' — 테스트 폴더 안의 하위 폴더 */
  source: z.enum(['suno', 'mine', 'other']),
  size: z.number(),
  mtime: z.string(),
  kind: z.enum(['audio', 'midi', 'pdf', 'image', 'text', 'other']),
});
export type LibFile = z.infer<typeof LibFileSchema>;
