/**
 * API 스모크 테스트: 임시 라이브러리 폴더로 서버를 띄워 주요 흐름을 한 번씩 호출하고 종료한다.
 * 사용: npm run smoke  (LIBRARY_DIR를 지정하지 않으면 OS 임시 폴더를 쓴다)
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';

process.env.LIBRARY_DIR ??= mkdtempSync(join(tmpdir(), 'instrument-lab-smoke-'));
const { createApp, prepare } = await import('../server/app');
const { CatalogResponseSchema, InstrumentLabResponseSchema, LogicResponseSchema, OverviewResponseSchema, QuizPoolResponseSchema, UploadResponseSchema } =
  await import('../shared/api');
const { LabStateSchema } = await import('../shared/schema');

await prepare();
const server = createApp().listen(0, '127.0.0.1');
await new Promise<void>((r) => server.once('listening', () => r()));
const addr: AddressInfo | string | null = server.address();
const port = addr && typeof addr === 'object' ? addr.port : 0;
const base = `http://127.0.0.1:${port}`;

let failures = 0;
async function check(name: string, fn: () => Promise<string | void>): Promise<void> {
  try {
    const detail = await fn();
    console.log(`✓ ${name}${detail ? ` — ${detail}` : ''}`);
  } catch (e) {
    failures += 1;
    console.log(`✗ ${name} — ${e instanceof Error ? e.message : String(e)}`);
  }
}
async function get<S extends z.ZodType>(schema: S, path: string, init?: RequestInit): Promise<z.output<S>> {
  const res = await fetch(base + path, init);
  const body: unknown = await res.json();
  if (!res.ok) throw new Error(`${res.status} ${JSON.stringify(body)}`);
  return schema.parse(body);
}
const json = (method: string, body: unknown): RequestInit => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

const catalog = await get(CatalogResponseSchema, '/api/catalog');
const ins = catalog.instruments.find((i) => i.id === 'viola') ?? catalog.instruments[0];
if (!ins) throw new Error('catalog empty');

await check('catalog', async () => `${catalog.families.length} families, ${catalog.instruments.length} instruments`);
await check('instrument (empty)', async () => {
  const r = await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`);
  if (r.exists) throw new Error('should not exist yet');
});
await check('checklist toggle', async () => {
  const lab = await get(LabStateSchema, `/api/instruments/${ins.id}/checklist`, json('PUT', { item: 'sounds', done: true }));
  if (lab.checklist.sounds !== true) throw new Error('not saved');
});
await check('upload (한글 파일명)', async () => {
  const fd = new FormData();
  fd.append('files', new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' }), '비올라 테스트.wav');
  const r = await get(UploadResponseSchema, `/api/instruments/${ins.id}/upload?slot=timbre&source=suno`, { method: 'POST', body: fd });
  if (r.saved[0] !== '01-timbre/suno/비올라 테스트.wav') throw new Error(JSON.stringify(r.saved));
  return r.saved[0];
});
await check('upload with patch prefix', async () => {
  const fd = new FormData();
  fd.append('files', new Blob([new Uint8Array([1])], { type: 'audio/wav' }), 'melody.wav');
  const r = await get(UploadResponseSchema, `/api/instruments/${ins.id}/upload?slot=logic&prefix=${encodeURIComponent('Studio Violas')}`, { method: 'POST', body: fd });
  if (r.saved[0] !== '07-logic-bounces/Studio Violas - melody.wav') throw new Error(JSON.stringify(r.saved));
});
await check('file served', async () => {
  const res = await fetch(`${base}/files/${ins.family}/${ins.id}/01-timbre/suno/${encodeURIComponent('비올라 테스트.wav')}`);
  if (res.status !== 200) throw new Error(String(res.status));
});
await check('path traversal blocked', async () => {
  const res = await fetch(`${base}/api/instruments/${ins.id}/files?rel=${encodeURIComponent('../../../etc/passwd')}`, { method: 'DELETE' });
  if (res.status < 400) throw new Error(`status ${res.status}`);
  return `status ${res.status}`;
});
await check('generation + evaluation', async () => {
  const lab = await get(
    LabStateSchema,
    `/api/instruments/${ins.id}/generations`,
    json('POST', {
      test: 'timbre',
      sunoUrl: 'https://suno.com/song/x',
      model: 'v5',
      style: 'Solo viola…',
      exclude: 'Vocals',
      midi: 'melody',
      file: '01-timbre/suno/비올라 테스트.wav',
      scores: { purity: 5, timbre: 4, technique: 4, natural: 4, learning: 5 },
      note: 'C현 질감이 잘 들림',
    }),
  );
  if (lab.generations.length !== 1) throw new Error('not saved');
  const csv = await (await fetch(`${base}/api/evaluations.csv`)).text();
  if (!csv.includes('C현 질감')) throw new Error('csv missing row');
});
await check('invalid generation rejected', async () => {
  const res = await fetch(`${base}/api/instruments/${ins.id}/generations`, json('POST', { test: 'timbre', scores: { purity: 9 } }));
  if (res.status !== 400) throw new Error(`status ${res.status}`);
});
await check('instrument listing', async () => {
  const r = await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`);
  const slots = r.files.map((f) => `${f.slot}/${f.source}`).join(', ');
  if (r.files.length !== 2) throw new Error(slots);
  return slots;
});
await check('overview', async () => {
  const o = await get(OverviewResponseSchema, '/api/overview');
  const s = o.instruments[ins.id];
  if (!s || s.passes !== 1 || s.done !== 1) throw new Error(JSON.stringify(s));
  return `month ${o.month.label}: ${o.month.generations} gen, ${o.month.downloads} dl`;
});
for (const kind of ['melody', 'register', 'articulation', 'dynamics', 'pattern']) {
  await check(`midi ${kind}`, async () => {
    const res = await fetch(`${base}/api/midi/${ins.id}/${kind}.mid?bpm=90`);
    const buf = new Uint8Array(await res.arrayBuffer());
    const head = String.fromCharCode(...buf.slice(0, 4));
    if (head !== 'MThd') throw new Error(`bad header ${head}`);
    return `${buf.length} bytes`;
  });
}
await check('midi for every instrument', async () => {
  for (const i of catalog.instruments) {
    for (const kind of ['melody', 'register', 'articulation', 'dynamics', 'pattern']) {
      const res = await fetch(`${base}/api/midi/${i.id}/${kind}.mid`);
      if (res.status !== 200) throw new Error(`${i.id}/${kind} ${res.status}`);
    }
  }
  return `${catalog.instruments.length} × 5`;
});
await check('logic', async () => {
  const l = await get(LogicResponseSchema, '/api/logic');
  return `${l.patches.length} patches, ${l.patches.filter((p) => p.installed).length} installed`;
});
await check('patch note', async () => {
  const res = await fetch(`${base}/api/logic/notes`, json('PUT', { path: 'Studio Strings/Studio Violas', note: { feel: '건조하고 가까움', listened: true } }));
  if (!res.ok) throw new Error(String(res.status));
});
await check('quiz pool', async () => {
  const q = await get(QuizPoolResponseSchema, '/api/quiz/pool');
  return `${q.items.length} items`;
});
await check('journey: done with effects', async () => {
  const { JourneySchema } = await import('../shared/schema');
  const before = await get(JourneySchema, '/api/journey');
  if (before.history.length !== 0 || before.active.join() !== 'curriculum,logic') throw new Error(JSON.stringify(before));
  const after = await get(
    JourneySchema,
    '/api/journey',
    json('POST', {
      state: { active: ['curriculum', 'logic'], current: 'curriculum', cursors: { curriculum: `i:${ins.id}:t2` } },
      event: { action: 'done', path: 'curriculum', key: `i:${ins.id}:t1` },
      effects: { checklist: { instrument: ins.id, item: 'timbre' }, patchListened: 'Piano/Steinway Grand Piano' },
    }),
  );
  if (after.history.length !== 1 || after.cursors.curriculum !== `i:${ins.id}:t2`) throw new Error(JSON.stringify(after));
  const lab = await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`);
  if (lab.lab.checklist.timbre !== true) throw new Error('checklist effect not applied');
  const l = await get(LogicResponseSchema, '/api/logic');
  if (l.notes['Piano/Steinway Grand Piano']?.listened !== true) throw new Error('patch effect not applied');
  return `history ${after.history.length}, cursor ${after.cursors.curriculum}`;
});
await check('journey: invalid checklist item rejected', async () => {
  const res = await fetch(`${base}/api/journey`, json('POST', { state: {}, effects: { checklist: { instrument: ins.id, item: 'nope' } } }));
  if (res.status !== 400) throw new Error(String(res.status));
});
await check('unknown instrument 404', async () => {
  const res = await fetch(`${base}/api/instruments/nope`);
  if (res.status !== 404) throw new Error(String(res.status));
});

server.close();
console.log(failures === 0 ? '\nall checks passed' : `\n${failures} check(s) failed`);
console.log(`library used: ${process.env.LIBRARY_DIR}`);
process.exit(failures === 0 ? 0 : 1);
