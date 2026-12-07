import { join } from 'node:path';
import { checkCatalog, loadCatalog } from '../server/catalog';
import { loadDocIndex } from '../server/docs';
import { readSnapshot } from '../server/logic';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import type { Catalog, Issue } from '../server/catalog';
import { CatalogVideosSchema, TEST_IDS, videoKey } from '../shared/schema';
import { stageExamples } from '../shared/styles';

/** 단계 예시의 레퍼런스마다 앱 안에서 재생할 영상이 catalog/videos.json 에 있는가. 없으면 npm run videos:pick 으로 고른다 */
async function checkVideos(cat: Catalog): Promise<Issue[]> {
  const file = join(root, 'videos.json');
  const videos = CatalogVideosSchema.parse(existsSync(file) ? JSON.parse(await readFile(file, 'utf8')) : {});
  const issues: Issue[] = [];
  const seen = new Set<string>();
  for (const ins of cat.instruments) {
    for (const t of TEST_IDS) {
      for (const e of stageExamples(ins, t, cat.lessons)) {
        for (const r of e.listen) {
          const k = videoKey(r.title, r.by);
          if (seen.has(k)) continue;
          seen.add(k);
          if (!videos[k]) issues.push({ level: 'warn', where: `${ins.id} · ${t}`, message: `연주 "${r.title}" 의 영상이 catalog/videos.json 에 없음 (npm run videos:pick)` });
        }
      }
    }
  }
  for (const k of Object.keys(videos)) if (!seen.has(k)) issues.push({ level: 'warn', where: 'videos.json', message: `쓰이지 않는 영상 "${k}" (npm run videos:pick 이 정리한다)` });
  return issues;
}

const root = join(import.meta.dirname, '..', 'catalog');
const only = process.argv[2];

try {
  const cat = await loadCatalog(root);
  const logic = await readSnapshot(join(root, 'logic-patches.json'));
  const docs = await loadDocIndex();
  const issues = [...checkCatalog(cat, logic, docs), ...(await checkVideos(cat))].filter((i) => !only || i.where.startsWith(only) || i.where.includes(only));
  const byFamily = new Map<string, number>();
  for (const ins of cat.instruments) byFamily.set(ins.family, (byFamily.get(ins.family) ?? 0) + 1);
  console.log(`families ${cat.families.length} · instruments ${cat.instruments.length} · stages ${cat.curriculum.length} · units ${cat.units.length} · lessons ${cat.lessons.length} · docs ${docs.size}`);
  console.log([...byFamily].map(([f, n]) => `${f}:${n}`).join('  '));
  for (const i of issues) console.log(`${i.level === 'error' ? '✗' : '⚠'} [${i.where}] ${i.message}`);
  const errors = issues.filter((i) => i.level === 'error').length;
  console.log(errors === 0 ? '✓ no errors' : `✗ ${errors} error(s)`);
  process.exit(errors === 0 ? 0 : 1);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
