import { z } from 'zod';
import { TestIdSchema, type Instrument, type TestId } from './schema';
import { SunoModeSchema } from './suno';

// ─────────────────────────────────────────────────────────────
// 양식 스터디 — 소리와 악기의 속성을 깊이 쓴 작곡가·연주자·전통의 양식을 재현하며 배운다.
// 레슨 하나는 근거 문서(docs/study)의 절을 인용하고, 먼저 들을 레퍼런스와 Suno 프롬프트를 함께 가진다.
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
  /** T1~T5 독주 프롬프트에 씌우는 양식 틀. 다른 악기 없이 독주로 성립해야 한다 */
  frame: z.object({ en: z.string().min(1).max(420), ko: z.string().min(1) }),
  /** 이 양식이 특히 잘 보여 주는 악기 × 테스트 */
  showcase: z.array(z.object({ instrument: kebab, test: TestIdSchema, ko: z.string() })).default([]),
  instruments: z.array(kebab).min(1),
  /** 세계 음악 레슨이 서양음악사의 어느 레슨과 만나는가 */
  contact: kebab.optional(),
  prompts: z.array(StylePromptSchema).min(1),
});
export type StyleLesson = z.infer<typeof StyleLessonSchema>;

export const StyleUnitFileSchema = z.array(StyleUnitSchema);
export const StyleLessonFileSchema = z.array(StyleLessonSchema);

export function promptInstrument(lesson: StyleLesson, prompt: StylePrompt): string {
  return prompt.instrument ?? lesson.instruments[0] ?? '';
}

/** 이 악기가 등장하는 레슨 (showcase 로만 등장해도 포함) */
export function lessonsFor(insId: string, lessons: readonly StyleLesson[]): StyleLesson[] {
  return lessons.filter((l) => l.instruments.includes(insId) || l.showcase.some((s) => s.instrument === insId));
}

export interface FrameOption {
  lesson: StyleLesson;
  /** 이 악기 × 이 테스트를 특히 잘 보여 준다고 레슨이 밝힌 경우의 설명 */
  showcase?: string;
}

/**
 * T1~T5 에서 고를 양식 틀. 이 악기 × 이 테스트의 showcase 가 있는 레슨을 앞에 두고,
 * 나머지는 시대순(레슨 순서)으로 잇는다.
 */
export function frameOptions(ins: Instrument, test: TestId, lessons: readonly StyleLesson[]): FrameOption[] {
  const mine = lessonsFor(ins.id, lessons);
  const hit = (l: StyleLesson) => l.showcase.find((s) => s.instrument === ins.id && s.test === test);
  const first = mine.filter((l) => hit(l)).map((lesson) => ({ lesson, showcase: hit(lesson)?.ko }));
  const rest = mine.filter((l) => !hit(l)).map((lesson) => ({ lesson }));
  return [...first, ...rest];
}
