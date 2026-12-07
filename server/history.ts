import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, extname, join, relative, resolve, sep } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { z } from 'zod';
import { LIB_ROOT } from './paths';

/**
 * 변경 기록(journal) — 라이브러리의 모든 기록 쓰기를 "변경" 단위로 묶어 되돌리기·다시하기를 한다.
 *
 * 요청 하나가 inChange() 안에서 돌면, 그 안의 쓰기 도우미(journaledWrite · journaledRename · journalArrival)가
 * 파일마다 바뀌기 전·후 내용을 AsyncLocalStorage 로 현재 변경에 모은다. 그래서 라우트 코드는 쓰기 방식을 바꾸지 않는다.
 * 쓰기는 한 줄로 세워(serial) 되돌리기와 섞이지 않게 한다. 혼자 쓰는 도구라 처리량보다 정합성이 중요하다.
 */

const MAX_ENTRIES = 300;
const MAX_SNAPSHOTS = 30;
/** 같은 묶음(코드 랩 자동 저장·노트 타이핑 등)이 이 시간 안에 이어지면 한 변경으로 합친다. */
const COALESCE_MS = 3 * 60 * 1000;
const PARKED = '.history/parked';

const historyDir = () => join(LIB_ROOT, '.history');
const indexFile = () => join(historyDir(), 'journal.json');
const changeFile = (seq: number) => join(historyDir(), 'changes', `${seq}.json.gz`);
const snapshotDir = () => join(historyDir(), 'snapshots');

const WriteOpSchema = z.object({ kind: z.literal('write'), path: z.string(), before: z.string().nullable(), after: z.string().nullable() });
const RenameOpSchema = z.object({ kind: z.literal('rename'), from: z.string(), to: z.string() });
const OpSchema = z.discriminatedUnion('kind', [WriteOpSchema, RenameOpSchema]);
type WriteOp = z.infer<typeof WriteOpSchema>;
type Op = z.infer<typeof OpSchema>;
const ChangeSchema = z.object({ ops: z.array(OpSchema) });

const EntrySchema = z.object({
  seq: z.number().int(),
  at: z.string(),
  updatedAt: z.string(),
  label: z.string(),
  group: z.string().nullable(),
});
type Entry = z.infer<typeof EntrySchema>;
/** entries 는 오래된 것부터, cursor 는 적용된 변경의 개수다. entries[cursor..] 가 다시하기 대상이다. */
const JournalSchema = z.object({ cursor: z.number().int().min(0), next: z.number().int().min(1), entries: z.array(EntrySchema) });
type Journal = z.infer<typeof JournalSchema>;

export class HistoryConflict extends Error {
  constructor(readonly paths: string[]) {
    super(`라이브러리 밖에서 바뀐 파일이 있어 이 변경을 되돌릴 수 없다: ${paths.join(', ')}`);
  }
}

// ── 파일 도우미 ─────────────────────────────────────────────

function toRel(abs: string): string | null {
  const rel = relative(LIB_ROOT, resolve(abs)).split(sep).join('/');
  if (rel.startsWith('..') || rel.startsWith('.history/') || rel === '') return null;
  return rel;
}

const absOf = (rel: string) => join(LIB_ROOT, ...rel.split('/'));

async function readText(abs: string): Promise<string | null> {
  return existsSync(abs) ? readFile(abs, 'utf8') : null;
}

async function setText(rel: string, text: string | null): Promise<void> {
  const abs = absOf(rel);
  if (text === null) {
    if (existsSync(abs)) await unlink(abs);
    return;
  }
  await mkdir(dirname(abs), { recursive: true });
  const tmp = `${abs}.tmp`;
  await writeFile(tmp, text, 'utf8');
  await rename(tmp, abs);
}

async function move(fromRel: string, toRel: string): Promise<void> {
  const to = absOf(toRel);
  await mkdir(dirname(to), { recursive: true });
  await rename(absOf(fromRel), to);
}

async function readJson<S extends z.ZodType>(file: string, schema: S, gz: boolean): Promise<z.infer<S> | null> {
  if (!existsSync(file)) return null;
  const raw = await readFile(file);
  const parsed = schema.safeParse(JSON.parse((gz ? gunzipSync(raw) : raw).toString('utf8')));
  return parsed.success ? parsed.data : null;
}

