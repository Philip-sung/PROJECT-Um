import { useEffect, useState } from 'react';
import type { VideoLookupResponse } from '../../shared/api';
import { api } from '../lib/api';

/** YouTube 검색 주소. 영상을 아직 정하지 않았거나 다른 연주를 찾을 때 연다 */
export function listenUrl(title: string, by: string): string {
  return `https://www.youtube.com/results?search_query=${encodeURIComponent(`${title} ${by}`)}`;
}

interface Recording {
  title: string;
  by: string;
  why?: string;
}

/** 레퍼런스 연주를 그 자리에서 재생한다. 영상이 정해지지 않은 연주는 YouTube 에서 찾아 주소를 붙여 넣어 정한다 */
export function VideoList({ items }: { items: readonly Recording[] }) {
  return (
    <ul className="refs videos">
      {items.map((r) => (
        <VideoItem key={`${r.title}-${r.by}`} item={r} />
      ))}
    </ul>
  );
}

function VideoItem({ item }: { item: Recording }) {
  const [state, setState] = useState<VideoLookupResponse | null>(null);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(false);
  const [changing, setChanging] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const search = listenUrl(item.title, item.by);

  useEffect(() => {
    let alive = true;
    api
      .video(item.title, item.by, false)
      .then((r) => alive && setState(r))
      .catch((e: unknown) => alive && setError(`앱 안에서 재생할 영상 기록을 서버에서 읽지 못했다 (서버 응답: ${e instanceof Error ? e.message : String(e)}). 아래 링크로 YouTube 에서 바로 들을 수 있다.`));
    return () => {
      alive = false;
    };
  }, [item.title, item.by]);

  const run = async (fn: () => Promise<VideoLookupResponse>, thenPlay: boolean) => {
    setBusy(true);
    setError('');
    try {
      const r = await fn();
      setState(r);
      if (r.error) setError(r.error);
      if (r.video && thenPlay) setPlaying(true);
      if (r.video) setChanging(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const video = state?.video ?? null;
  const pin = (
    <form
      className="row gap video-pin"
      onSubmit={(e) => {
        e.preventDefault();
        if (!url.trim()) return;
        setPlaying(false);
        void run(() => api.pinVideo(item.title, item.by, url.trim()), true).then(() => setUrl(''));
      }}
    >
      <input placeholder="YouTube 영상 주소를 붙여 넣는다 (예: https://youtu.be/...)" value={url} onChange={(e) => setUrl(e.target.value)} />
      <button className="btn small" disabled={busy || !url.trim()}>
        이 영상으로 정하기
      </button>
    </form>
  );

  return (
    <li className="video-item">
      <div className="video-head">
        <strong>{item.title}</strong>, {item.by}
      </div>
      {item.why && <p className="muted small">{item.why}</p>}

      {video ? (
        <>
          {playing ? (
            <div className="video-frame">
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${video.id}?autoplay=1&rel=0&playsinline=1`}
                title={`${item.title}, ${item.by}`}
                allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                allowFullScreen
              />
            </div>
          ) : (
            <button className="video-frame video-thumb" style={{ backgroundImage: `url(https://i.ytimg.com/vi/${video.id}/hqdefault.jpg)` }} onClick={() => setPlaying(true)} aria-label="재생">
              <span className="video-play">▶</span>
            </button>
          )}
          <p className="small muted">
            재생하는 영상: {video.title || video.id}
            {video.channel ? `, ${video.channel}` : ''} ({video.source === 'manual' ? '직접 정한 영상' : video.source === 'catalog' ? '앱이 골라 둔 영상' : '앱이 자동으로 찾은 영상'}).{' '}
            {!changing && (
              <button className="link small" onClick={() => setChanging(true)}>
                다른 연주라면 영상 바꾸기
              </button>
            )}
          </p>
          {changing && (
            <div className="video-missing">
              <p className="small">
                YouTube 에서 이 연주를 찾아, 그 영상의 주소를 붙여 넣는다.{' '}
                <a href={search} target="_blank" rel="noreferrer">
                  YouTube 에서 이 연주 검색 ↗
                </a>
              </p>
              {pin}
              <button className="link small" onClick={() => setChanging(false)}>
                바꾸지 않고 닫기
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="video-missing">
          <p className="small">아직 앱 안에서 재생할 영상이 정해지지 않은 연주다. YouTube 에서 바로 듣거나, 찾은 영상의 주소를 붙여 넣으면 다음부터 이 자리에서 재생된다.</p>
          <div className="row gap">
            <a className="btn small" href={search} target="_blank" rel="noreferrer">
              YouTube 에서 이 연주 검색 ↗
            </a>
            {state?.canSearch && (
              <button className="btn small" onClick={() => void run(() => api.video(item.title, item.by, true), true)} disabled={busy}>
                {busy ? '영상 찾는 중…' : '앱이 영상을 찾아 여기서 재생'}
              </button>
            )}
          </div>
          {pin}
        </div>
      )}
      {error && <p className="callout warn small">{error}</p>}
    </li>
  );
}
