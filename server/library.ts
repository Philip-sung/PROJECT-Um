import { existsSync } from 'node:fs';
import { mkdir, readdir, readFile, rename, stat, writeFile, copyFile, unlink } from 'node:fs/promises';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import type { z } from 'zod';
import {
  JourneySchema,
  LabStateSchema,
  PatchNotesSchema,
  VideoMapSchema,
  QuizLogSchema,
  SettingsSchema,
  SlotIdSchema,
  type Instrument,
  type LabState,
  type LibFile,
  type SlotId,
  type Generation,
  type Settings,
  type QuizResult,
  type Journey,
} from '../shared/schema';
import { SLOT_DIRS, TEST_SLOTS, classifyKind } from '../shared/slots';
import { journalArrival, journaledRename, journaledWrite, quarantine } from './history';
import { ProjectSchema, type Project } from '../shared/course';
import type { ProjectFile } from '../shared/api';
import { LIB_ROOT } from './paths';

export { LIB_ROOT };
const TRASH = join(LIB_ROOT, '.trash');

export class PathError extends Error {}

/** base 안쪽 경로만 허용 — 경로 조작(../) 방지 */
export function inside(base: string, rel: string): string {
  const full = resolve(base, rel);
  if (full !== base && !full.startsWith(base + sep)) throw new PathError(`허용되지 않은 경로: ${rel}`);
  return full;
}

export function instrumentDir(ins: Instrument): string {
  return join(LIB_ROOT, ins.family, ins.id);
}

export async function ensureInstrumentDir(ins: Instrument): Promise<string> {
  const dir = instrumentDir(ins);
  for (const slot of Object.keys(SLOT_DIRS)) {
    const sd = slotDir(slot);
    if (TEST_SLOTS.has(slot)) {
      await mkdir(join(dir, sd, 'suno'), { recursive: true });
      await mkdir(join(dir, sd, 'mine'), { recursive: true });
    } else {
      await mkdir(join(dir, sd), { recursive: true });
    }
  }
  const notes = join(dir, 'notes.md');
  if (!existsSync(notes)) {
    await writeFile(notes, `# ${ins.nameKo} (${ins.nameEn}) 스터디 노트\n\n`, 'utf8');
  }
  return dir;
}

function slotDir(slot: string): string {
  for (const [k, v] of Object.entries(SLOT_DIRS)) if (k === slot) return v;
  throw new Error(`알 수 없는 slot: ${slot}`);
}

async function readJsonFile<S extends z.ZodType>(file: string, schema: S, fallback: z.infer<S>): Promise<z.infer<S>> {
  if (!existsSync(file)) return fallback;
  try {
    const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
    const parsed = schema.safeParse(raw);
    if (parsed.success) return parsed.data;
    console.warn(`[library] ${file} 스키마 불일치 — 원본을 .history/quarantine 에 떼어 두고 기본값 사용:`, parsed.error.issues[0]?.message);
    await quarantine(file);
    return fallback;
  } catch (e) {
    console.warn(`[library] ${file} 읽기 실패 — 원본을 .history/quarantine 에 떼어 두고 기본값 사용:`, e);
    await quarantine(file);
    return fallback;
  }
}

async function writeJsonFile(file: string, data: unknown): Promise<void> {
  const text = JSON.stringify(data, null, 2) + '\n';
  await journaledWrite(file, text, async () => {
    await mkdir(dirname(file), { recursive: true });
    const tmp = `${file}.tmp`;
    await writeFile(tmp, text, 'utf8');
    await rename(tmp, file);
  });
}

// ── lab.json ────────────────────────────────────────────────

export async function readLab(ins: Instrument): Promise<LabState> {
  return readJsonFile(join(instrumentDir(ins), 'lab.json'), LabStateSchema, LabStateSchema.parse({}));
}

export async function writeLab(ins: Instrument, lab: LabState): Promise<LabState> {
  await ensureInstrumentDir(ins);
  const next = { ...lab, updatedAt: new Date().toISOString() };
  await writeJsonFile(join(instrumentDir(ins), 'lab.json'), next);
  return next;
}