async function writeJson(file: string, data: unknown, gz: boolean): Promise<void> {
  await mkdir(dirname(file), { recursive: true });
  const text = JSON.stringify(data);
  const tmp = `${file}.tmp`;
  await writeFile(tmp, gz ? gzipSync(text) : text);
  await rename(tmp, file);
}

const loadJournal = async (): Promise<Journal> => (await readJson(indexFile(), JournalSchema, false)) ?? { cursor: 0, next: 1, entries: [] };
const saveJournal = (j: Journal) => writeJson(indexFile(), j, false);
const loadChange = async (seq: number): Promise<Op[]> => (await readJson(changeFile(seq), ChangeSchema, true))?.ops ?? [];
const saveChange = (seq: number, ops: Op[]) => writeJson(changeFile(seq), { ops }, true);

// ── 변경 묶기 ──────────────────────────────────────────────

interface Tx {
  label: string;
  group: string | null;
  ops: Op[];
  writes: Map<string, WriteOp>;
}

const als = new AsyncLocalStorage<Tx>();
let chain: Promise<unknown> = Promise.resolve();

function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = chain.then(fn, fn);
  chain = run.catch(() => undefined);
  return run;
}

/** fn 안에서 일어난 기록 쓰기를 변경 하나로 남긴다. 중간에 실패해도 이미 쓴 것은 기록해 되돌릴 수 있게 둔다. */
export function inChange<T>(label: string, group: string | null, fn: () => Promise<T>): Promise<T> {
  if (als.getStore()) return fn();
  return serial(async () => {
    const tx: Tx = { label, group, ops: [], writes: new Map() };
    try {
      return await als.run(tx, fn);
    } finally {
      await commit(tx);
    }
  });
}

export async function journaledWrite(abs: string, text: string | null, write: () => Promise<void>): Promise<void> {
  const tx = als.getStore();
  const rel = toRel(abs);
  if (!tx || rel === null) {
    await write();
    return;
  }
  let op = tx.writes.get(rel);
  if (!op) {
    const before = await readText(abs);
    op = { kind: 'write', path: rel, before, after: before };
    tx.writes.set(rel, op);
    tx.ops.push(op);
  }
  await write();
  op.after = text;
}

export function journaledRename(fromAbs: string, toAbs: string): void {
  const tx = als.getStore();
  const from = toRel(fromAbs);
  const to = toRel(toAbs);
  if (tx && from !== null && to !== null) tx.ops.push({ kind: 'rename', from, to });
}

/** 업로드처럼 라이브러리 밖(임시 폴더)에서 들어온 파일. 되돌리면 parked 자리로 비켜 두었다가 다시하기 때 돌려놓는다. */
export function journalArrival(destAbs: string): void {
  const tx = als.getStore();
  const to = toRel(destAbs);
  if (tx && to !== null) tx.ops.push({ kind: 'rename', from: `${PARKED}/${randomUUID()}${extname(destAbs)}`, to });
}

async function commit(tx: Tx): Promise<void> {
  const ops = tx.ops.filter((o) => o.kind !== 'write' || o.before !== o.after);
  if (ops.length === 0) return;
  const j = await loadJournal();
  await dropRedo(j);
  const now = new Date().toISOString();
  const top = j.entries[j.entries.length - 1];
  const mergeable = tx.group !== null && top && top.group === tx.group && Date.now() - Date.parse(top.updatedAt) < COALESCE_MS && ops.every((o) => o.kind === 'write');
  if (mergeable && top) {
    const merged = await loadChange(top.seq);
    for (const op of ops) {
      if (op.kind !== 'write') continue;
      const same = merged.find((m): m is WriteOp => m.kind === 'write' && m.path === op.path);
      if (same) same.after = op.after;
      else merged.push(op);
    }
    const live = merged.filter((o) => o.kind !== 'write' || o.before !== o.after);
    if (live.length === 0) {
      j.entries.pop();
      j.cursor = j.entries.length;
      await unlink(changeFile(top.seq)).catch(() => undefined);
    } else {
      await saveChange(top.seq, live);
      top.updatedAt = now;
      top.label = tx.label;
    }
  } else {
    const seq = j.next;
    await saveChange(seq, ops);
    j.entries.push({ seq, at: now, updatedAt: now, label: tx.label, group: tx.group });
    j.next = seq + 1;
    j.cursor = j.entries.length;
  }
  while (j.entries.length > MAX_ENTRIES) {
    const old = j.entries.shift();
    if (old) await unlink(changeFile(old.seq)).catch(() => undefined);
    j.cursor = Math.max(0, j.cursor - 1);
  }
  await saveJournal(j);
}

