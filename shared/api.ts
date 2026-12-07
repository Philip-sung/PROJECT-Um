import { z } from 'zod';
import {
  CurriculumStageSchema,
  FamilySchema,
  GenerationSchema,
  InstrumentSchema,
  LabStateSchema,
  LibFileSchema,
  PatchNoteSchema,
  PatchNotesSchema,
  QuizLogSchema,
  SettingsSchema,
  VideoRefSchema,
} from './schema';
import { ProjectSchema } from './course';
import { StyleLessonSchema, StyleUnitSchema } from './styles';

export const CatalogResponseSchema = z.object({
  families: z.array(FamilySchema),
  instruments: z.array(InstrumentSchema),
  curriculum: z.array(CurriculumStageSchema),
  units: z.array(StyleUnitSchema).default([]),
  lessons: z.array(StyleLessonSchema).default([]),
});
export type CatalogResponse = z.infer<typeof CatalogResponseSchema>;

export const InstrumentSummarySchema = z.object({
  checklist: z.record(z.string(), z.boolean()),
  done: z.number(),
  total: z.number(),
  generations: z.number(),
  passes: z.number(),
  files: z.number(),
  audio: z.number(),
  updatedAt: z.string(),
});
export type InstrumentSummary = z.infer<typeof InstrumentSummarySchema>;

export const OverviewResponseSchema = z.object({
  instruments: z.record(z.string(), InstrumentSummarySchema),
  /** 실습 코스 프로젝트별 단계 완료 여부 (▶ 플레이어의 완료 판정용) */
  projects: z.record(z.string(), z.record(z.string(), z.boolean())).default({}),
  month: z.object({ label: z.string(), generations: z.number(), downloads: z.number() }),
  settings: SettingsSchema,
  libraryDir: z.string(),
  capabilities: z.object({ finder: z.boolean(), logicScan: z.boolean(), auth: z.boolean() }),
});
export type OverviewResponse = z.infer<typeof OverviewResponseSchema>;

/** canSearch: 서버에 YouTube API 키가 있어 영상을 자동으로 찾을 수 있는가 */
export const VideoLookupResponseSchema = z.object({
  video: VideoRefSchema.nullable(),
  canSearch: z.boolean(),
  error: z.string().default(''),
});
export type VideoLookupResponse = z.infer<typeof VideoLookupResponseSchema>;

export const InstrumentLabResponseSchema = z.object({
  lab: LabStateSchema,
  files: z.array(LibFileSchema),
  notes: z.string(),
  dir: z.string(),
  exists: z.boolean(),
});
export type InstrumentLabResponse = z.infer<typeof InstrumentLabResponseSchema>;

export const LogicPatchViewSchema = z.object({
  path: z.string(),
  category: z.string(),
  folder: z.string(),
  name: z.string(),
  articulations: z.array(z.string()),
  installed: z.boolean(),
});
export type LogicPatchView = z.infer<typeof LogicPatchViewSchema>;

export const LogicResponseSchema = z.object({
  found: z.boolean(),
  logicApp: z.string(),
  logicVersion: z.string(),
  scannedAt: z.string(),
  patches: z.array(LogicPatchViewSchema),
  notes: PatchNotesSchema,
});
export type LogicResponse = z.infer<typeof LogicResponseSchema>;

export const PatchNoteUpdateSchema = z.object({ path: z.string(), note: PatchNoteSchema.partial() });

export const QuizItemSchema = z.object({
  instrument: z.string(),
  family: z.string(),
  rel: z.string(),
  url: z.string(),
  slot: z.string(),
  source: z.string(),
});
export type QuizItem = z.infer<typeof QuizItemSchema>;
export const QuizPoolResponseSchema = z.object({ items: z.array(QuizItemSchema), log: QuizLogSchema });

export const GenerationRowSchema = GenerationSchema.extend({ instrument: z.string(), family: z.string() });
export type GenerationRow = z.infer<typeof GenerationRowSchema>;
export const GenerationsResponseSchema = z.object({ rows: z.array(GenerationRowSchema) });

export const OkSchema = z.object({ ok: z.boolean() });
export const UploadResponseSchema = z.object({ saved: z.array(z.string()) });

/** library 상대 경로를 /files URL로 바꾼다 (각 세그먼트 인코딩). */
export function fileUrl(family: string, instrument: string, rel: string): string {
  return ['/files', family, instrument, ...rel.split('/')].map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/');
}

// ── 변경 기록 · 복원 지점 ────────────────────────────────────

export const HistoryEntrySchema = z.object({
  seq: z.number(),
  at: z.string(),
  updatedAt: z.string(),
  label: z.string(),
  group: z.string().nullable(),
  undone: z.boolean(),
});
export type HistoryEntry = z.infer<typeof HistoryEntrySchema>;

export const SnapshotInfoSchema = z.object({ name: z.string(), at: z.string(), label: z.string(), commit: z.string(), files: z.number() });
export type SnapshotInfo = z.infer<typeof SnapshotInfoSchema>;

/** cursor 는 적용된 변경의 개수다. entries[cursor..] 가 다시하기 대상이다. */
export const HistoryResponseSchema = z.object({
  cursor: z.number(),
  entries: z.array(HistoryEntrySchema),
  snapshots: z.array(SnapshotInfoSchema),
  commit: z.string(),
});
export type HistoryResponse = z.infer<typeof HistoryResponseSchema>;
export const HistoryMoveResponseSchema = HistoryResponseSchema.extend({ moved: z.string().nullable() });

// ── 실습 코스 ───────────────────────────────────────────────

export const ProjectFileSchema = z.object({
  /** 프로젝트 폴더 기준 상대 경로 (<단계>/<파일>) */
  rel: z.string(),
  name: z.string(),
  stage: z.string(),
  size: z.number(),
  mtime: z.string(),
  kind: z.enum(['audio', 'midi', 'pdf', 'image', 'text', 'other']),
});
export type ProjectFile = z.infer<typeof ProjectFileSchema>;

export const ProjectResponseSchema = z.object({ project: ProjectSchema.nullable(), files: z.array(ProjectFileSchema) });
export type ProjectResponse = z.infer<typeof ProjectResponseSchema>;

export const ProjectSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  kind: z.enum(['solo', 'ensemble']),
  template: z.string(),
  done: z.record(z.string(), z.boolean()),
  updatedAt: z.string(),
});
export const ProjectsResponseSchema = z.object({ projects: z.array(ProjectSummarySchema) });