/** 기록 파일 하나를 지운다(초기화). 변경 기록에 남으므로 되돌릴 수 있다. */
export async function removeRecord(file: string): Promise<void> {
  await journaledWrite(file, null, async () => {
    if (existsSync(file)) await unlink(file);
  });
}

export async function readNotes(ins: Instrument): Promise<string> {
  const f = join(instrumentDir(ins), 'notes.md');
  return existsSync(f) ? readFile(f, 'utf8') : '';
}

export async function writeNotes(ins: Instrument, text: string): Promise<void> {
  await ensureInstrumentDir(ins);
  const file = join(instrumentDir(ins), 'notes.md');
  await journaledWrite(file, text, () => writeFile(file, text, 'utf8'));
}

// ── files ───────────────────────────────────────────────────

function slotOfDir(top: string): SlotId | null {
  for (const [k, v] of Object.entries(SLOT_DIRS)) {
    if (v !== top) continue;
    const parsed = SlotIdSchema.safeParse(k);
    if (parsed.success) return parsed.data;
  }
  return null;
}

export async function listFiles(ins: Instrument): Promise<LibFile[]> {
  const dir = instrumentDir(ins);
  if (!existsSync(dir)) return [];
  const out: LibFile[] = [];
  async function walk(d: string): Promise<void> {
    for (const e of await readdir(d, { withFileTypes: true })) {
      if (e.name.startsWith('.')) continue;
      const full = join(d, e.name);
      if (e.isDirectory()) {
        await walk(full);
        continue;
      }
      const rel = relative(dir, full).split(sep).join('/');
      const parts = rel.split('/');
      if (parts.length < 2) continue; // lab.json, notes.md 등 루트 파일
      const slot = slotOfDir(parts[0] ?? '');
      if (!slot) continue;
      const sub = parts.length >= 3 ? parts[1] : '';
      const st = await stat(full);
      out.push({
        rel,
        name: e.name,
        slot,
        source: sub === 'suno' ? 'suno' : sub === 'mine' ? 'mine' : slot === 'mine' ? 'mine' : 'other',
        size: st.size,
        mtime: st.mtime.toISOString(),
        kind: classifyKind(e.name),
      });
    }
  }
  await walk(dir);
  return out.sort((a, b) => b.mtime.localeCompare(a.mtime));
}

