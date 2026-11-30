import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { promisify } from 'node:util';
import { z } from 'zod';
import { LogicSnapshotSchema, type LogicPatch, type LogicSnapshot } from '../shared/schema';

const run = promisify(execFile);

export const LOGIC_APP_CANDIDATES = [
  process.env.LOGIC_APP ?? '',
  '/Applications/Logic Pro.app',
  '/Applications/Logic Pro X.app',
].filter((p) => p.length > 0);

export function findLogicApp(): string | null {
  for (const candidate of LOGIC_APP_CANDIDATES) {
    if (existsSync(join(candidate, 'Contents/Resources/Patches/Instrument'))) return candidate;
  }
  return null;
}

const MetadataPlist = z.object({ FileChecks: z.array(z.string()).optional() }).loose();
const DataPlist = z
  .object({
    channels: z
      .array(
        z
          .object({
            Channel_articulation: z
              .object({ Articulations: z.array(z.object({ Name: z.string() }).loose()).optional() })
              .loose()
              .optional(),
          })
          .loose(),
      )
      .optional(),
  })
  .loose();
const InfoPlist = z.object({ CFBundleShortVersionString: z.string().optional() }).loose();

async function plistJson(file: string): Promise<unknown> {
  if (!existsSync(file)) return {};
  try {
    const { stdout } = await run('plutil', ['-convert', 'json', '-o', '-', file], { maxBuffer: 32 * 1024 * 1024 });
    const parsed: unknown = JSON.parse(stdout);
    return parsed;
  } catch {
    // plutil cannot convert plists containing <data>/<date> to JSON — fall back to empty.
    return {};
  }
}

/** 키트 조각 단위 패치(수천 개)는 음색 탐구 단위로 쓰기에 너무 잘게 쪼개져 있어 제외한다. */
const SKIP_FOLDERS = new Set(['z01 Kit Pieces']);

async function findPatchDirs(root: string): Promise<string[]> {
  const out: string[] = [];
  async function walk(dir: string): Promise<void> {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const e of entries) {
      if (!e.isDirectory()) continue;
      const full = join(dir, e.name);
      if (e.name.endsWith('.patch')) out.push(full);
      else if (!SKIP_FOLDERS.has(e.name)) await walk(full);
    }
  }
  await walk(root);
  return out.sort();
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  async function worker(): Promise<void> {
    while (next < items.length) {
      const i = next++;
      const item = items[i];
      if (item === undefined) continue;
      results[i] = await fn(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

export async function scanLogic(onProgress?: (done: number, total: number) => void): Promise<LogicSnapshot> {
  const app = findLogicApp();
  if (!app) throw new Error('Logic Pro 앱을 찾지 못했습니다. LOGIC_APP 환경변수로 경로를 지정하세요.');
  const root = join(app, 'Contents/Resources/Patches/Instrument');
  const info = InfoPlist.parse(await plistJson(join(app, 'Contents/Info.plist')));
  const dirs = await findPatchDirs(root);
  let done = 0;
  const patches = await mapLimit(dirs, 16, async (dir): Promise<LogicPatch> => {
    const relPath = relative(root, dir).replace(/\.patch$/, '').split(sep).join('/');
    const parts = relPath.split('/');
    const name = parts[parts.length - 1] ?? relPath;
    const meta = MetadataPlist.safeParse(await plistJson(join(dir, 'com.apple.musicapps.metadata.plist')));
    const data = DataPlist.safeParse(await plistJson(join(dir, 'data.plist')));
    const articulations = data.success
      ? (data.data.channels ?? []).flatMap((c) => (c.Channel_articulation?.Articulations ?? []).map((a) => a.Name))
      : [];
    done += 1;
    onProgress?.(done, dirs.length);
    const requires = meta.success ? (meta.data.FileChecks ?? []) : [];
    return {
      path: relPath,
      category: parts[0] ?? '',
      folder: parts.slice(1, -1).join('/'),
      name,
      articulations: [...new Set(articulations)],
      requires,
      installed: requires.every((f) => existsSync(f)),
    };
  });
  return {
    scannedAt: new Date().toISOString(),
    logicApp: app,
    logicVersion: info.CFBundleShortVersionString ?? 'unknown',
    patches,
  };
}

export async function readSnapshot(file: string): Promise<LogicSnapshot | null> {
  if (!existsSync(file)) return null;
  const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
  return LogicSnapshotSchema.parse(raw);
}

export async function writeSnapshot(file: string, snap: LogicSnapshot): Promise<void> {
  // 패치 하나당 한 줄 — git diff로 재스캔 차이를 읽기 쉽게 한다.
  const head = { scannedAt: snap.scannedAt, logicApp: snap.logicApp, logicVersion: snap.logicVersion };
  const body = snap.patches.map((p) => '  ' + JSON.stringify(p)).join(',\n');
  const json = JSON.stringify(head).replace(/}$/, ',"patches":[\n') + body + '\n]}\n';
  await writeFile(file, json, 'utf8');
}

const LOGIC_LIBRARY = '/Library/Application Support/Logic';

/**
 * 패치가 요구하는 샘플 파일이 모두 존재하면 설치된 것으로 본다. 요구 파일이 없는 패치(신스 등)는 앱 내장으로 간주.
 * Logic 라이브러리가 없는 기계(클러스터)에서는 파일을 볼 수 없으므로 스캔한 Mac이 스냅샷에 남긴 기록을 믿는다.
 */
export function isInstalled(p: LogicPatch): boolean {
  if (p.installed !== undefined && !existsSync(LOGIC_LIBRARY)) return p.installed;
  return p.requires.every((f) => existsSync(f));
}
