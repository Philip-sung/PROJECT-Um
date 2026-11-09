import { join } from 'node:path';
import { scanLogic, writeSnapshot, isInstalled } from '../server/logic';

const out = join(import.meta.dirname, '..', 'catalog', 'logic-patches.json');
const started = Date.now();
const snap = await scanLogic((done, total) => {
  if (done % 200 === 0 || done === total) process.stdout.write(`\r  scanned ${done}/${total}`);
});
await writeSnapshot(out, snap);
const installed = snap.patches.filter(isInstalled).length;
const withArtic = snap.patches.filter((p) => p.articulations.length > 0).length;
console.log(
  `\nLogic ${snap.logicVersion} → ${snap.patches.length} patches (${installed} installed, ${withArtic} with articulation sets) in ${((Date.now() - started) / 1000).toFixed(1)}s`,
);
console.log(`written: ${out}`);