function safeName(name: string): string {
  const cleaned = basename(name).replace(/[\/\\:*?"<>|\u0000-\u001f]/g, '_').trim();
  return cleaned.length > 0 ? cleaned : 'file';
}

async function uniquePath(dir: string, name: string): Promise<string> {
  const ext = extname(name);
  const stem = name.slice(0, name.length - ext.length);
  let candidate = join(dir, name);
  for (let i = 2; existsSync(candidate); i++) candidate = join(dir, `${stem} (${i})${ext}`);
  return candidate;
}

export function targetDir(ins: Instrument, slot: SlotId, source: 'suno' | 'mine'): string {
  const base = join(instrumentDir(ins), slotDir(slot));
  return TEST_SLOTS.has(slot) ? join(base, source) : base;
}

export async function storeUpload(
  ins: Instrument,
  slot: SlotId,
  source: 'suno' | 'mine',
  tmpPath: string,
  originalName: string,
): Promise<string> {
  await ensureInstrumentDir(ins);
  const dir = targetDir(ins, slot, source);
  await mkdir(dir, { recursive: true });
  const dest = await uniquePath(dir, safeName(originalName));
  try {
    await rename(tmpPath, dest);
  } catch {
    await copyFile(tmpPath, dest);
    await unlink(tmpPath);
  }
  journalArrival(dest);
  return relative(instrumentDir(ins), dest).split(sep).join('/');
}

export async function moveFile(ins: Instrument, rel: string, slot: SlotId, source: 'suno' | 'mine'): Promise<string> {
  const from = inside(instrumentDir(ins), rel);
  const dir = targetDir(ins, slot, source);
  await mkdir(dir, { recursive: true });
  const dest = await uniquePath(dir, basename(from));
  await rename(from, dest);
  journaledRename(from, dest);
  return relative(instrumentDir(ins), dest).split(sep).join('/');
}

/** 삭제 대신 library/.trash 로 옮긴다 (되돌릴 수 있게). */
export async function trashFile(ins: Instrument, rel: string): Promise<void> {
  const from = inside(instrumentDir(ins), rel);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = join(TRASH, `${stamp}__${ins.id}__${rel.split('/').join('__')}`);
  await mkdir(TRASH, { recursive: true });
  await rename(from, dest);
  journaledRename(from, dest);
}

// ── 실습 코스 프로젝트 (library/projects/<id>/) ──────────────

export function projectDir(id: string): string {
  return inside(join(LIB_ROOT, 'projects'), id);
}

export async function readProject(id: string): Promise<Project | null> {
  return readJsonFile(join(projectDir(id), 'project.json'), ProjectSchema.nullable(), null);
}

export async function writeProject(p: Project): Promise<Project> {
  const next = { ...p, updatedAt: new Date().toISOString() };
  await writeJsonFile(join(projectDir(p.id), 'project.json'), next);
  return next;
}

export async function listProjects(): Promise<Project[]> {
  const root = join(LIB_ROOT, 'projects');
  if (!existsSync(root)) return [];
  const out: Project[] = [];
  for (const e of await readdir(root, { withFileTypes: true })) {
    if (!e.isDirectory() || e.name.startsWith('.')) continue;
    const p = await readProject(e.name);
    if (p) out.push(p);
  }
  return out.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function listProjectFiles(id: string): Promise<ProjectFile[]> {
  const dir = projectDir(id);
  if (!existsSync(dir)) return [];
  const out: ProjectFile[] = [];
  for (const stage of await readdir(dir, { withFileTypes: true })) {
    if (!stage.isDirectory() || stage.name.startsWith('.')) continue;
    for (const f of await readdir(join(dir, stage.name), { withFileTypes: true })) {
      if (!f.isFile() || f.name.startsWith('.')) continue;
      const st = await stat(join(dir, stage.name, f.name));
      out.push({ rel: `${stage.name}/${f.name}`, name: f.name, stage: stage.name, size: st.size, mtime: st.mtime.toISOString(), kind: classifyKind(f.name) });
    }
  }
  return out.sort((a, b) => b.mtime.localeCompare(a.mtime));
}

export async function storeProjectUpload(id: string, stage: string, tmpPath: string, originalName: string): Promise<string> {
  const dir = join(projectDir(id), stage);
  await mkdir(dir, { recursive: true });
  const dest = await uniquePath(dir, safeName(originalName));
  try {
    await rename(tmpPath, dest);
  } catch {
    await copyFile(tmpPath, dest);
    await unlink(tmpPath);
  }
  journalArrival(dest);
  return relative(projectDir(id), dest).split(sep).join('/');
}

export async function trashProjectFile(id: string, rel: string): Promise<void> {
  const from = inside(projectDir(id), rel);
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const dest = join(TRASH, `${stamp}__project-${id}__${rel.split('/').join('__')}`);
  await mkdir(TRASH, { recursive: true });
  await rename(from, dest);
  journaledRename(from, dest);
}

// ── global files ────────────────────────────────────────────

export const readPatchNotes = () => readJsonFile(join(LIB_ROOT, 'logic-notes.json'), PatchNotesSchema, {});
export const writePatchNotes = (n: z.infer<typeof PatchNotesSchema>) => writeJsonFile(join(LIB_ROOT, 'logic-notes.json'), n);

export const readVideos = () => readJsonFile(join(LIB_ROOT, 'videos.json'), VideoMapSchema, {});
export const writeVideos = (v: z.infer<typeof VideoMapSchema>) => writeJsonFile(join(LIB_ROOT, 'videos.json'), v);

export const readQuizLog = () => readJsonFile(join(LIB_ROOT, 'quiz-log.json'), QuizLogSchema, []);
export async function appendQuiz(r: QuizResult): Promise<void> {
  const log = await readQuizLog();
  log.push(r);
  await writeJsonFile(join(LIB_ROOT, 'quiz-log.json'), log);
}

export const readSettings = (): Promise<Settings> =>
  readJsonFile(join(LIB_ROOT, 'settings.json'), SettingsSchema, SettingsSchema.parse({}));
export const writeSettings = (s: Settings) => writeJsonFile(join(LIB_ROOT, 'settings.json'), s);

const JOURNEY_HISTORY_LIMIT = 5000;
export const readJourney = (): Promise<Journey> => readJsonFile(join(LIB_ROOT, 'journey.json'), JourneySchema, JourneySchema.parse({}));
export const writeJourney = (j: Journey) =>
  writeJsonFile(join(LIB_ROOT, 'journey.json'), { ...j, history: j.history.slice(-JOURNEY_HISTORY_LIMIT) });

// ── evaluations.csv (설계안의 평가 데이터베이스) ─────────────

function csvCell(v: string | number | boolean): string {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function totalScore(g: Generation): number {
  const s = g.scores;
  return s.purity + s.timbre + s.technique + s.natural + s.learning;
}

export function isPass(g: Generation): boolean {
  return totalScore(g) >= 20 && g.scores.purity >= 4;
}

export async function exportEvaluations(instruments: Instrument[]): Promise<string> {
  const header = [
    'date', 'family', 'instrument', 'test', 'total', 'pass', 'purity', 'timbre', 'technique', 'natural', 'learning',
    'suno_url', 'model', 'midi', 'file', 'note', 'style', 'exclude', 'route', 'chord_hold', 'chart', 'lyrics', 'lesson',
  ];
  const rows: string[] = [header.join(',')];
  for (const ins of instruments) {
    if (!existsSync(join(instrumentDir(ins), 'lab.json'))) continue;
    const lab = await readLab(ins);
    for (const g of lab.generations) {
      rows.push(
        [
          g.createdAt, ins.family, ins.id, g.test, totalScore(g), isPass(g), g.scores.purity, g.scores.timbre,
          g.scores.technique, g.scores.natural, g.scores.learning, g.sunoUrl, g.model, g.midi, g.file, g.note, g.style, g.exclude,
          g.route, g.chordHold, g.chart, g.lyrics, g.lesson,
        ]
          .map(csvCell)
          .join(','),
      );
    }
  }
  const csv = rows.join('\n') + '\n';
  await mkdir(LIB_ROOT, { recursive: true });
  await writeFile(join(LIB_ROOT, 'evaluations.csv'), csv, 'utf8');
  return csv;
}

export async function ensureLibraryRoot(): Promise<void> {
  await mkdir(LIB_ROOT, { recursive: true });
  const readme = join(LIB_ROOT, 'README.txt');
  if (!existsSync(readme)) {
    await writeFile(
      readme,
      [
        'Instrument Lab — 개인 학습 라이브러리',
        '',
        '<군>/<악기>/ 폴더 구조',
        '  00-sounds/            이전 구성의 Suno Sounds 결과 (새 결과는 단계 폴더로 간다)',
        '  01-timbre/ … 05-musical-role/   음색 · 음역 · 주법 · 강약 · 역할 단계별 폴더',
        '      suno/             Suno에서 받은 결과물',
        '      mine/             MIDI controller 등으로 직접 녹음한 것',
        '  06-explore/           이전 구성의 심화 탐구 · 양식 레슨 결과',
        '  07-logic-bounces/     Logic 패치별 bounce (파일명에 패치 이름을 넣으면 패치와 자동 연결)',
        '  08-my-recordings/     자유 녹음',
        '  09-study/             PDF·이미지·악보 등 스터디 자료',
        '  10-chord-lab/         코드 랩 결과 (suno/ = Suno Cover·MIDI 결과, mine/ = 직접 연주)',
        '  notes.md              스터디 노트',
        '  lab.json              진행 체크리스트·생성 기록·평가 점수',
        '',
        'evaluations.csv   전체 평가 기록 (대시보드가 자동 갱신)',
        'logic-notes.json  Logic 패치별 느낌 메모',
        'journey.json      학습 플레이어(▶)의 경로별 위치와 지난 기록',
        '.trash/           대시보드에서 삭제한 파일 (직접 비우세요)',
        '.history/         변경 기록 · 복원 지점 (대시보드의 기록·복원 화면이 다룹니다. 직접 고치지 마세요)',
        '',
      ].join('\n'),
      'utf8',
    );
  }
}
