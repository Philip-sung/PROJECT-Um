import { useEffect, useState } from 'react';
import { z } from 'zod';

/**
 * 해시 라우터. 휴대폰 뒤로가기·브라우저 뒤로가기가 "원래 있던 화면, 원래 보던 위치"로 돌아가게 한다.
 *
 * - 화면 이동(탭 전환 포함)마다 기록 항목을 하나씩 쌓고, 항목마다 스크롤 위치를 기억한다.
 * - 뒤로·앞으로 가면 그 항목의 스크롤 위치로 되돌린다. 데이터가 늦게 그려져 페이지가 짧으면
 *   충분히 길어질 때까지 잠시 기다렸다가 맞춘다.
 * - 새 화면으로 갈 때만 맨 위로 간다. 같은 화면의 탭을 바꿀 때는 탭 줄이 보이는 자리를 유지한다.
 * - 패널(☰ 등)이 열려 있으면 뒤로가기는 화면을 떠나지 않고 패널만 닫는다.
 */

const EntrySchema = z.object({ umKey: z.string() });
const SCROLL_STORE = 'um.scroll';
const RESTORE_LIMIT_MS = 2500;

export type ScrollMode = 'top' | 'keep' | 'tabs';

function parse(hash: string): string[] {
  return hash
    .replace(/^#\/?/, '')
    .split('/')
    .filter((s) => s.length > 0)
    .map((s) => {
      try {
        return decodeURIComponent(s);
      } catch {
        return s;
      }
    });
}

export function href(...parts: string[]): string {
  return `#/${parts.map((p) => encodeURIComponent(p)).join('/')}`;
}

// ── 기록 항목과 스크롤 기억 ─────────────────────────────────

const memory: Record<string, number> = (() => {
  try {
    const raw: unknown = JSON.parse(window.sessionStorage.getItem(SCROLL_STORE) ?? '{}');
    const parsed = z.record(z.string(), z.number()).safeParse(raw);
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
})();

function persist(): void {
  try {
    const keys = Object.keys(memory);
    // 오래 쓴 탭에서 끝없이 늘지 않게 최근 200개만 남긴다
    for (const k of keys.slice(0, Math.max(0, keys.length - 200))) delete memory[k];
    window.sessionStorage.setItem(SCROLL_STORE, JSON.stringify(memory));
  } catch {
    // 저장소를 못 써도 이번 탭 안에서는 기억한다
  }
}

let seq = 0;
const newKey = () => `${Date.now().toString(36)}-${(seq += 1).toString(36)}`;

function currentKey(): string | null {
  const parsed = EntrySchema.safeParse(window.history.state);
  return parsed.success ? parsed.data.umKey : null;
}

function ensureKey(): { key: string; fresh: boolean } {
  const key = currentKey();
  if (key) return { key, fresh: false };
  const made = newKey();
  window.history.replaceState({ umKey: made }, '', window.location.href);
  return { key: made, fresh: true };
}

// ── 경로 구독 ──────────────────────────────────────────────

let parts = parse(window.location.hash);
let lastHash = window.location.hash;
const listeners = new Set<(p: string[]) => void>();
let restoring: { cancel: () => void } | null = null;

function emit(): void {
  parts = parse(window.location.hash);
  lastHash = window.location.hash;
  listeners.forEach((fn) => fn(parts));
}

/** 데이터가 늦게 와서 페이지가 짧으면 그만큼 길어질 때까지 기다렸다가 맞춘다. 사용자가 먼저 스크롤하면 그만둔다. */
function scrollTo(target: number): void {
  restoring?.cancel();
  const started = performance.now();
  let raf = 0;
  const stop = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchstart', stop);
    window.removeEventListener('keydown', stop);
    restoring = null;
  };
  const step = () => {
    const max = document.documentElement.scrollHeight - window.innerHeight;
    window.scrollTo(0, Math.min(target, Math.max(0, max)));
    if (max >= target || performance.now() - started > RESTORE_LIMIT_MS) {
      stop();
      return;
    }
    raf = requestAnimationFrame(step);
  };
  window.addEventListener('wheel', stop, { passive: true });
  window.addEventListener('touchstart', stop, { passive: true });
  window.addEventListener('keydown', stop);
  restoring = { cancel: stop };
  raf = requestAnimationFrame(step);
}

function saveScroll(): void {
  if (restoring) return;
  const key = currentKey();
  if (!key) return;
  memory[key] = window.scrollY;
}

// ── 패널(오버레이) ──────────────────────────────────────────

const overlays: (() => void)[] = [];

/** 열린 패널을 뒤로가기로 닫을 수 있게 등록한다. 돌려받은 함수로 등록을 푼다. */
export function registerOverlay(close: () => void): () => void {
  overlays.push(close);
  return () => {
    const i = overlays.lastIndexOf(close);
    if (i >= 0) overlays.splice(i, 1);
  };
}

// ── 시작 ───────────────────────────────────────────────────

let installed = false;
let here = { state: window.history.state, url: window.location.href };

function install(): void {
  if (installed) return;
  installed = true;
  window.history.scrollRestoration = 'manual';
  ensureKey();
  here = { state: window.history.state, url: window.location.href };

  let ticking = false;
  window.addEventListener(
    'scroll',
    () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        saveScroll();
      });
    },
    { passive: true },
  );
  window.addEventListener('pagehide', () => {
    saveScroll();
    persist();
  });

  window.addEventListener('popstate', () => {
    // 패널이 열려 있으면 이번 뒤로가기는 패널을 닫는 데 쓰고, 떠났던 화면 항목을 되살린다
    const close = overlays.pop();
    if (close) {
      window.history.pushState(here.state, '', here.url);
      close();
      return;
    }
    const { key, fresh } = ensureKey();
    here = { state: window.history.state, url: window.location.href };
    if (window.location.hash === lastHash) return;
    emit();
    scrollTo(fresh ? 0 : (memory[key] ?? 0));
    persist();
  });

  // 주소창에 직접 입력한 해시처럼 popstate 없이 바뀐 경우
  window.addEventListener('hashchange', () => {
    if (window.location.hash === lastHash) return;
    ensureKey();
    here = { state: window.history.state, url: window.location.href };
    emit();
    scrollTo(0);
  });

  // 앱 안의 <a href="#/…"> 를 눌렀을 때도 같은 규칙(새 항목 + 스크롤 기억)을 따르게 가로챈다
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const el = e.target;
    const a = el instanceof Element ? el.closest('a') : null;
    if (!a || a.hasAttribute('download') || (a.target && a.target !== '_self')) return;
    const raw = a.getAttribute('href') ?? '';
    if (!raw.startsWith('#/')) return;
    e.preventDefault();
    navigate(parse(raw));
  });
}

