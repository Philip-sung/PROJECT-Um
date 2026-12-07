import { execFile } from 'node:child_process';
import { existsSync, watch } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  CHECKLIST,
  GenerationInputSchema,
  GenerationSchema,
  JourneyUpdateSchema,
  PatchNoteSchema,
  SettingsSchema,
  SlotIdSchema,
  checklistFor,
  type Instrument,
  type LogicSnapshot,
} from '../shared/schema';
import { PatchNoteUpdateSchema, fileUrl, type InstrumentSummary } from '../shared/api';
import { ScoreSchema, isPitched } from '../shared/score';
import { ProjectIdSchema, ProjectSchema, STAGES, StageIdSchema, stageOf } from '../shared/course';
import { loadCatalog, type Catalog } from './catalog';
import { listStudyDocTitles, readDoc, readDocSection } from './docs';
import { findLogicApp, isInstalled, readSnapshot, scanLogic, writeSnapshot } from './logic';
import {
  LIB_ROOT,
  PathError,
  appendQuiz,
  ensureInstrumentDir,
  ensureLibraryRoot,
  exportEvaluations,
  inside,
  instrumentDir,
  isPass,
  listFiles,
  moveFile,
  readLab,
  readNotes,
  readJourney,
  readPatchNotes,
  readQuizLog,
  readSettings,
  storeUpload,
  trashFile,
  writeLab,
  removeRecord,
  listProjectFiles,
  listProjects,
  readProject,
  storeProjectUpload,
  trashProjectFile,
  writeProject,
  writeJourney,
  writeNotes,
  writePatchNotes,
  writeSettings,
} from './library';
import { buildMidi, MidiKindSchema } from './midi';
import { findVideo, forgetVideo, parseYouTubeId, pinVideo, youtubeKey } from './videos';
import { authGate } from './auth';
import {
  HistoryConflict,
  createSnapshot,
  goTo,
  inChange,
  journalView,
  listSnapshots,
  recordFiles,
  recordPath,
  redo,
  restoreSnapshot,
  snapshotOnBoot,
  undo,
} from './history';

export const ROOT = resolve(import.meta.dirname, '..');
const CATALOG_DIR = join(ROOT, 'catalog');
const SNAPSHOT = join(CATALOG_DIR, 'logic-patches.json');

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

// ── catalog cache (catalog/ 폴더가 바뀌면 다시 읽는다) ─────────

let catalogCache: Promise<Catalog> | null = null;
function getCatalog(): Promise<Catalog> {
  if (!catalogCache) {
    catalogCache = loadCatalog(CATALOG_DIR);
    catalogCache.catch(() => {
      catalogCache = null;
    });
  }
  return catalogCache;
}
// 운영 이미지의 catalog는 바뀌지 않으므로 감시하지 않는다. 감시자의 error 이벤트는 처리기가 없으면 프로세스를 죽인다.
if (process.env.NODE_ENV !== 'production') {
  try {
    watch(CATALOG_DIR, { recursive: true }, (_e, file) => {
      if (file && String(file).endsWith('.json') && !String(file).includes('logic-patches')) catalogCache = null;
    }).on('error', () => undefined);
  } catch {
    // recursive watch 미지원 환경 — 재시작 시 반영
  }
}

let snapshotCache: LogicSnapshot | null | undefined;
async function getSnapshot(): Promise<LogicSnapshot | null> {
  if (snapshotCache === undefined) snapshotCache = await readSnapshot(SNAPSHOT);
  return snapshotCache;
}

async function getInstrument(id: string): Promise<Instrument> {
  const cat = await getCatalog();
  const ins = cat.instruments.find((i) => i.id === id);
  if (!ins) throw new HttpError(404, `악기를 찾을 수 없음: ${id}`);
  return ins;
}

function param(req: Request, name: string): string {
  const v = req.params[name];
  if (typeof v !== 'string') throw new HttpError(400, `missing param ${name}`);
  return v;
}

function body<S extends z.ZodType>(schema: S, req: Request): z.infer<S> {
  const r = schema.safeParse(req.body);
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
  return r.data;
}

