/**
 * API 스모크 테스트: 임시 라이브러리 폴더로 서버를 띄워 주요 흐름을 한 번씩 호출하고 종료한다.
 * 사용: npm run smoke  (LIBRARY_DIR를 지정하지 않으면 OS 임시 폴더를 쓴다)
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { z } from 'zod';
import type { Score } from '../shared/score';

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
  const lab = await get(LabStateSchema, `/api/instruments/${ins.id}/checklist`, json('PUT', { item: 'register', done: true }));
  if (lab.checklist.register !== true) throw new Error('not saved');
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

// ── 프롬프트 풀이와 양식 스터디 ─────────────────────────────
const { buildTestPrompt, buildSoundsPrompt } = await import('../shared/prompts');
const { TEST_IDS } = await import('../shared/schema');
const { stageExamples } = await import('../shared/styles');
await check('prompts: every stage prompt has a Korean gloss and fits the 1,000-char Styles limit, with and without each style frame', async () => {
  let n = 0;
  for (const i of catalog.instruments) {
    for (const t of TEST_IDS) {
      const examples = stageExamples(i, t, catalog.lessons);
      for (const e of examples) {
        if (e.listen.length === 0 && e.kind !== 'prompt') throw new Error(`${i.id}/${t}: "${e.title}" has nothing to hear`);
        if (e.prompt && (e.prompt.style.length > 1000 || !e.prompt.ko)) throw new Error(`${i.id}/${t}: "${e.title}" prompt too long or without gloss`);
      }
      const frames = [null, ...examples.flatMap((e) => (e.frame ? [e.frame] : []))];
      // 거장 양식 틀은 항목 없이(''), 기준선은 항목마다 하나씩 프롬프트를 만든다
      const items = ['', ...(t === 'articulation' ? i.articulations.map((a) => a.id) : t === 'dynamics' ? i.dynamics.techniques.map((d) => d.id) : t === 'role' ? i.roles.map((r) => r.id) : [])];
      for (const frame of frames) {
        for (const itemId of items) {
          const p = buildTestPrompt(i, catalog.instruments, t, { bpm: 80, dry: true, excludeConfusable: true, register: 'full', itemId, frame });
          if (p.style.length > 1000) throw new Error(`${i.id}/${t}/${itemId}${frame ? ' (framed)' : ''}: ${p.style.length} chars`);
          if (!p.styleKo || !p.excludeKo) throw new Error(`${i.id}/${t}: missing gloss`);
          n++;
        }
      }
    }
    for (const kind of ['oneShot', 'loop'] as const) {
      for (const register of ['low', 'mid', 'high'] as const) {
        const s = buildSoundsPrompt(i, kind, { bpm: 90, register, key: 'C major' });
        if (!s.ko || s.text.length > 1000) throw new Error(`${i.id} sounds ${kind} ${register}`);
      }
    }
  }
  return `${n} test prompts`;
});
await check('styles: every lesson prompt fits Suno limits and every citation opens', async () => {
  for (const l of catalog.lessons) {
    for (const p of l.prompts) if (p.style.length > 1000 || p.exclude.length > 1000) throw new Error(`${l.id}/${p.id} too long`);
    for (const d of l.docs) {
      const res = await fetch(`${base}/api/study-doc?file=${encodeURIComponent(d.file)}&section=${encodeURIComponent(d.section)}`);
      if (res.status !== 200) throw new Error(`${l.id}: ${d.file} › ${d.section} ${res.status}`);
    }
  }
  return `${catalog.units.length} units, ${catalog.lessons.length} lessons`;
});
await check('videos: address parsing, lookup without a key, bad address refused', async () => {
  const { parseYouTubeId } = await import('../server/videos');
  const id = 'dQw4w9WgXcQ';
  for (const u of [id, `https://www.youtube.com/watch?v=${id}&t=30`, `https://youtu.be/${id}?si=x`, `https://m.youtube.com/watch?v=${id}`, `https://www.youtube.com/embed/${id}`, `https://youtube.com/shorts/${id}`]) {
    if (parseYouTubeId(u) !== id) throw new Error(`parse ${u}`);
  }
  if (parseYouTubeId('https://vimeo.com/123') !== null) throw new Error('vimeo accepted');
  const { VideoLookupResponseSchema } = await import('../shared/api');
  const prevKey = process.env.YOUTUBE_API_KEY;
  delete process.env.YOUTUBE_API_KEY;
  try {
    const r = await get(VideoLookupResponseSchema, `/api/videos?title=${encodeURIComponent('Cello Suite No. 1')}&by=Bach&search=1`);
    if (r.video !== null || r.canSearch) throw new Error(JSON.stringify(r));
    const bad = await fetch(`${base}/api/videos`, json('PUT', { title: 'Cello Suite No. 1', by: 'Bach', url: 'https://vimeo.com/123' }));
    if (bad.status !== 400) throw new Error(`bad url status ${bad.status}`);
    const { readFile } = await import('node:fs/promises');
    const picked: Record<string, unknown> = JSON.parse(await readFile(join(import.meta.dirname, '..', 'catalog', 'videos.json'), 'utf8'));
    const key = Object.keys(picked)[0] ?? '';
    const [title = '', by = ''] = key.split(' — ').length > 1 ? [key.slice(0, key.lastIndexOf(' — ')), key.slice(key.lastIndexOf(' — ') + 3)] : [key, ''];
    const c = await get(VideoLookupResponseSchema, `/api/videos?title=${encodeURIComponent(title)}&by=${encodeURIComponent(by)}`);
    if (c.video?.source !== 'catalog') throw new Error(`catalog video not served for "${key}": ${JSON.stringify(c)}`);
    return `${Object.keys(picked).length} catalog videos`;
  } finally {
    if (prevKey !== undefined) process.env.YOUTUBE_API_KEY = prevKey;
  }
});
await check('stage pages: every stage starts with 알기 · 준비 and ends with MIDI · 결과', async () => {
  const { stagePages } = await import('../src/lib/stages');
  let n = 0;
  for (const i of catalog.instruments) {
    for (const t of TEST_IDS) {
      const pages = stagePages(i, t, catalog.lessons);
      const kinds = pages.map((p) => p.kind);
      if (kinds[0] !== 'know' || kinds[1] !== 'setup' || kinds.at(-2) !== 'midi' || kinds.at(-1) !== 'results' || !kinds.includes('baseline')) throw new Error(`${i.id}/${t}: ${kinds.join(',')}`);
      n += pages.length;
    }
  }
  return `${n} pages`;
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
  const { JourneySchema, DEFAULT_ACTIVE_PATHS } = await import('../shared/schema');
  const before = await get(JourneySchema, '/api/journey');
  if (before.history.length !== 0 || before.active.join() !== DEFAULT_ACTIVE_PATHS.join()) throw new Error(JSON.stringify(before));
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

// ── 코드 랩 ────────────────────────────────────────────────
const { compile, defaultScore, isPitched, patternsFor, parseChord, scoreMidi, MeterSchema } = await import('../shared/score');
const { buildScorePrompt } = await import('../shared/prompts');
const lookup = (id: string) => catalog.instruments.find((i) => i.id === id);

await check('generation partial update keeps other fields', async () => {
  const lab = await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`);
  const g = lab.lab.generations[0];
  if (!g) throw new Error('no generation');
  const after = await get(LabStateSchema, `/api/instruments/${ins.id}/generations/${g.id}`, json('PUT', { scores: { ...g.scores, natural: 2 } }));
  const u = after.generations[0];
  if (!u || u.scores.natural !== 2 || u.sunoUrl !== g.sunoUrl || u.style !== g.style || u.file !== g.file || u.note !== g.note) throw new Error(JSON.stringify(u));
});
await check('score save + load', async () => {
  const score = { ...defaultScore(ins, 84), genre: 'ambient' };
  await get(LabStateSchema, `/api/instruments/${ins.id}/score`, json('PUT', score));
  const lab = await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`);
  if (lab.lab.score?.bpm !== 84 || lab.lab.score.genre !== 'ambient' || lab.lab.generations.length !== 1) throw new Error(JSON.stringify(lab.lab.score));
});
await check('score rejected for unpitched instrument', async () => {
  const drum = catalog.instruments.find((i) => !isPitched(i));
  if (!drum) return 'no unpitched instrument';
  const res = await fetch(`${base}/api/instruments/${drum.id}/score`, json('PUT', defaultScore(ins, 90)));
  if (res.status !== 400) throw new Error(String(res.status));
});
await check('chord lab upload stays out of blind quiz', async () => {
  const fd = new FormData();
  fd.append('files', new Blob([new Uint8Array([82, 73, 70, 70])], { type: 'audio/wav' }), 'cover.wav');
  const r = await get(UploadResponseSchema, `/api/instruments/${ins.id}/upload?slot=chords&source=suno`, { method: 'POST', body: fd });
  if (r.saved[0] !== '10-chord-lab/suno/cover.wav') throw new Error(JSON.stringify(r.saved));
  const q = await get(QuizPoolResponseSchema, '/api/quiz/pool');
  if (q.items.some((i) => i.slot === 'chords')) throw new Error('chord lab file in quiz pool');
});
await check('score engine: every pitched instrument × pattern × meter', async () => {
  const chart = 'Cmaj7 | Am7 . Dm7 G7 | Em/B | F#m7b5 B7 | C/E Fdim7 | Gsus4 G9 | Abaug % | NC | Bbadd9 | C5';
  let notes = 0;
  for (const i of catalog.instruments.filter(isPitched)) {
    for (const p of patternsFor(i)) {
      for (const meter of MeterSchema.options) {
        for (const octave of [-2, 0, 2]) {
          const score: Score = { ...defaultScore(i, 90), meter, sections: [{ id: 's', tag: 'Verse', chart, repeat: 1 }], parts: [{ id: 'p', instrument: i.id, pattern: p.id, octave, velocity: 92, muted: false }] };
          const c = compile(score, lookup);
          for (const n of c.notes) {
            notes += 1;
            if (n.midi < i.range.lowMidi || n.midi > i.range.highMidi) throw new Error(`${i.id}/${p.id} ${n.midi} out of range`);
            const slot = c.slots.find((s) => n.tick >= s.start && n.tick < s.start + s.dur);
            const ch = slot?.chord;
            if (!ch) throw new Error(`${i.id}/${p.id} note outside a chord`);
            const pcs = new Set([...ch.iv.map((x) => (ch.root + x) % 12), ch.bass]);
            if (p.id !== 'bass' && !pcs.has(n.midi % 12)) throw new Error(`${i.id}/${p.id} non-chord tone ${n.midi} on ${ch.symbol}`);
          }
        }
      }
    }
  }
  return `${notes} notes in range and on chord tones`;
});
await check('score MIDI · prompt agree on chords and tempo', async () => {
  const score: Score = {
    ...defaultScore(ins, 72),
    key: { tonic: 'F', mode: 'minor' },
    genre: 'cinematic orchestral',
    sections: [{ id: 'a', tag: 'Intro', chart: 'Fm | Db | Ab | Eb', repeat: 1 }],
    parts: [
      { id: 'p1', instrument: 'violin', pattern: 'melody', octave: 0, velocity: 92, muted: false },
      { id: 'p2', instrument: 'string-ensemble', pattern: 'block', octave: 0, velocity: 92, muted: false },
    ],
  };
  const c = compile(score, lookup);
  const midi = scoreMidi(score, c, lookup);
  if (String.fromCharCode(...midi.slice(0, 4)) !== 'MThd' || midi[9] !== 1 || midi[11] !== 3) throw new Error('expected format 1 with 3 tracks');
  const p = buildScorePrompt(score, catalog.instruments, true);
  if (!p.lyrics.includes('[Intro] [Fm - Db - Ab - Eb]') || !p.style.includes('72 BPM') || !p.style.includes('F minor')) throw new Error(`${p.style} | ${p.lyrics}`);
  if (/string section|orchestra\b/i.test(p.exclude)) throw new Error(`exclude clashes with ensemble/genre: ${p.exclude}`);
  if (parseChord('Fm7b5/Cb') === null || parseChord('Fxyz') !== null) throw new Error('chord parser');
  return `dropped: ${p.dropped.join(', ')}`;
});

// ── 변경 기록 · 되돌리기 · 복원 지점 · 초기화 ───────────────
const { HistoryResponseSchema, HistoryMoveResponseSchema } = await import('../shared/api');
const labOf = async () => (await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`)).lab;
const post = (path: string, body?: unknown) => get(HistoryMoveResponseSchema, path, body === undefined ? { method: 'POST' } : json('POST', body));

await check('history: checklist change can be undone and redone', async () => {
  await get(LabStateSchema, `/api/instruments/${ins.id}/checklist`, json('PUT', { item: 'study', done: true }));
  if ((await labOf()).checklist.study !== true) throw new Error('not set');
  const u = await post('/api/history/undo');
  if (!u.moved?.includes('노트') || (await labOf()).checklist.study === true) throw new Error(`undo: ${u.moved}`);
  const r = await post('/api/history/redo');
  if ((await labOf()).checklist.study !== true) throw new Error(`redo: ${r.moved}`);
  return u.moved;
});
await check('history: upload and trash are reversible', async () => {
  const fd = new FormData();
  fd.append('files', new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/wav' }), 'undo-me.wav');
  await get(UploadResponseSchema, `/api/instruments/${ins.id}/upload?slot=mine&source=mine`, { method: 'POST', body: fd });
  const has = async () => (await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`)).files.some((f) => f.name === 'undo-me.wav');
  if (!(await has())) throw new Error('upload missing');
  await post('/api/history/undo');
  if (await has()) throw new Error('upload not undone');
  await post('/api/history/redo');
  if (!(await has())) throw new Error('upload not redone');
  const rel = (await get(InstrumentLabResponseSchema, `/api/instruments/${ins.id}`)).files.find((f) => f.name === 'undo-me.wav')?.rel ?? '';
  await fetch(`${base}/api/instruments/${ins.id}/files?rel=${encodeURIComponent(rel)}`, { method: 'DELETE' });
  if (await has()) throw new Error('trash failed');
  await post('/api/history/undo');
  if (!(await has())) throw new Error('trash not undone');
});
await check('history: rapid score saves coalesce into one change', async () => {
  const before = await get(HistoryResponseSchema, '/api/history');
  for (const bpm of [91, 92, 93]) await get(LabStateSchema, `/api/instruments/${ins.id}/score`, json('PUT', { ...defaultScore(ins, bpm), genre: 'ambient' }));
  const after = await get(HistoryResponseSchema, '/api/history');
  if (after.cursor !== before.cursor + 1 || after.entries.length !== after.cursor) throw new Error(`applied ${before.cursor} → ${after.cursor}, entries ${after.entries.length}`);
  await post('/api/history/undo');
  const lab = await labOf();
  if (lab.score?.bpm !== 84) throw new Error(`undo should restore bpm 84, got ${lab.score?.bpm}`);
  await post('/api/history/redo');
});
await check('history: reset progress is undoable', async () => {
  await get(HistoryResponseSchema, '/api/history/reset', json('POST', { scope: 'progress' }));
  const cleared = await labOf();
  if (Object.keys(cleared.checklist).length !== 0 || cleared.generations.length === 0) throw new Error('reset should clear checklist only');
  await post('/api/history/undo');
  if ((await labOf()).checklist.study !== true) throw new Error('undo of reset failed');
});
await check('history: restore point round trip', async () => {
  const made = await get(HistoryResponseSchema, '/api/history/snapshots', json('POST', { label: 'smoke point' }));
  const snap = made.snapshots.find((s) => s.label === 'smoke point');
  if (!snap || !made.snapshots.some((s) => s.label.startsWith('서버 기동'))) throw new Error(`snapshots: ${made.snapshots.map((s) => s.label).join(', ')}`);
  await get(LabStateSchema, `/api/instruments/${ins.id}/checklist`, json('PUT', { item: 'study', done: false }));
  await post(`/api/history/snapshots/${encodeURIComponent(snap.name)}/restore`);
  if ((await labOf()).checklist.study !== true) throw new Error('restore did not bring the checklist back');
  await post('/api/history/undo');
  if ((await labOf()).checklist.study !== false) throw new Error('undo of restore failed');
});
await check('history: outside edit blocks undo with 409', async () => {
  await get(LabStateSchema, `/api/instruments/${ins.id}/checklist`, json('PUT', { item: 'mine', done: true }));
  const { writeFile } = await import('node:fs/promises');
  await writeFile(join(process.env.LIBRARY_DIR ?? '', ins.family, ins.id, 'lab.json'), '{"checklist":{}}\n', 'utf8');
  const res = await fetch(`${base}/api/history/undo`, { method: 'POST' });
  if (res.status !== 409) throw new Error(`status ${res.status}`);
});
await check('journey: reopen un-completes a checklist step', async () => {
  await get(LabStateSchema, `/api/instruments/${ins.id}/checklist`, json('PUT', { item: 'register', done: true }));
  const { JourneySchema } = await import('../shared/schema');
  const j = await get(
    JourneySchema,
    '/api/journey',
    json('POST', { state: {}, event: { action: 'reopen', path: 'curriculum', key: `i:${ins.id}:t2` }, effects: { checklist: { instrument: ins.id, item: 'register', done: false } }, label: '완료 취소 · smoke' }),
  );
  if (j.history[j.history.length - 1]?.action !== 'reopen' || (await labOf()).checklist.register !== false) throw new Error('reopen not applied');
});

// ── 실습 코스 ──────────────────────────────────────────────
const { ENSEMBLES, projectFromTemplate, ensembleProjectId, soloProjectId, ProjectSchema } = await import('../shared/course');
const { ProjectResponseSchema } = await import('../shared/api');

await check('course: every ensemble preset is playable', async () => {
  for (const e of ENSEMBLES) {
    for (const p of e.score.parts) {
      const i = lookup(p.instrument);
      if (!i || !isPitched(i)) throw new Error(`${e.id}: unknown instrument ${p.instrument}`);
      if (!patternsFor(i).some((x) => x.id === p.pattern)) throw new Error(`${e.id}: ${i.id} cannot play ${p.pattern}`);
    }
    const c = compile(e.score, lookup);
    if (c.notes.length === 0) throw new Error(`${e.id}: no notes`);
    for (const n of c.notes) {
      const part = e.score.parts[n.part];
      const i = part ? lookup(part.instrument) : undefined;
      if (!i || n.midi < i.range.lowMidi || n.midi > i.range.highMidi) throw new Error(`${e.id}: ${n.midi} out of range`);
    }
  }
  return `${ENSEMBLES.length} presets`;
});
await check('course: project lifecycle (create · stage · upload · overview · undo)', async () => {
  const id = ensembleProjectId('cinematic');
  const fresh = projectFromTemplate(id, lookup, 80);
  if (!fresh) throw new Error('template missing');
  await get(ProjectSchema, `/api/projects/${id}`, json('PUT', fresh));
  const again = await get(ProjectSchema, `/api/projects/${id}`, json('PUT', { ...fresh, title: 'should not overwrite' }));
  if (again.title !== fresh.title) throw new Error('PUT overwrote an existing project');
  await get(ProjectSchema, `/api/projects/${id}/stages/intent`, json('PUT', { done: true, note: '비 오는 밤' }));
  const fd = new FormData();
  fd.append('files', new Blob([new Uint8Array([1, 2])], { type: 'audio/wav' }), '테이크 1.wav');
  const up = await get(UploadResponseSchema, `/api/projects/${id}/upload?stage=generate`, { method: 'POST', body: fd });
  if (up.saved[0] !== 'generate/테이크 1.wav') throw new Error(JSON.stringify(up.saved));
  const r = await get(ProjectResponseSchema, `/api/projects/${id}`);
  if (r.project?.stages.intent?.done !== true || r.files.length !== 1) throw new Error(JSON.stringify(r));
  const served = await fetch(`${base}/files/projects/${id}/generate/${encodeURIComponent('테이크 1.wav')}`);
  if (served.status !== 200) throw new Error(`file not served ${served.status}`);
  const o = await get(OverviewResponseSchema, '/api/overview');
  if (o.projects[id]?.intent !== true) throw new Error('overview missing project stage');
  await post('/api/history/undo');
  if ((await get(ProjectResponseSchema, `/api/projects/${id}`)).files.length !== 0) throw new Error('upload undo failed');
});
await check('course: ▶ complete marks a project stage', async () => {
  const id = ensembleProjectId('cinematic');
  const { JourneySchema } = await import('../shared/schema');
  await get(JourneySchema, '/api/journey', json('POST', { state: {}, event: { action: 'done', path: 'course:ensemble', key: `pr:${id}:generate` }, effects: { projectStage: { id, stage: 'generate', done: true } }, label: 'smoke' }));
  const r = await get(ProjectResponseSchema, `/api/projects/${id}`);
  if (r.project?.stages.generate?.done !== true) throw new Error('stage not marked');
  if (!projectFromTemplate(soloProjectId('viola'), lookup, 80)) throw new Error('solo template missing');
  if (projectFromTemplate(soloProjectId('drum-kit'), lookup, 80)) throw new Error('unpitched solo should not exist');
});

// ── 비밀번호 게이트 (클러스터 배포) ─────────────────────────
const gated = createApp({ password: 'smoke-pw' }).listen(0, '127.0.0.1');
await new Promise<void>((r) => gated.once('listening', () => r()));
const gAddr: AddressInfo | string | null = gated.address();
const gBase = `http://127.0.0.1:${gAddr && typeof gAddr === 'object' ? gAddr.port : 0}`;
await check('auth: health is open, API and files are closed', async () => {
  if ((await fetch(`${gBase}/api/health`)).status !== 200) throw new Error('health');
  if ((await fetch(`${gBase}/api/catalog`)).status !== 401) throw new Error('catalog not gated');
  if ((await fetch(`${gBase}/files/x.wav`)).status !== 401) throw new Error('files not gated');
  for (const open of ['/manifest.webmanifest', '/sw.js', '/icons/icon-192.png']) {
    const r = await fetch(`${gBase}${open}`, { redirect: 'manual' });
    if (r.status === 401 || r.status === 302) throw new Error(`${open} blocked before login (${r.status})`);
  }
  const page = await fetch(`${gBase}/`, { redirect: 'manual' });
  if (page.status !== 302 || page.headers.get('location') !== '/login') throw new Error(`page ${page.status}`);
});
await check('auth: wrong password rejected, right one opens a session', async () => {
  const bad = await fetch(`${gBase}/api/login`, json('POST', { password: 'nope' }));
  if (bad.status !== 401) throw new Error(`bad ${bad.status}`);
  const ok = await fetch(`${gBase}/api/login`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'X-Forwarded-Proto': 'https' }, body: 'password=smoke-pw', redirect: 'manual' });
  const cookie = ok.headers.get('set-cookie') ?? '';
  if (ok.status !== 303 || !/um_session=/.test(cookie) || !/HttpOnly/i.test(cookie) || !/Secure/i.test(cookie)) throw new Error(`${ok.status} ${cookie}`);
  const session = cookie.split(';')[0] ?? '';
  const res = await fetch(`${gBase}/api/catalog`, { headers: { cookie: session } });
  if (res.status !== 200) throw new Error(`with session ${res.status}`);
  const forged = await fetch(`${gBase}/api/catalog`, { headers: { cookie: session.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A')) } });
  if (forged.status !== 401) throw new Error(`forged cookie accepted ${forged.status}`);
});
await check('auth: production refuses to start without UM_PASSWORD', async () => {
  const prev = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    createApp({ password: '' });
    throw new Error('started without password');
  } catch (e) {
    if (!(e instanceof Error) || !e.message.includes('UM_PASSWORD')) throw e;
  } finally {
    process.env.NODE_ENV = prev;
  }
});
gated.close();

server.close();
console.log(failures === 0 ? '\nall checks passed' : `\n${failures} check(s) failed`);
console.log(`library used: ${process.env.LIBRARY_DIR}`);
process.exit(failures === 0 ? 0 : 1);