/** 탭이 있는 화면(악기 · 실습 프로젝트)에서 같은 화면의 다른 탭으로 가는가 */
function samePage(next: string[]): boolean {
  return (next[0] === 'i' || next[0] === 'project') && next[0] === parts[0] && (next[1] ?? '') === (parts[1] ?? '');
}

function tabsTarget(): number {
  const tabs = document.querySelector('.tabs');
  const bar = document.querySelector('.topbar');
  if (!tabs) return window.scrollY;
  const top = tabs.getBoundingClientRect().top + window.scrollY - (bar ? bar.getBoundingClientRect().height : 0) - 8;
  return Math.min(window.scrollY, Math.max(0, top));
}

/**
 * 화면을 옮긴다. scroll 을 주지 않으면 같은 화면의 탭 이동은 'tabs'(탭 줄이 보이는 자리 유지),
 * 다른 화면으로의 이동은 'top' 이다.
 */
export function navigate(next: string[], opts: { scroll?: ScrollMode } = {}): void {
  install();
  const url = href(...next);
  if (url === window.location.hash) return;
  const mode = opts.scroll ?? (samePage(next) ? 'tabs' : 'top');
  const target = mode === 'top' ? 0 : mode === 'keep' ? window.scrollY : tabsTarget();
  saveScroll();
  const key = newKey();
  memory[key] = target;
  window.history.pushState({ umKey: key }, '', url);
  here = { state: window.history.state, url: window.location.href };
  emit();
  scrollTo(target);
  persist();
}

export function useRoute(): string[] {
  const [p, setP] = useState(parts);
  useEffect(() => {
    install();
    listeners.add(setP);
    setP(parse(window.location.hash));
    return () => {
      listeners.delete(setP);
    };
  }, []);
  return p;
}
