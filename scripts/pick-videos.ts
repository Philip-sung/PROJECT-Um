/**
 * 단계 예시의 레퍼런스 연주마다 앱 안에서 재생할 YouTube 영상을 골라 catalog/videos.json 에 남긴다.
 *
 * API 키 없이 YouTube 검색 결과 페이지를 읽어 후보를 모은다. 작품 제목의 낱말과 작곡가·연주자 이름이 가장 많이
 * 겹치는 후보부터, 다른 사이트 재생을 허용한(playableInEmbed) 첫 영상을 고른다. 강좌·커버·몇 시간짜리 반복 같은
 * 영상은 깎고, 음반사가 올린 공식 음원("- Topic" 채널)은 더한다. 이미 고른 연주는 건너뛴다.
 *
 * 사용: npm run videos:pick                  아직 영상이 없는 연주만
 *       npm run videos:pick -- --limit 150   이번에 150개까지만 (도중에 끊어도 고른 것은 남는다)
 *       npm run videos:pick -- --redo "제목 — 연주자"   한 연주를 다시 고른다
 *       npm run videos:pick -- --hinted           PINNED_IDS 와 QUERY_HINTS 에 적어 둔 연주를 모두 다시 고른다
 */
import { existsSync } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { loadCatalog } from '../server/catalog';
import { CatalogVideosSchema, TEST_IDS, videoKey, type CatalogVideo } from '../shared/schema';
import { stageExamples } from '../shared/styles';

const root = join(import.meta.dirname, '..', 'catalog');
const out = join(root, 'videos.json');
const args = process.argv.slice(2);
const limit = Number(args[args.indexOf('--limit') + 1] ?? NaN);
const redo = args.includes('--redo') ? (args[args.indexOf('--redo') + 1] ?? '') : '';
const hinted = args.includes('--hinted');

/**
 * 검색 결과를 사람이 보고 고른 영상. 검색어를 바꿔도 맞는 영상이 맨 앞에 오지 않는 연주에만 둔다.
 * 다른 사이트 재생 허용 여부는 고를 때마다 다시 확인한다. 키는 catalog/videos.json 의 키와 같다.
 */
const PINNED_IDS: Record<string, string> = {
  '高山流水 (Gaoshan Liushui) — 쟁 (여러 지역 유파의 판본)': 'WbCjceRPXyw',
  '林冲夜奔 (Lin Chong Ye Ben) — 왕쉰즈(王巽之)·루슈탕(陆修棠) 작곡, 1962': 'IuTQQtq3Xd4',
  'Ochi Chyornye (Dark Eyes) — 러시아 로망스': 'MaWDcaGzECs',
  "Ciocîrlia (종다리) — L'Extraordinaire Flûte de Pan de Gheorghe Zamfir Vol. I — Angheluș Dinicu 작곡(전승), Gheorghe Zamfir 팬파이프": 'd6ajKT9xzvU',
  'Temple of Sound — Frank Perry': 'VBYTyQmxFNU',
  'Strawberry Fields Forever (1967) — The Beatles': 'HtUH9z_Oey8',
  'Goldberg Variations, BWV 988 — J. S. Bach (Glenn Gould, 1955 and 1981)': 'NOS5CJTOOKE',
  'The Chieftains — The Chieftains (1964)': 'h0hoBEp5EME',
};

/**
 * 자동 검색이 다른 곡, 다른 악기의 편곡, 강좌 영상을 고른 연주에 쓸 검색어. 들어 보고 고른 결과가 틀렸을 때 여기 더한다.
 * 키는 catalog/videos.json 의 키와 같다.
 */