/** 되돌린 뒤 새 변경이 생기면 다시하기 갈래는 버린다. 되돌리며 비켜 둔 업로드 파일은 지우지 않고 .trash 로 보낸다. */
async function dropRedo(j: Journal): Promise<void> {
  const dropped = j.entries.splice(j.cursor);
  for (const e of dropped) {
    for (const op of await loadChange(e.seq)) {
      if (op.kind === 'rename' && op.from.startsWith(`${PARKED}/`) && existsSync(absOf(op.from))) {
        await move(op.from, `.trash/${new Date().toISOString().replace(/[:.]/g, '-')}__${op.to.split('/').join('__')}`);
      }
    }
    await unlink(changeFile(e.seq)).catch(() => undefined);
  }
}

// ── 되돌리기 · 다시하기 ─────────────────────────────────────

async function conflicts(ops: Op[], dir: 'undo' | 'redo'): Promise<string[]> {
  const bad: string[] = [];
  for (const op of ops) {
    if (op.kind === 'write') {
      const expect = dir === 'undo' ? op.after : op.before;
      if ((await readText(absOf(op.path))) !== expect) bad.push(op.path);
    } else {
      const [here, there] = dir === 'undo' ? [op.to, op.from] : [op.from, op.to];
      if (!existsSync(absOf(here)) || existsSync(absOf(there))) bad.push(here.startsWith(`${PARKED}/`) ? there : here);
    }
  }
  return bad;
}

async function undoOne(j: Journal): Promise<Entry | null> {
  const entry = j.entries[j.cursor - 1];
  if (!entry) return null;
  const ops = await loadChange(entry.seq);
  const bad = await conflicts(ops, 'undo');
  if (bad.length > 0) throw new HistoryConflict(bad);
  for (const op of [...ops].reverse()) {
    if (op.kind === 'write') await setText(op.path, op.before);
    else await move(op.to, op.from);
  }
  j.cursor -= 1;
  return entry;
}

async function redoOne(j: Journal): Promise<Entry | null> {
  const entry = j.entries[j.cursor];
  if (!entry) return null;
  const ops = await loadChange(entry.seq);
  const bad = await conflicts(ops, 'redo');
  if (bad.length > 0) throw new HistoryConflict(bad);
  for (const op of ops) {
    if (op.kind === 'write') await setText(op.path, op.after);
    else await move(op.from, op.to);
  }
  j.cursor += 1;
  return entry;
}

async function step(fn: (j: Journal) => Promise<Entry | null>): Promise<Entry | null> {
  return serial(async () => {
    const j = await loadJournal();
    try {
      return await fn(j);
    } finally {
      await saveJournal(j);
    }
  });
}

export const undo = () => step(undoOne);
export const redo = () => step(redoOne);

/** 변경 seq 직후의 상태로 간다 (0 이면 기록이 시작되기 전). 여러 칸을 한 번에 오가되, 막히면 거기서 멈춘다. */
export function goTo(seq: number): Promise<Entry | null> {
  return step(async (j) => {
    const target = seq === 0 ? 0 : j.entries.findIndex((e) => e.seq === seq) + 1;
    if (target === 0 && seq !== 0) return null;
    let last: Entry | null = null;
    while (j.cursor > target) last = await undoOne(j);
    while (j.cursor < target) last = await redoOne(j);
    return last;
  });
}

export async function journalView(): Promise<{ cursor: number; entries: (Entry & { undone: boolean })[] }> {
  const j = await loadJournal();
  return { cursor: j.cursor, entries: j.entries.map((e, i) => ({ ...e, undone: i >= j.cursor })) };
}

// ── 복원 지점 ──────────────────────────────────────────────

const SnapshotSchema = z.object({ at: z.string(), label: z.string(), commit: z.string(), files: z.record(z.string(), z.string()) });
export interface SnapshotInfo {
  name: string;
  at: string;
  label: string;
  commit: string;
  files: number;
}

const ROOT_RECORDS = ['journey.json', 'logic-notes.json', 'quiz-log.json', 'settings.json', 'videos.json'];
/** 악기 폴더(<군>/<악기>/)의 기록과 실습 코스 폴더(projects/<id>/)의 기록 */
const INSTRUMENT_RECORDS = ['lab.json', 'notes.md', 'project.json'];

