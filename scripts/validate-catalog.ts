import { join } from 'node:path';
import { checkCatalog, loadCatalog } from '../server/catalog';
import { loadDocIndex } from '../server/docs';
import { readSnapshot } from '../server/logic';

const root = join(import.meta.dirname, '..', 'catalog');
const only = process.argv[2];

try {
  const cat = await loadCatalog(root);
  const logic = await readSnapshot(join(root, 'logic-patches.json'));
  const docs = await loadDocIndex();
  const issues = checkCatalog(cat, logic, docs).filter((i) => !only || i.where.startsWith(only) || i.where.includes(only));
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