const QUERY_HINTS: Record<string, string> = {
  '비단길 (絲綢之路, The Silk Road) — 제4악장과 제1악장 선율의 재현 — 황병기, 1977': '황병기 비단길 가야금',
  '숲 (Sup) — 황병기, 1962': '황병기 숲 가야금',
  '乱 (Midare, 乱輪舌 Midare Rinzetsu) — 八橋検校 (Yatsuhashi Kengyō) 전승': '乱 八橋検校 箏 みだれ',
  'Gu Su Xing (Strolling in Suzhou, 姑苏行) — Jiang Xianwei': '姑苏行 笛子 独奏',
  'Organ Symphony No. 5 in F minor, Op. 42 No. 1 — V. Toccata — Charles-Marie Widor': 'Widor Toccata Symphony No. 5 organ',
  'Passacaglia and Fugue in C minor, BWV 582 — J. S. Bach': 'Bach Passacaglia and Fugue BWV 582 organ',
  'Pièces de clavecin (1747), Suite No. 5 in C minor — Jupiter — Antoine Forqueray, arr. Jean-Baptiste Forqueray': 'Forqueray Jupiter harpsichord',
  'Prelude No. 1 in E minor, "Melodia lírica" (Five Preludes, 1940) — Heitor Villa-Lobos': 'Villa-Lobos Prelude No. 1 guitar',
  'Toccata, Adagio and Fugue in C major, BWV 564 — Toccata — J. S. Bach': 'Bach Toccata Adagio Fugue BWV 564 organ',
  'Blade Runner (film score, 1982) — Vangelis': 'Vangelis Blade Runner Blues soundtrack',
  'Le Sacre du printemps — Les Augures printaniers (Augurs of Spring) — I. Stravinsky': 'Stravinsky Rite of Spring Augurs of Spring orchestra',
  'Kalinka — Ivan Larionov': 'Kalinka balalaika',
  'Carmen: Chanson bohème (1875) — Georges Bizet': 'Carmen Les tringles des sistres tintaient Chanson bohème opera',
  'Die Zauberflöte, K. 620 — W. A. Mozart': 'Zauberflöte Das klinget so herrlich Papageno glockenspiel',
  'Come Sunday (from Black, Brown and Beige, 1943) — Duke Ellington and His Orchestra (Johnny Hodges, alto sax)': 'Duke Ellington Come Sunday Johnny Hodges alto',
};
const HEADERS = { 'Accept-Language': 'en-US,en;q=0.9', 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)' };

interface Candidate {
  id: string;
  title: string;
  channel: string;
  seconds: number;
  score: number;
}

/** 편곡판을 걸러 내는 데 쓰는 악기 낱말. 예시의 악기가 아닌 악기 이름이 영상 제목에 있으면 다른 악기로 옮긴 연주로 본다 */
const INSTRUMENT_WORDS = ['violin', 'viola', 'cello', 'flute', 'oboe', 'clarinet', 'bassoon', 'horn', 'trumpet', 'trombone', 'tuba', 'saxophone', 'sax', 'piano', 'guitar', 'harp', 'organ', 'harpsichord', 'accordion', 'marimba', 'vibraphone', 'xylophone', 'recorder', 'ukulele', 'mandolin', 'banjo', 'kalimba', 'erhu', 'koto', 'sitar'];

const STOP = new Set(['the', 'a', 'an', 'of', 'in', 'and', 'for', 'from', 'no', 'op', 'on', 'to', 'with', 'by', 'de', 'la', 'le', 'des', 'du', 'et', 'in', 'major', 'minor', 'live', 'album', 'version']);
const BAD = /\b(528 ?hz|432 ?hz|tutorial|lesson|how to play|synthesia|karaoke|reaction|slowed|reverb|8d|nightcore|remix|1 hour|10 hours|loop|ringtone|easy piano|piano cover|guitar cover|cover by|backing track|play along|sheet music only)\b/i;

function fold(s: string): string {
  return s.normalize('NFD').replace(/\p{M}+/gu, '').toLowerCase();
}

function tokens(s: string): string[] {
  return fold(s)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0 && !STOP.has(t) && (t.length >= 2 || /\d/.test(t)));
}

/** 제목에 라틴 문자가 있으면 한국어 설명 낱말(모음곡 등)은 검색어에서 뺀다. 한국 작품처럼 제목이 한글뿐이면 그대로 둔다 */
function queryOf(title: string, by: string): string {
  const latin = /[A-Za-z]/.test(title);
  const clean = (s: string) => (latin ? s.replace(/[\p{Script=Hangul}]+/gu, ' ') : s).replace(/[()（）]/g, ' ');
  const who = by.replace(/\([^)]*\)/g, ' ');
  return `${clean(title)} ${latin ? clean(who) : who}`.replace(/\s+/g, ' ').trim();
}