/** 기록 파일(오디오·자료가 아닌 것)의 라이브러리 상대 경로. 복원 지점과 초기화가 다루는 범위다. */
export async function recordFiles(): Promise<string[]> {
  const out = ROOT_RECORDS.filter((f) => existsSync(absOf(f)));
  if (!existsSync(LIB_ROOT)) return out;
  for (const fam of await readdir(LIB_ROOT, { withFileTypes: true })) {
    if (!fam.isDirectory() || fam.name.startsWith('.')) continue;
    for (const ins of await readdir(join(LIB_ROOT, fam.name), { withFileTypes: true })) {
      if (!ins.isDirectory() || ins.name.startsWith('.')) continue;
      for (const f of INSTRUMENT_RECORDS) {
        const rel = `${fam.name}/${ins.name}/${f}`;
        if (existsSync(absOf(rel))) out.push(rel);
      }
    }
  }
  return out;
}

export async function listSnapshots(): Promise<SnapshotInfo[]> {
  if (!existsSync(snapshotDir())) return [];
  const names = (await readdir(snapshotDir())).filter((n) => n.endsWith('.json.gz')).sort().reverse();
  const out: SnapshotInfo[] = [];
  for (const name of names) {
    const s = await readJson(join(snapshotDir(), name), SnapshotSchema, true);
    if (s) out.push({ name, at: s.at, label: s.label, commit: s.commit, files: Object.keys(s.files).length });
  }
  return out;
}

export function createSnapshot(label: string, commit: string): Promise<SnapshotInfo> {
  return serial(async () => {
    const files: Record<string, string> = {};
    for (const rel of await recordFiles()) files[rel] = (await readText(absOf(rel))) ?? '';
    const at = new Date().toISOString();
    const name = `${at.replace(/[:.]/g, '-')}.json.gz`;
    await writeJson(join(snapshotDir(), name), { at, label, commit, files }, true);
    const all = (await readdir(snapshotDir())).filter((n) => n.endsWith('.json.gz')).sort();
    for (const old of all.slice(0, Math.max(0, all.length - MAX_SNAPSHOTS))) await unlink(join(snapshotDir(), old)).catch(() => undefined);
    return { name, at, label, commit, files: Object.keys(files).length };
  });
}

/** 새 버전으로 처음 뜰 때 한 번 복원 지점을 만든다. 새 코드가 기록을 잘못 다뤄도 기동 직전 상태로 돌아갈 수 있다. */
export async function snapshotOnBoot(commit: string): Promise<void> {
  const latest = (await listSnapshots()).find((s) => s.label.startsWith('서버 기동'));
  if (latest?.commit === commit) return;
  await createSnapshot(`서버 기동 · ${commit.slice(0, 7)}`, commit);
}

/** 복원도 변경 하나로 남기므로, 복원한 뒤 마음이 바뀌면 되돌리기로 복원 전 상태로 간다. */
export async function restoreSnapshot(name: string): Promise<SnapshotInfo | null> {
  if (!/^[\w-]+\.json\.gz$/.test(name)) return null;
  const s = await readJson(join(snapshotDir(), name), SnapshotSchema, true);
  if (!s) return null;
  await inChange(`복원 지점으로 돌아감 · ${s.label}`, null, async () => {
    for (const rel of await recordFiles()) {
      if (!(rel in s.files)) await journaledWrite(absOf(rel), null, () => unlink(absOf(rel)));
    }
    for (const [rel, text] of Object.entries(s.files)) {
      await journaledWrite(absOf(rel), text, () => setText(rel, text));
    }
  });
  return { name, at: s.at, label: s.label, commit: s.commit, files: Object.keys(s.files).length };
}

/** 스키마가 맞지 않아 기본값으로 대신 읽은 파일을 덮어쓰기 전에 원본을 따로 떼어 둔다 (시스템 업데이트 대비). */
const quarantined = new Set<string>();
export async function quarantine(abs: string): Promise<void> {
  const rel = toRel(abs);
  if (rel === null || quarantined.has(rel) || !existsSync(abs)) return;
  quarantined.add(rel);
  const dest = join(historyDir(), 'quarantine', `${new Date().toISOString().replace(/[:.]/g, '-')}__${rel.split('/').join('__')}`);
  await mkdir(dirname(dest), { recursive: true });
  await copyFile(abs, dest);
}

export { setText as writeRecordText, absOf as recordPath };