const SLOT_NAME: Record<string, string> = { sounds: 'Sounds (이전)', explore: '심화 탐구 (이전)', logic: 'Logic bounce', mine: '내 연주', study: '스터디 자료' };

/** 변경 기록에 보일 짧은 이름 */
function slotName(slot: string): string {
  return CHECKLIST.find((c) => c.id === slot)?.short ?? SLOT_NAME[slot] ?? slot;
}

const COMMIT = process.env.UM_COMMIT_STAMP ?? 'dev';

function monthKey(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

/** 이 서버가 돌고 있는 기계에서 할 수 있는 일. 클러스터에는 Finder도 Logic 앱도 없다. */
function capabilities(auth: boolean) {
  return { finder: process.platform === 'darwin', logicScan: findLogicApp() !== null, auth };
}

export function createApp(opts: { password?: string } = {}): express.Express {
  const password = opts.password ?? process.env.UM_PASSWORD ?? '';
  if (process.env.NODE_ENV === 'production' && password.length === 0) {
    throw new Error('운영 모드에는 UM_PASSWORD가 필요하다. 비밀번호 없이 공개 도메인에 업로드·삭제 API를 열 수 없다.');
  }
  const app = express();
  app.use(express.json({ limit: '2mb' }));
  if (password.length > 0) app.use(authGate({ password }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, commit: process.env.UM_COMMIT_STAMP ?? 'dev' });
  });

  // 정문 nginx 의 client_max_body_size 와 Ingress 의 proxy-body-size(256m)가 이 값과 짝이다. 한쪽만 바꾸면 다른 쪽에서 413 으로 잘린다.
  const upload = multer({ dest: join(LIB_ROOT, '.uploads'), limits: { fileSize: 256 * 1024 * 1024 } });

  // ── catalog ──────────────────────────────────────────────
  app.get('/api/catalog', async (_req, res) => {
    res.json(await getCatalog());
  });

  // 근거 문서 목록, 문서 전체, 또는 거장 양식 예시의 배경이 인용한 절 하나
  app.get('/api/study-docs', async (_req, res) => {
    res.json({ docs: await listStudyDocTitles() });
  });
  app.get('/api/study-doc', async (req, res) => {
    const q = z.object({ file: z.string().min(1).max(200), section: z.string().min(1).max(200).optional() }).safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'file 이 필요하다');
    const markdown = q.data.section ? await readDocSection(q.data.file, q.data.section) : await readDoc(q.data.file);
    if (markdown === null) throw new HttpError(404, `${q.data.file}${q.data.section ? ` 에서 "${q.data.section}" 절` : ''}을 찾지 못했다`);
    res.json({ markdown });
  });

  // 레퍼런스 연주를 앱 안에서 재생할 영상. search=1 이면 아직 없을 때 YouTube 에서 찾아 남긴다
  const VideoTarget = z.object({ title: z.string().min(1).max(300), by: z.string().max(300).default('') });
  app.get('/api/videos', async (req, res) => {
    const q = VideoTarget.extend({ search: z.enum(['0', '1']).default('0') }).safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'title 이 필요하다');
    const found = await findVideo(q.data.title, q.data.by, q.data.search === '1');
    res.json({ ...found, canSearch: youtubeKey().length > 0 });
  });
  app.put('/api/videos', async (req, res) => {
    const { title, by, url } = body(VideoTarget.extend({ url: z.string().min(1).max(500) }), req);
    const id = parseYouTubeId(url);
    if (!id) throw new HttpError(400, 'YouTube 영상 주소가 아니다');
    const video = await inChange(`영상 지정 · ${title}`, null, () => pinVideo(title, by, id));
    res.json({ video, canSearch: youtubeKey().length > 0, error: '' });
  });
  app.delete('/api/videos', async (req, res) => {
    const { title, by } = body(VideoTarget, req);
    await inChange(`영상 지정 해제 · ${title}`, null, () => forgetVideo(title, by));
    res.json({ video: null, canSearch: youtubeKey().length > 0, error: '' });
  });

  app.get('/api/overview', async (_req, res) => {
    const cat = await getCatalog();
    const settings = await readSettings();
    const now = new Date();
    const thisMonth = monthKey(now);
    let monthGenerations = 0;
    let monthDownloads = 0;
    const out: Record<string, InstrumentSummary> = {};
    for (const ins of cat.instruments) {
      if (!existsSync(instrumentDir(ins))) continue;
      const lab = await readLab(ins);
      const files = await listFiles(ins);
      monthGenerations += lab.generations.filter((g) => g.createdAt.startsWith(thisMonth)).length;
      monthDownloads += files.filter(
        (f) => f.kind === 'audio' && (f.source === 'suno' || f.slot === 'sounds' || f.slot === 'explore') && monthKey(new Date(f.mtime)) === thisMonth,
      ).length;
      const items = checklistFor(ins);
      const done = items.filter((c) => lab.checklist[c.id] === true).length;
      out[ins.id] = {
        checklist: lab.checklist,
        done,
        total: items.length,
        generations: lab.generations.length,
        passes: lab.generations.filter(isPass).length,
        files: files.length,
        audio: files.filter((f) => f.kind === 'audio').length,
        updatedAt: [lab.updatedAt, files[0]?.mtime ?? ''].sort().pop() ?? '',
      };
    }
    res.json({
      instruments: out,
      month: { label: thisMonth, generations: monthGenerations, downloads: monthDownloads },
      settings,
      libraryDir: LIB_ROOT,
      capabilities: capabilities(password.length > 0),
      projects: Object.fromEntries(
        (await listProjects()).map((p) => [p.id, Object.fromEntries(Object.entries(p.stages).map(([k, s]) => [k, s.done]))]),
      ),
    });
  });

  // ── instrument lab ───────────────────────────────────────
  app.get('/api/instruments/:id', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const dir = instrumentDir(ins);
    res.json({
      lab: await readLab(ins),
      files: await listFiles(ins),
      notes: await readNotes(ins),
      dir,
      exists: existsSync(dir),
    });
  });

  app.put('/api/instruments/:id/checklist', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const { item, done } = body(z.object({ item: z.string(), done: z.boolean() }), req);
    const name = CHECKLIST.find((c) => c.id === item)?.short ?? item;
    const saved = await inChange(`${ins.nameKo} · ${name} ${done ? '완료' : '완료 취소'}`, null, async () => {
      const lab = await readLab(ins);
      lab.checklist[item] = done;
      return writeLab(ins, lab);
    });
    res.json(saved);
  });

  app.post('/api/instruments/:id/generations', async (req, res) => {
    const cat = await getCatalog();
    const ins = await getInstrument(param(req, 'id'));
    const input = body(GenerationInputSchema, req);
    const saved = await inChange(`${ins.nameKo} · ${slotName(input.test)} 생성 기록 추가`, null, async () => {
      const lab = await readLab(ins);
      lab.generations.push({ ...input, id: crypto.randomUUID(), createdAt: new Date().toISOString() });
      return writeLab(ins, lab);
    });
    await exportEvaluations(cat.instruments);
    res.json(saved);
  });

  app.put('/api/instruments/:id/generations/:gid', async (req, res) => {
    const cat = await getCatalog();
    const ins = await getInstrument(param(req, 'id'));
    const gid = param(req, 'gid');
    const raw: unknown = req.body;
    if (typeof raw !== 'object' || raw === null) throw new HttpError(400, 'body must be an object');
    // .partial()은 빠진 키에도 default('')를 채우므로, 보낸 키만 골라 기존 기록 위에 덮고 전체 스키마로 검증한다
    const patch = Object.fromEntries(Object.entries(raw).filter(([k]) => k in GenerationInputSchema.shape));
    const saved = await inChange(`${ins.nameKo} · 생성 기록 수정`, `generation:${gid}`, async () => {
      const lab = await readLab(ins);
      const idx = lab.generations.findIndex((g) => g.id === gid);
      const current = lab.generations[idx];
      if (!current) throw new HttpError(404, 'generation not found');
      const merged = GenerationSchema.safeParse({ ...current, ...patch, id: current.id, createdAt: current.createdAt });
      if (!merged.success) throw new HttpError(400, merged.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '));
      lab.generations[idx] = merged.data;
      return writeLab(ins, lab);
    });
    await exportEvaluations(cat.instruments);
    res.json(saved);
  });

  app.delete('/api/instruments/:id/generations/:gid', async (req, res) => {
    const cat = await getCatalog();
    const ins = await getInstrument(param(req, 'id'));
    const gid = param(req, 'gid');
    const saved = await inChange(`${ins.nameKo} · 생성 기록 삭제`, null, async () => {
      const lab = await readLab(ins);
      lab.generations = lab.generations.filter((g) => g.id !== gid);
      return writeLab(ins, lab);
    });
    await exportEvaluations(cat.instruments);
    res.json(saved);
  });

  app.post('/api/instruments/:id/links', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const { title, url } = body(z.object({ title: z.string(), url: z.string().min(1) }), req);
    const saved = await inChange(`${ins.nameKo} · 링크 추가`, null, async () => {
      const lab = await readLab(ins);
      lab.links.push({ id: crypto.randomUUID(), title: title || url, url });
      return writeLab(ins, lab);
    });
    res.json(saved);
  });

  app.delete('/api/instruments/:id/links/:lid', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const lid = param(req, 'lid');
    const saved = await inChange(`${ins.nameKo} · 링크 삭제`, null, async () => {
      const lab = await readLab(ins);
      lab.links = lab.links.filter((l) => l.id !== lid);
      return writeLab(ins, lab);
    });
    res.json(saved);
  });

  app.put('/api/instruments/:id/notes', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const { text } = body(z.object({ text: z.string() }), req);
    await inChange(`${ins.nameKo} · 스터디 노트 편집`, `notes:${ins.id}`, () => writeNotes(ins, text));
    res.json({ ok: true });
  });

  app.put('/api/instruments/:id/score', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    if (!isPitched(ins)) throw new HttpError(400, `음높이가 없는 악기는 코드 랩을 쓸 수 없음: ${ins.id}`);
    const score = body(ScoreSchema, req);
    const cat = await getCatalog();
    const unknown = score.parts.map((p) => p.instrument).filter((id) => !cat.instruments.some((i) => i.id === id && isPitched(i)));
    if (unknown.length > 0) throw new HttpError(400, `편성에 쓸 수 없는 악기: ${unknown.join(', ')}`);
    const saved = await inChange(`${ins.nameKo} · 코드 랩 진행 편집`, `score:${ins.id}`, async () => {
      const lab = await readLab(ins);
      return writeLab(ins, { ...lab, score });
    });
    res.json(saved);
  });

  app.post('/api/instruments/:id/upload', upload.array('files', 50), async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const q = z
      .object({ slot: SlotIdSchema, source: z.enum(['suno', 'mine']).default('suno'), prefix: z.string().max(120).optional() })
      .safeParse(req.query);
    if (!q.success) throw new HttpError(400, 'slot/source 쿼리가 올바르지 않음');
    const files = Array.isArray(req.files) ? req.files : [];
    const saved: string[] = [];
    await inChange(`${ins.nameKo} · ${slotName(q.data.slot)} 파일 ${files.length}개 올림`, null, async () => {
      for (const f of files) {
        // multer는 multipart 파일명을 latin1로 디코딩한다 — 한글 파일명 복원
        const original = Buffer.from(f.originalname, 'latin1').toString('utf8');
        // Logic bounce는 파일명 앞에 패치 이름을 붙여 패치와 자동 연결되게 한다
        const name = q.data.prefix && !original.toLowerCase().includes(q.data.prefix.toLowerCase()) ? `${q.data.prefix} - ${original}` : original;
        saved.push(await storeUpload(ins, q.data.slot, q.data.source, f.path, name));
      }
    });
    res.json({ saved });
  });

  app.post('/api/instruments/:id/files/move', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const { rel, slot, source } = body(z.object({ rel: z.string(), slot: SlotIdSchema, source: z.enum(['suno', 'mine']) }), req);
    const moved = await inChange(`${ins.nameKo} · 파일 이동 (${rel.split('/').pop() ?? rel})`, null, () => moveFile(ins, rel, slot, source));
    res.json({ rel: moved });
  });

  app.delete('/api/instruments/:id/files', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const rel = z.string().min(1).parse(req.query.rel);
    await inChange(`${ins.nameKo} · 파일 삭제 (${rel.split('/').pop() ?? rel})`, null, () => trashFile(ins, rel));
    res.json({ ok: true });
  });

  /** Finder에서 폴더 열기 / 파일 위치 표시 (macOS open) */
  app.post('/api/open', async (req, res) => {
    if (!capabilities(false).finder) throw new HttpError(501, 'Finder 열기는 macOS에서 띄운 서버에서만 된다');
    const { id, rel } = body(z.object({ id: z.string().optional(), rel: z.string().optional() }), req);
    let target = LIB_ROOT;
    if (id) {
      const ins = await getInstrument(id);
      await ensureInstrumentDir(ins);
      target = rel ? inside(instrumentDir(ins), rel) : instrumentDir(ins);
    }
    await mkdir(LIB_ROOT, { recursive: true });
    const isFile = existsSync(target) && (await stat(target)).isFile();
    execFile('open', isFile ? ['-R', target] : [target], () => undefined);
    res.json({ ok: true });
  });

  // ── MIDI templates ───────────────────────────────────────
  app.get('/api/midi/:id/:kind', async (req, res) => {
    const ins = await getInstrument(param(req, 'id'));
    const kind = MidiKindSchema.parse(param(req, 'kind').replace(/\.mid$/, ''));
    const bpm = z.coerce.number().int().min(30).max(240).catch(80).parse(req.query.bpm);
    const bytes = buildMidi(ins, kind, bpm);
    res.setHeader('Content-Type', 'audio/midi');
    res.setHeader('Content-Disposition', `attachment; filename="${ins.id}-${kind}-${bpm}bpm.mid"`);
    res.send(Buffer.from(bytes));
  });

  // ── Logic Pro ────────────────────────────────────────────
  app.get('/api/logic', async (_req, res) => {
    const snap = await getSnapshot();
    res.json({
      found: findLogicApp() !== null,
      logicApp: snap?.logicApp ?? findLogicApp() ?? '',
      logicVersion: snap?.logicVersion ?? '',
      scannedAt: snap?.scannedAt ?? '',
      patches: (snap?.patches ?? []).map((p) => ({
        path: p.path,
        category: p.category,
        folder: p.folder,
        name: p.name,
        articulations: p.articulations,
        installed: isInstalled(p),
      })),
      notes: await readPatchNotes(),
    });
  });

  app.post('/api/logic/rescan', async (_req, res) => {
    if (!capabilities(false).logicScan) throw new HttpError(400, '이 서버에는 Logic Pro가 없다. Mac에서 npm run scan:logic 으로 스냅샷을 갱신해 배포한다.');
    const snap = await scanLogic();
    await writeSnapshot(SNAPSHOT, snap);
    snapshotCache = snap;
    res.json({ ok: true, patches: snap.patches.length });
  });

  app.put('/api/logic/notes', async (req, res) => {
    const { path, note } = body(PatchNoteUpdateSchema, req);
    const name = path.split('/').pop() ?? path;
    const label = note.listened === undefined ? `Logic · ${name} 메모` : `Logic · ${name} ${note.listened ? '들어 봤음' : '들어 봤음 해제'}`;
    const saved = await inChange(label, note.listened === undefined ? `patch:${path}` : null, async () => {
      const notes = await readPatchNotes();
      const prev = notes[path] ?? PatchNoteSchema.parse({});
      notes[path] = { ...prev, ...note, updatedAt: new Date().toISOString() };
      await writePatchNotes(notes);
      return notes[path];
    });
    res.json(saved);
  });

  // ── journey (▶ 학습 플레이어) ─────────────────────────────
  app.get('/api/journey', async (_req, res) => {
    res.json(await readJourney());
  });

  app.post('/api/journey', async (req, res) => {
    const { state, event, effects, label } = body(JourneyUpdateSchema, req);
    const checklist = effects.checklist;
    if (checklist) await getInstrument(checklist.instrument);
    // 위치만 옮기는 동작(이어서·이동·전환)은 되돌릴 만한 변경이 아니라서 한 묶음으로 합쳐 기록을 어지럽히지 않는다
    const navigation = !event || ['resume', 'jump', 'switch', 'back'].includes(event.action);
    const next = await inChange(label ?? `▶ ${event?.action ?? '경로 설정'}`, navigation ? 'journey:nav' : null, async () => {
      if (checklist) {
        const ins = await getInstrument(checklist.instrument);
        const lab = await readLab(ins);
        lab.checklist[checklist.item] = checklist.done;
        await writeLab(ins, lab);
      }
      if (effects.projectStage) {
        const ps = effects.projectStage;
        const project = await readProject(ProjectIdSchema.parse(ps.id));
        const stage = StageIdSchema.parse(ps.stage);
        if (project) await writeProject({ ...project, stages: { ...project.stages, [stage]: { ...stageOf(project, stage), done: ps.done } } });
      }
      const patch = effects.patchListened ?? effects.patchUnlistened;
      if (patch) {
        const notes = await readPatchNotes();
        const prev = notes[patch] ?? PatchNoteSchema.parse({});
        notes[patch] = { ...prev, listened: effects.patchListened !== undefined, updatedAt: new Date().toISOString() };
        await writePatchNotes(notes);
      }
      const journey = await readJourney();
      const updated = {
        ...state,
        history: event ? [...journey.history, { ...event, at: new Date().toISOString() }] : journey.history,
      };
      await writeJourney(updated);
      return updated;
    });
    res.json(next);
  });

  // ── blind quiz ───────────────────────────────────────────
  app.get('/api/quiz/pool', async (_req, res) => {
    const cat = await getCatalog();
    const items = [];
    for (const ins of cat.instruments) {
      if (!existsSync(instrumentDir(ins))) continue;
      for (const f of await listFiles(ins)) {
        // 코드 랩 결과는 여러 악기가 섞일 수 있어 정답 악기 하나로 채점할 수 없다
        if (f.kind !== 'audio' || f.slot === 'chords') continue;
        items.push({ instrument: ins.id, family: ins.family, rel: f.rel, url: fileUrl(ins.family, ins.id, f.rel), slot: f.slot, source: f.source });
      }
    }
    res.json({ items, log: await readQuizLog() });
  });

  app.post('/api/quiz/result', async (req, res) => {
    const r = body(z.object({ answer: z.string(), guess: z.string(), file: z.string() }), req);
    await inChange(`블라인드 테스트 답 (${r.answer === r.guess ? '정답' : '오답'})`, null, () => appendQuiz({ ...r, at: new Date().toISOString() }));
    res.json({ ok: true });
  });

  // ── evaluations & settings ───────────────────────────────
  app.get('/api/generations', async (_req, res) => {
    const cat = await getCatalog();
    const rows = [];
    for (const ins of cat.instruments) {
      if (!existsSync(instrumentDir(ins))) continue;
      const lab = await readLab(ins);
      for (const g of lab.generations) rows.push({ ...g, instrument: ins.id, family: ins.family });
    }
    rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    res.json({ rows });
  });

  app.get('/api/evaluations.csv', async (_req, res) => {
    const cat = await getCatalog();
    const csv = await exportEvaluations(cat.instruments);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="evaluations.csv"');
    res.send('﻿' + csv);
  });

  app.get('/api/settings', async (_req, res) => {
    res.json(await readSettings());
  });

  app.put('/api/settings', async (req, res) => {
    const s = body(SettingsSchema, req);
    await inChange('설정 변경', 'settings', () => writeSettings(s));
    res.json(s);
  });

  // ── 실습 코스 ─────────────────────────────────────────────
  const projectParam = (req: Request) => {
    const id = ProjectIdSchema.safeParse(param(req, 'id'));
    if (!id.success) throw new HttpError(400, '프로젝트 id 가 올바르지 않음');
    return id.data;
  };
  const mustProject = async (id: string) => {
    const p = await readProject(id);
    if (!p) throw new HttpError(404, `프로젝트를 찾을 수 없음: ${id}`);
    return p;
  };

  app.get('/api/projects', async (_req, res) => {
    const projects = await listProjects();
    res.json({
      projects: projects.map((p) => ({
        id: p.id,
        title: p.title,
        kind: p.kind,
        template: p.template,
        done: Object.fromEntries(Object.entries(p.stages).map(([k, s]) => [k, s.done])),
        updatedAt: p.updatedAt,
      })),
    });
  });

  app.get('/api/projects/:id', async (req, res) => {
    const id = projectParam(req);
    res.json({ project: await readProject(id), files: await listProjectFiles(id) });
  });

  /** 코스를 처음 열 때 템플릿으로 만든다. 이미 있으면 그대로 돌려준다(덮어쓰지 않는다). */
  app.put('/api/projects/:id', async (req, res) => {
    const id = projectParam(req);
    const input = body(ProjectSchema, req);
    if (input.id !== id) throw new HttpError(400, 'id 불일치');
    const existing = await readProject(id);
    if (existing) {
      res.json(existing);
      return;
    }
    res.json(await inChange(`실습 시작 · ${input.title}`, null, () => writeProject(input)));
  });

  app.put('/api/projects/:id/score', async (req, res) => {
    const id = projectParam(req);
    const score = body(ScoreSchema, req);
    const saved = await inChange('실습 · 진행 편집', `project-score:${id}`, async () => {
      const p = await mustProject(id);
      return writeProject({ ...p, score });
    });
    res.json(saved);
  });

  app.put('/api/projects/:id/intent', async (req, res) => {
    const id = projectParam(req);
    const { text } = body(z.object({ text: z.string().max(4000) }), req);
    const saved = await inChange('실습 · 의도 메모', `project-intent:${id}`, async () => {
      const p = await mustProject(id);
      return writeProject({ ...p, intent: text });
    });
    res.json(saved);
  });

  app.put('/api/projects/:id/stages/:stage', async (req, res) => {
    const id = projectParam(req);
    const stage = StageIdSchema.parse(param(req, 'stage'));
    const patch = body(z.object({ done: z.boolean().optional(), note: z.string().max(4000).optional(), links: z.array(z.string().max(500)).max(30).optional() }), req);
    const title = STAGES.find((s) => s.id === stage)?.title ?? stage;
    const label = patch.done === undefined ? `실습 · ${title} 메모` : `실습 · ${title} ${patch.done ? '완료' : '완료 취소'}`;
    const saved = await inChange(label, patch.done === undefined ? `project-stage:${id}:${stage}` : null, async () => {
      const p = await mustProject(id);
      const cur = stageOf(p, stage);
      return writeProject({ ...p, stages: { ...p.stages, [stage]: { done: patch.done ?? cur.done, note: patch.note ?? cur.note, links: patch.links ?? cur.links } } });
    });
    res.json(saved);
  });

  app.post('/api/projects/:id/upload', upload.array('files', 50), async (req, res) => {
    const id = projectParam(req);
    const stage = StageIdSchema.parse(req.query.stage);
    const p = await mustProject(id);
    const files = Array.isArray(req.files) ? req.files : [];
    const saved: string[] = [];
    await inChange(`실습 · ${p.title} · ${STAGES.find((s) => s.id === stage)?.title ?? stage} 파일 ${files.length}개 올림`, null, async () => {
      for (const f of files) saved.push(await storeProjectUpload(id, stage, f.path, Buffer.from(f.originalname, 'latin1').toString('utf8')));
    });
    res.json({ saved });
  });

  app.delete('/api/projects/:id/files', async (req, res) => {
    const id = projectParam(req);
    const rel = z.string().min(1).parse(req.query.rel);
    await inChange(`실습 · 파일 삭제 (${rel.split('/').pop() ?? rel})`, null, () => trashProjectFile(id, rel));
    res.json({ ok: true });
  });

  // ── 변경 기록 · 되돌리기 · 복원 지점 · 초기화 ──────────────
  const afterHistory = async () => {
    const cat = await getCatalog();
    await exportEvaluations(cat.instruments);
  };
  const historyState = async () => ({ ...(await journalView()), snapshots: await listSnapshots(), commit: COMMIT });

  app.get('/api/history', async (_req, res) => {
    res.json(await historyState());
  });

  app.post('/api/history/undo', async (_req, res) => {
    const entry = await undo();
    await afterHistory();
    res.json({ moved: entry?.label ?? null, ...(await historyState()) });
  });

  app.post('/api/history/redo', async (_req, res) => {
    const entry = await redo();
    await afterHistory();
    res.json({ moved: entry?.label ?? null, ...(await historyState()) });
  });

  app.post('/api/history/goto', async (req, res) => {
    const { seq } = body(z.object({ seq: z.number().int().min(0) }), req);
    const entry = await goTo(seq);
    await afterHistory();
    res.json({ moved: entry?.label ?? null, ...(await historyState()) });
  });

  app.post('/api/history/snapshots', async (req, res) => {
    const { label } = body(z.object({ label: z.string().max(80).default('') }), req);
    await createSnapshot(label.trim() || '직접 만든 복원 지점', COMMIT);
    res.json(await historyState());
  });

  app.post('/api/history/snapshots/:name/restore', async (req, res) => {
    const restored = await restoreSnapshot(param(req, 'name'));
    if (!restored) throw new HttpError(404, '복원 지점을 찾을 수 없음');
    await afterHistory();
    res.json({ moved: restored.label, ...(await historyState()) });
  });

  /** 초기화도 변경 하나로 남긴다. 오디오·자료 파일과 설정은 건드리지 않는다. */
  app.post('/api/history/reset', async (req, res) => {
    const { scope, instrument } = body(z.object({ scope: z.enum(['progress', 'instrument', 'all']), instrument: z.string().optional() }), req);
    const cat = await getCatalog();
    if (scope === 'instrument') {
      const ins = await getInstrument(instrument ?? '');
      await inChange(`초기화 · ${ins.nameKo} 기록 전체`, null, async () => {
        await removeRecord(join(instrumentDir(ins), 'lab.json'));
        await removeRecord(join(instrumentDir(ins), 'notes.md'));
      });
    } else if (scope === 'progress') {
      await inChange('초기화 · 학습 진행 (체크리스트 · ▶ 플레이어 · Logic 들어 봤음 · 실습 코스 단계)', null, async () => {
        for (const p of await listProjects()) {
          if (Object.values(p.stages).some((s) => s.done)) {
            await writeProject({ ...p, stages: Object.fromEntries(Object.entries(p.stages).map(([k, s]) => [k, { ...s, done: false }])) });
          }
        }
        for (const ins of cat.instruments) {
          if (!existsSync(join(instrumentDir(ins), 'lab.json'))) continue;
          const lab = await readLab(ins);
          if (Object.keys(lab.checklist).length > 0) await writeLab(ins, { ...lab, checklist: {} });
        }
        await removeRecord(join(LIB_ROOT, 'journey.json'));
        const notes = await readPatchNotes();
        if (Object.values(notes).some((n) => n.listened)) {
          await writePatchNotes(Object.fromEntries(Object.entries(notes).map(([k, n]) => [k, { ...n, listened: false }])));
        }
      });
    } else {
      await inChange('초기화 · 모든 기록 (파일과 설정은 유지)', null, async () => {
        for (const rel of await recordFiles()) {
          if (rel !== 'settings.json') await removeRecord(recordPath(rel));
        }
      });
    }
    await afterHistory();
    res.json(await historyState());
  });

  // ── library files (audio · pdf · image) ──────────────────
  app.use('/files', express.static(LIB_ROOT, { dotfiles: 'ignore', index: false }));

  app.use('/api', (_req, _res, next) => next(new HttpError(404, 'not found')));
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status = err instanceof HttpError ? err.status : err instanceof HistoryConflict ? 409 : err instanceof z.ZodError || err instanceof PathError ? 400 : 500;
    const message = err instanceof Error ? err.message : String(err);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: message });
  });

  return app;
}

export async function prepare(): Promise<void> {
  await ensureLibraryRoot();
  await mkdir(join(LIB_ROOT, '.uploads'), { recursive: true });
  await snapshotOnBoot(COMMIT);
}