function seconds(text: string | undefined): number {
  if (!text) return 0;
  return text.split(':').reduce((acc, p) => acc * 60 + Number(p), 0);
}

const RendererSchema = z.object({
  videoId: z.string(),
  title: z.object({ runs: z.array(z.object({ text: z.string() })) }).optional(),
  ownerText: z.object({ runs: z.array(z.object({ text: z.string() })) }).optional(),
  lengthText: z.object({ simpleText: z.string() }).optional(),
});

async function search(query: string): Promise<Omit<Candidate, 'score'>[]> {
  const res = await fetch(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, { headers: HEADERS, signal: AbortSignal.timeout(15000) });
  const html = await res.text();
  const m = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  if (!m?.[1]) return [];
  const found: Omit<Candidate, 'score'>[] = [];
  const walk = (o: unknown): void => {
    if (!o || typeof o !== 'object') return;
    if ('videoRenderer' in o) {
      const v = RendererSchema.safeParse(o.videoRenderer);
      if (v.success) {
        found.push({
          id: v.data.videoId,
          title: v.data.title?.runs.map((r) => r.text).join('') ?? '',
          channel: v.data.ownerText?.runs.map((r) => r.text).join('') ?? '',
          seconds: seconds(v.data.lengthText?.simpleText),
        });
      }
      return;
    }
    for (const v of Object.values(o)) walk(v);
  };
  const parsed: unknown = JSON.parse(m[1]);
  walk(parsed);
  return found.slice(0, 12);
}

function score(c: Omit<Candidate, 'score'>, title: string, by: string, own: ReadonlySet<string>): number {
  const want = new Set(tokens(title));
  const names = tokens(by.replace(/\([^)]*\)/g, ' ')).filter((t) => t.length >= 3);
  const have = new Set(tokens(`${c.title} ${c.channel}`));
  const hit = [...want].filter((t) => have.has(t)).length;
  let s = want.size > 0 ? (hit / want.size) * 10 : 0;
  if (names.some((n) => have.has(n))) s += 3;
  if (/ - Topic$/.test(c.channel)) s += 1;
  if ([...own].some((w) => have.has(w))) s += 2;
  const titleWords = new Set(tokens(`${title} ${by}`));
  if (INSTRUMENT_WORDS.some((w) => have.has(w) && !own.has(w) && !titleWords.has(w))) s -= 4;
  if (BAD.test(`${c.title} ${c.channel}`)) s -= 8;
  if (c.seconds > 0 && c.seconds < 45) s -= 5;
  if (c.seconds > 4 * 3600) s -= 4;
  return s;
}

/** 시청 페이지를 앞에서부터 읽다가 playableInEmbed 가 나오면 끊는다. 그 값은 페이지의 앞쪽 2/3 쯤에 있다 */
async function embeddable(id: string): Promise<boolean> {
  const res = await fetch(`https://www.youtube.com/watch?v=${id}`, { headers: HEADERS, signal: AbortSignal.timeout(20000) });
  const reader = res.body?.getReader();
  if (!reader) return false;
  const dec = new TextDecoder();
  let text = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    text += dec.decode(value, { stream: true });
    const m = /"playableInEmbed":(true|false)/.exec(text);
    if (m) {
      await reader.cancel();
      return m[1] === 'true' && !/"playabilityStatus":\{"status":"(ERROR|UNPLAYABLE|LOGIN_REQUIRED)"/.test(text);
    }
    if (text.length > 1_800_000) break;
    text = text.slice(-400_000);
  }
  await reader.cancel().catch(() => undefined);
  return false;
}

async function pickFrom(query: string, title: string, by: string, own: ReadonlySet<string>): Promise<(CatalogVideo & { score: number }) | null> {
  const ranked = (await search(query)).map((c) => ({ ...c, score: score(c, title, by, own) })).sort((a, b) => b.score - a.score);
  for (const c of ranked.slice(0, 4)) {
    if (c.score < 3) break;
    if (await embeddable(c.id)) return { id: c.id, title: c.title, channel: c.channel, score: Math.round(c.score * 10) / 10 };
  }
  return null;
}

