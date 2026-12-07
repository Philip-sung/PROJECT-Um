import { z } from 'zod';
import {
  CatalogResponseSchema,
  GenerationsResponseSchema,
  HistoryMoveResponseSchema,
  HistoryResponseSchema,
  ProjectResponseSchema,
  ProjectsResponseSchema,
  InstrumentLabResponseSchema,
  LogicResponseSchema,
  OkSchema,
  OverviewResponseSchema,
  QuizPoolResponseSchema,
  UploadResponseSchema,
  VideoLookupResponseSchema,
} from '../../shared/api';
import {
  JourneySchema,
  LabStateSchema,
  PatchNoteSchema,
  SettingsSchema,
  type GenerationInput,
  type JourneyUpdate,
  type PatchNote,
  type Settings,
  type SlotId,
} from '../../shared/schema';
import type { Score } from '../../shared/score';
import { ProjectSchema, type Project, type StageId } from '../../shared/course';

const ErrorSchema = z.object({ error: z.string() });

/** 기록을 바꾸는 요청이 끝날 때마다 알린다. 상단의 되돌리기 버튼이 이걸 듣고 최신 상태를 다시 읽는다. */
const mutationListeners = new Set<() => void>();
export function onMutation(fn: () => void): () => void {
  mutationListeners.add(fn);
  return () => {
    mutationListeners.delete(fn);
  };
}

async function request<S extends z.ZodType>(schema: S, url: string, init?: RequestInit): Promise<z.output<S>> {
  const res = await fetch(url, init);
  // 세션이 끝났으면 서버의 로그인 화면으로 보낸다. 로컬 실행(비밀번호 없음)에서는 401이 오지 않는다.
  if (res.status === 401 && !url.startsWith('/api/login')) window.location.assign('/login');
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const e = ErrorSchema.safeParse(data);
    throw new Error(e.success ? e.data.error : `HTTP ${res.status}`);
  }
  if (init?.method && init.method !== 'GET') mutationListeners.forEach((fn) => fn());
  return schema.parse(data);
}

