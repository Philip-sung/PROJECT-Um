import { z } from 'zod';
import { TestIdSchema, type Instrument, type TestId } from './schema';
import { SunoModeSchema } from './suno';

// ─────────────────────────────────────────────────────────────
// 거장 양식 — 소리와 악기의 속성을 깊이 쓴 작곡가·연주자·전통의 양식.
// 따로 공부하는 화면은 없고, 레슨의 showcase 가 악기 페이지의 한 단계에 예시로 들어간다.
// 음악사(concept · docs)는 그 예시의 배경으로만 접어 둔다.
// ─────────────────────────────────────────────────────────────

const kebab = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'kebab-case id');

export const StyleUnitSchema = z.object({
  id: kebab,
  order: z.number().int(),
  /** west = 서양음악사 골조, world = 세계·동양의 소리 */
  region: z.enum(['west', 'world']),
  title: z.string(),
  period: z.string(),
  summary: z.string(),
});
export type StyleUnit = z.infer<typeof StyleUnitSchema>;

export const StylePromptSchema = z.object({
  id: kebab,
  /** 한국어 짧은 제목 */
  title: z.string(),
  mode: SunoModeSchema,
  /** 복사해 붙여 넣는 영어 원문 (Custom 의 Styles, Sounds 의 설명, Studio 채팅창 문장) */
  style: z.string().min(1).max(1000),
  /** 영어 원문이 무엇을 표현하고 무엇을 요구하는지 한국어로 풀어 쓴 것 */
  ko: z.string().min(1),
  exclude: z.string().max(1000).default(''),
  /** Lyrics 칸: 연주곡이면 구조·메타 태그, 성악 레슨이면 가사 */
  lyrics: z.string().max(3000).default(''),
  lyricsKo: z.string().default(''),
  /** 성악이 본질인 양식(성가·판소리 등)은 false */
  instrumental: z.boolean().default(true),
  /** Sounds Loop · One Shot 에서 직접 고르는 값 */
  bpm: z.number().int().min(40).max(240).optional(),
  key: z.string().optional(),
  /** 결과를 기록할 앱 악기. 없으면 레슨의 첫 악기 */
  instrument: kebab.optional(),
  /** 화성이 레슨의 핵심일 때 코드 랩에 넣을 진행. 코드 랩이 이 진행으로 MIDI · 가이드 WAV 를 만들어 Studio · Cover 로 보낸다 */
  chart: z
    .object({
      key: z.string(),
      meter: z.enum(['4/4', '3/4', '6/8']),
      bpm: z.number().int().min(40).max(220),
      progression: z.string().min(1).max(600),
      ko: z.string(),
    })
    .optional(),
});
export type StylePrompt = z.infer<typeof StylePromptSchema>;

export const StyleLessonSchema = z.object({
  id: kebab,
  unit: kebab,
  order: z.number().int(),
  title: z.string(),
  /** 작곡가·연주자·전통 */
  who: z.string(),
  period: z.string(),
  /** 무엇을 배우는가 (음악론·화성론·음악사) */
  concept: z.string(),
  /** 이 양식이 소리와 악기의 어떤 속성을 깊이 썼는가 */
  property: z.string(),
  docs: z.array(z.object({ file: z.string(), section: z.string() })).min(1),
  /** 생성 전에 먼저 듣는, 음악사에서 모두가 인정하는 레퍼런스 */
  listen: z.array(z.object({ title: z.string(), by: z.string(), why: z.string() })).min(2),
  listenFor: z.array(z.string()).min(3),
  /** 악기 단계 프롬프트에 씌우는 양식 틀. 다른 악기 없이 독주로 성립해야 한다 */
  frame: z.object({ en: z.string().min(1).max(420), ko: z.string().min(1) }),
  /** 이 양식을 예시로 쓰는 악기와 단계. 악기 하나에 한 단계만 둔다 */
  showcase: z
    .array(
      z.object({
        instrument: kebab,
        test: TestIdSchema,
        ko: z.string(),
        /** listen 가운데 이 악기의 이 속성이 실제로 들리는 연주의 위치. 비면 앞의 둘 */
        listen: z.array(z.number().int().min(0)).default([]),
      }),
    )
    .default([]),
  instruments: z.array(kebab).min(1),
  /** 세계 음악 레슨이 서양음악사의 어느 레슨과 만나는가 */
  contact: kebab.optional(),
  prompts: z.array(StylePromptSchema).min(1),
});
export type StyleLesson = z.infer<typeof StyleLessonSchema>;