/** 긴 제목은 악장·작품 번호가 검색을 흐리므로, 못 고르면 작품 이름과 작곡가 성만으로 한 번 더 찾는다 */
async function pinned(id: string): Promise<(CatalogVideo & { score: number }) | null> {
  if (!(await embeddable(id))) return null;
  const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { headers: HEADERS });
  const o = z.object({ title: z.string(), author_name: z.string() }).safeParse(res.ok ? await res.json() : null);
  return { id, title: o.success ? o.data.title : '', channel: o.success ? o.data.author_name : '', score: 10 };
}

async function pick(title: string, by: string, own: ReadonlySet<string>): Promise<(CatalogVideo & { score: number }) | null> {
  const pin = PINNED_IDS[videoKey(title, by)];
  if (pin) return pinned(pin);
  const hint = QUERY_HINTS[videoKey(title, by)];
  if (hint) return pickFrom(hint, hint, '', own);
  const first = await pickFrom(queryOf(title, by), title, by, own);
  if (first) return first;
  const work = (title.split(/\s[—–-]\s|,|\(/)[0] ?? title).trim();
  const surname = (by.replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).pop() ?? '').trim();
  const short = queryOf(work, surname);
  return short === queryOf(title, by) ? null : pickFrom(short, work, surname, own);
}

const cat = await loadCatalog(root);
const recordings = new Map<string, { title: string; by: string; own: Set<string> }>();
for (const ins of cat.instruments) {
  const words = tokens(`${ins.nameEn} ${ins.suno.noun}`).filter((w) => INSTRUMENT_WORDS.includes(w));
  for (const t of TEST_IDS) {
    for (const e of stageExamples(ins, t, cat.lessons)) {
      for (const r of e.listen) {
        const key = videoKey(r.title, r.by);
        const row = recordings.get(key) ?? { title: r.title, by: r.by, own: new Set<string>() };
        for (const w of words) row.own.add(w);
        recordings.set(key, row);
      }
    }
  }
}

const raw: unknown = existsSync(out) ? JSON.parse(await readFile(out, 'utf8')) : {};
const videos: Record<string, CatalogVideo> = CatalogVideosSchema.parse(raw);
const todo = [...recordings].filter(([k]) => (redo ? k === redo : hinted ? k in QUERY_HINTS || k in PINNED_IDS || !videos[k] : !videos[k]));
if (hinted) for (const k of [...Object.keys(QUERY_HINTS), ...Object.keys(PINNED_IDS)]) if (!recordings.has(k)) console.log(`hint for unknown recording: ${k}`);
// 카탈로그에서 빠진 연주의 영상은 남겨 두지 않는다
for (const k of Object.keys(videos)) if (!recordings.has(k)) delete videos[k];
const batch = Number.isFinite(limit) ? todo.slice(0, limit) : todo;
console.log(`recordings ${recordings.size} · already picked ${Object.keys(videos).length} · this run ${batch.length}`);

const save = async () => {
  const sorted = Object.fromEntries(Object.entries(videos).sort(([a], [b]) => a.localeCompare(b)));
  await writeFile(out, `${JSON.stringify(sorted, null, 2)}\n`, 'utf8');
};

const weak: string[] = [];
const missed: string[] = [];
let next = 0;
let done = 0;
async function worker(): Promise<void> {
  for (;;) {
    const item = batch[next++];
    if (!item) return;
    const [key, r] = item;
    try {
      const got = await pick(r.title, r.by, r.own);
      if (got) {
        videos[key] = { id: got.id, title: got.title, channel: got.channel };
        if (got.score < 7) weak.push(`${got.score}\t${key}\t=> ${got.title} | ${got.channel}`);
      } else missed.push(key);
    } catch (e) {
      missed.push(`${key} (${e instanceof Error ? e.message : String(e)})`);
    }
    done += 1;
    if (done % 20 === 0) {
      await save();
      console.log(`… ${done}/${batch.length}`);
    }
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await save();
console.log(`picked ${batch.length - missed.length}/${batch.length}`);
if (weak.length) console.log(`\nWEAK (score < 7, check by ear)\n${weak.join('\n')}`);
if (missed.length) console.log(`\nMISSED\n${missed.join('\n')}`);
