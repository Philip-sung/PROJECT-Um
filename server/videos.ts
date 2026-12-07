import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { CatalogVideosSchema, videoKey, type CatalogVideo, type VideoRef } from '../shared/schema';
import { readVideos, writeVideos } from './library';

// ─────────────────────────────────────────────────────────────
// 레퍼런스 연주를 앱 안에서 재생할 YouTube 영상.
// 레퍼런스는 제목과 연주자만 가지고 있어서, 영상 id 를 한 번 찾아 library/videos.json 에 남겨 두고 다시 쓴다.
// ─────────────────────────────────────────────────────────────

/** 서버에 YouTube Data API 키가 있으면 영상을 자동으로 찾는다. 검색 한 번이 일일 할당량 10,000 중 100 을 쓴다 */
export function youtubeKey(): string {
  return process.env.YOUTUBE_API_KEY ?? '';
}

const SearchSchema = z.object({
  items: z
    .array(
      z.object({
        id: z.object({ videoId: z.string().optional() }),
        snippet: z.object({ title: z.string(), channelTitle: z.string() }),
      }),
    )
    .default([]),
});

const OEmbedSchema = z.object({ title: z.string().default(''), author_name: z.string().default('') });

function decodeEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');
}

/** watch?v= · youtu.be/ · embed/ · shorts/ · live/ 주소와 맨 id 를 모두 받는다 */
export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s);
    const host = u.hostname.replace(/^www\.|^m\.|^music\./, '');
    if (host === 'youtu.be') return u.pathname.slice(1, 12) || null;
    if (host !== 'youtube.com' && host !== 'youtube-nocookie.com') return null;
    const v = u.searchParams.get('v');
    if (v && /^[A-Za-z0-9_-]{11}$/.test(v)) return v;
    const m = /^\/(?:embed|shorts|live)\/([A-Za-z0-9_-]{11})/.exec(u.pathname);
    return m?.[1] ?? null;
  } catch {
    return null;
  }
}

/** 임베드를 허용한 영상만 찾는다. 음반사가 다른 사이트 재생을 막아 둔 영상은 앱 안에서 재생되지 않기 때문이다 */
async function searchYouTube(query: string, key: string): Promise<Omit<VideoRef, 'source' | 'at'> | null> {
  const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=1&q=${encodeURIComponent(query)}&key=${encodeURIComponent(key)}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`YouTube 검색 실패 (HTTP ${res.status})`);
  const first = SearchSchema.parse(await res.json()).items.find((i) => i.id.videoId);
  if (!first?.id.videoId) return null;
  return { id: first.id.videoId, title: decodeEntities(first.snippet.title), channel: decodeEntities(first.snippet.channelTitle) };
}

/** 붙여 넣은 영상의 제목과 채널. oEmbed 는 키 없이 된다. 실패해도 id 만으로 재생은 된다 */
async function describe(id: string): Promise<{ title: string; channel: string }> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return { title: '', channel: '' };
    const o = OEmbedSchema.parse(await res.json());
    return { title: o.title, channel: o.author_name };
  } catch {
    return { title: '', channel: '' };
  }
}

/** 카탈로그에 골라 둔 영상(catalog/videos.json). 서버가 떠 있는 동안 한 번만 읽는다 */
let catalogVideos: Promise<Record<string, CatalogVideo>> | null = null;
function readCatalogVideos(): Promise<Record<string, CatalogVideo>> {
  catalogVideos ??= (async () => {
    const file = join(import.meta.dirname, '..', 'catalog', 'videos.json');
    if (!existsSync(file)) return {};
    const parsed = CatalogVideosSchema.safeParse(JSON.parse(await readFile(file, 'utf8')));
    if (!parsed.success) console.warn('[videos] catalog/videos.json 형식 오류:', parsed.error.issues[0]?.message);
    return parsed.success ? parsed.data : {};
  })();
  return catalogVideos;
}

// 여러 레퍼런스를 동시에 찾을 때 videos.json 을 읽고 쓰는 사이에 다른 쓰기가 끼어들지 않게 한 줄로 세운다
let queue: Promise<unknown> = Promise.resolve();
function serial<T>(fn: () => Promise<T>): Promise<T> {
  const run = queue.then(fn, fn);
  queue = run.catch(() => undefined);
  return run;
}

export async function findVideo(title: string, by: string, search: boolean): Promise<{ video: VideoRef | null; error: string }> {
  const key = videoKey(title, by);
  const hit = (await readVideos())[key];
  if (hit) return { video: hit, error: '' };
  const picked = (await readCatalogVideos())[key];
  if (picked) return { video: { ...picked, source: 'catalog', at: '' }, error: '' };
  const apiKey = youtubeKey();
  if (!search || apiKey.length === 0) return { video: null, error: '' };
  try {
    const found = await searchYouTube(`${title} ${by}`, apiKey);
    if (!found) return { video: null, error: '임베드할 수 있는 영상을 찾지 못했다. YouTube 에서 찾아 주소를 붙여 넣는다.' };
    const video: VideoRef = { ...found, source: 'auto', at: new Date().toISOString() };
    // 자동으로 찾은 것은 캐시라서 변경 기록에 남기지 않는다
    await serial(async () => writeVideos({ ...(await readVideos()), [key]: video }));
    return { video, error: '' };
  } catch (e) {
    return { video: null, error: e instanceof Error ? e.message : String(e) };
  }
}

export async function pinVideo(title: string, by: string, id: string): Promise<VideoRef> {
  const meta = await describe(id);
  const video: VideoRef = { id, ...meta, source: 'manual', at: new Date().toISOString() };
  await serial(async () => writeVideos({ ...(await readVideos()), [videoKey(title, by)]: video }));
  return video;
}

export async function forgetVideo(title: string, by: string): Promise<void> {
  await serial(async () => {
    const map = await readVideos();
    delete map[videoKey(title, by)];
    await writeVideos(map);
  });
}