function json(method: string, body: unknown): RequestInit {
  return { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

const enc = encodeURIComponent;

export const api = {
  catalog: () => request(CatalogResponseSchema, '/api/catalog'),
  studyDoc: (file: string, section?: string) =>
    request(z.object({ markdown: z.string() }), `/api/study-doc?file=${enc(file)}${section ? `&section=${enc(section)}` : ''}`),
  overview: () => request(OverviewResponseSchema, '/api/overview'),
  video: (title: string, by: string, search: boolean) =>
    request(VideoLookupResponseSchema, `/api/videos?title=${enc(title)}&by=${enc(by)}&search=${search ? '1' : '0'}`),
  pinVideo: (title: string, by: string, url: string) => request(VideoLookupResponseSchema, '/api/videos', json('PUT', { title, by, url })),
  forgetVideo: (title: string, by: string) => request(VideoLookupResponseSchema, '/api/videos', json('DELETE', { title, by })),
  instrument: (id: string) => request(InstrumentLabResponseSchema, `/api/instruments/${enc(id)}`),
  setChecklist: (id: string, item: string, done: boolean) =>
    request(LabStateSchema, `/api/instruments/${enc(id)}/checklist`, json('PUT', { item, done })),
  addGeneration: (id: string, g: GenerationInput) =>
    request(LabStateSchema, `/api/instruments/${enc(id)}/generations`, json('POST', g)),
  updateGeneration: (id: string, gid: string, g: Partial<GenerationInput>) =>
    request(LabStateSchema, `/api/instruments/${enc(id)}/generations/${enc(gid)}`, json('PUT', g)),
  deleteGeneration: (id: string, gid: string) =>
    request(LabStateSchema, `/api/instruments/${enc(id)}/generations/${enc(gid)}`, { method: 'DELETE' }),
  addLink: (id: string, title: string, url: string) =>
    request(LabStateSchema, `/api/instruments/${enc(id)}/links`, json('POST', { title, url })),
  deleteLink: (id: string, lid: string) =>
    request(LabStateSchema, `/api/instruments/${enc(id)}/links/${enc(lid)}`, { method: 'DELETE' }),
  saveScore: (id: string, score: Score) => request(LabStateSchema, `/api/instruments/${enc(id)}/score`, json('PUT', score)),
  saveNotes: (id: string, text: string) => request(OkSchema, `/api/instruments/${enc(id)}/notes`, json('PUT', { text })),
  upload: (id: string, slot: SlotId, source: 'suno' | 'mine', files: File[], prefix?: string) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    const q = new URLSearchParams({ slot, source });
    if (prefix) q.set('prefix', prefix);
    return request(UploadResponseSchema, `/api/instruments/${enc(id)}/upload?${q}`, { method: 'POST', body: fd });
  },
  moveFile: (id: string, rel: string, slot: SlotId, source: 'suno' | 'mine') =>
    request(z.object({ rel: z.string() }), `/api/instruments/${enc(id)}/files/move`, json('POST', { rel, slot, source })),
  trashFile: (id: string, rel: string) =>
    request(OkSchema, `/api/instruments/${enc(id)}/files?rel=${enc(rel)}`, { method: 'DELETE' }),
  open: (id?: string, rel?: string) => request(OkSchema, '/api/open', json('POST', { id, rel })),
  logic: () => request(LogicResponseSchema, '/api/logic'),
  rescanLogic: () => request(z.object({ ok: z.boolean(), patches: z.number() }), '/api/logic/rescan', { method: 'POST' }),
  savePatchNote: (path: string, note: Partial<PatchNote>) =>
    request(PatchNoteSchema, '/api/logic/notes', json('PUT', { path, note })),
  quizPool: () => request(QuizPoolResponseSchema, '/api/quiz/pool'),
  quizResult: (answer: string, guess: string, file: string) =>
    request(OkSchema, '/api/quiz/result', json('POST', { answer, guess, file })),
  generations: () => request(GenerationsResponseSchema, '/api/generations'),
  journey: () => request(JourneySchema, '/api/journey'),
  updateJourney: (u: JourneyUpdate) => request(JourneySchema, '/api/journey', json('POST', u)),
  settings: () => request(SettingsSchema, '/api/settings'),
  logout: () => request(OkSchema, '/api/logout', { method: 'POST' }),
  history: () => request(HistoryResponseSchema, '/api/history'),
  projects: () => request(ProjectsResponseSchema, '/api/projects'),
  project: (id: string) => request(ProjectResponseSchema, `/api/projects/${enc(id)}`),
  createProject: (p: Project) => request(ProjectSchema, `/api/projects/${enc(p.id)}`, json('PUT', p)),
  saveProjectScore: (id: string, score: Score) => request(ProjectSchema, `/api/projects/${enc(id)}/score`, json('PUT', score)),
  saveProjectIntent: (id: string, text: string) => request(ProjectSchema, `/api/projects/${enc(id)}/intent`, json('PUT', { text })),
  saveProjectStage: (id: string, stage: StageId, patch: { done?: boolean; note?: string; links?: string[] }) =>
    request(ProjectSchema, `/api/projects/${enc(id)}/stages/${stage}`, json('PUT', patch)),
  uploadProject: (id: string, stage: StageId, files: File[]) => {
    const fd = new FormData();
    for (const f of files) fd.append('files', f, f.name);
    return request(UploadResponseSchema, `/api/projects/${enc(id)}/upload?stage=${stage}`, { method: 'POST', body: fd });
  },
  trashProjectFile: (id: string, rel: string) => request(OkSchema, `/api/projects/${enc(id)}/files?rel=${enc(rel)}`, { method: 'DELETE' }),
  undo: () => request(HistoryMoveResponseSchema, '/api/history/undo', { method: 'POST' }),
  redo: () => request(HistoryMoveResponseSchema, '/api/history/redo', { method: 'POST' }),
  goTo: (seq: number) => request(HistoryMoveResponseSchema, '/api/history/goto', json('POST', { seq })),
  createSnapshot: (label: string) => request(HistoryResponseSchema, '/api/history/snapshots', json('POST', { label })),
  restoreSnapshot: (name: string) => request(HistoryMoveResponseSchema, `/api/history/snapshots/${enc(name)}/restore`, { method: 'POST' }),
  reset: (scope: 'progress' | 'instrument' | 'all', instrument?: string) => request(HistoryResponseSchema, '/api/history/reset', json('POST', { scope, instrument })),
  saveSettings: (s: Settings) => request(SettingsSchema, '/api/settings', json('PUT', s)),
};

export function midiUrl(id: string, kind: string, bpm: number): string {
  return `/api/midi/${enc(id)}/${kind}.mid?bpm=${bpm}`;
}
