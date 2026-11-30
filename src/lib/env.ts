import { useEffect, useState } from 'react';

/** 이 기기에서 작업하는 환경. Suno 안내(웹/앱 메뉴), PC에서만 되는 단계 표시, 코드 랩 기본 갈래가 여기에 맞춰진다. */
export type WorkEnv = 'pc' | 'mobile';

const KEY = 'um.workEnv';
const LEGACY_KEY = 'um.sunoPlatform';
const listeners = new Set<(e: WorkEnv) => void>();

function initial(): WorkEnv {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === 'pc' || saved === 'mobile') return saved;
    const legacy = window.localStorage.getItem(LEGACY_KEY);
    if (legacy === 'web') return 'pc';
    if (legacy === 'app') return 'mobile';
  } catch {
    // 저장소를 못 쓰는 브라우저 — 화면 폭으로만 고른다
  }
  return window.matchMedia('(max-width: 720px)').matches ? 'mobile' : 'pc';
}

let current: WorkEnv | null = null;

/** 기기마다 따로 기억한다(휴대폰은 모바일, Mac은 PC). 한 곳에서 바꾸면 열려 있는 모든 화면이 따라 바뀐다. */
export function useWorkEnv(): [WorkEnv, (e: WorkEnv) => void] {
  const [env, setEnv] = useState<WorkEnv>(() => (current ??= initial()));
  useEffect(() => {
    listeners.add(setEnv);
    return () => {
      listeners.delete(setEnv);
    };
  }, []);
  const set = (next: WorkEnv) => {
    current = next;
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      // 저장 못 해도 이번 화면에서는 바뀐다
    }
    listeners.forEach((fn) => fn(next));
  };
  return [env, set];
}

export const ENV_LABEL: Record<WorkEnv, string> = { pc: 'PC', mobile: '모바일' };