export const StyleUnitFileSchema = z.array(StyleUnitSchema);
export const StyleLessonFileSchema = z.array(StyleLessonSchema);

/** 한 단계에 두는 예시의 최대 개수. 검증이 이 수를 넘는 카탈로그를 막는다 */
export const MAX_STAGE_EXAMPLES = 3;

export interface Recording {
  title: string;
  by: string;
  why?: string;
}

/**
 * 악기 한 단계의 예시 하나: 먼저 들을 연주와, 그것을 Suno 로 재현하는 길.
 * - lesson: 거장 양식. 단계 프롬프트에 그 양식의 틀(frame)을 씌운다
 * - prompt: 이 악기에만 있는 예시. 고정된 프롬프트가 있다
 * - listen: 듣기만 하는 기준 연주. 단계의 기준 프롬프트로 만들어 비교한다
 */
export interface StageExample {
  key: string;
  kind: 'lesson' | 'prompt' | 'listen';
  title: string;
  byline: string;
  /** 이 악기의 이 단계에서 무엇을 듣는가 */
  why: string;
  listen: Recording[];
  frame?: StyleLesson['frame'];
  prompt?: { style: string; ko?: string; exclude?: string };
  lesson?: StyleLesson;
}

/** 레슨의 레퍼런스 설명은 양식 전체를 두고 쓴 것이라, 이 악기에서 들을 것을 적은 showcase 문장과 겹친다. 제목과 연주자만 쓴다 */
function lessonRecordings(lesson: StyleLesson, picks: readonly number[]): Recording[] {
  const chosen = picks.map((i) => lesson.listen[i]).filter((r): r is StyleLesson['listen'][number] => r !== undefined);
  return (chosen.length > 0 ? chosen : lesson.listen.slice(0, 2)).map((r) => ({ title: r.title, by: r.by }));
}

/** 악기 한 단계의 예시. 거장 양식 → 이 악기의 예시 → 기준 연주 순으로 잇는다 */
export function stageExamples(ins: Instrument, test: TestId, lessons: readonly StyleLesson[]): StageExample[] {
  const fromLessons = lessons.flatMap((lesson): StageExample[] => {
    const s = lesson.showcase.find((x) => x.instrument === ins.id && x.test === test);
    if (!s) return [];
    return [
      {
        key: `lesson:${lesson.id}`,
        kind: 'lesson',
        title: lesson.title,
        byline: `${lesson.who}, ${lesson.period}`,
        why: s.ko,
        listen: lessonRecordings(lesson, s.listen),
        frame: lesson.frame,
        lesson,
      },
    ];
  });
  const fromInstrument = ins.suno.examples
    .filter((e) => e.test === test)
    .map(
      (e): StageExample => ({
        key: `example:${e.title}`,
        kind: 'prompt',
        title: e.title,
        byline: e.ref?.by ?? '',
        why: e.goal,
        listen: e.ref ? [{ title: e.ref.title, by: e.ref.by }] : [],
        prompt: { style: e.style, ko: e.ko, exclude: e.exclude },
      }),
    );
  const fromReferences = ins.references
    .filter((r) => r.test === test)
    .map(
      (r): StageExample => ({
        key: `ref:${r.title}`,
        kind: 'listen',
        title: r.title,
        byline: r.by,
        why: r.why,
        listen: [{ title: r.title, by: r.by }],
      }),
    );
  return [...fromLessons, ...fromInstrument, ...fromReferences];
}
