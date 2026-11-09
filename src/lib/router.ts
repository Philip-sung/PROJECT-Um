import { useEffect, useState } from 'react';

function current(): string[] {
  return window.location.hash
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

/** 해시 라우터: '#/i/viola/t3' 는 ['i', 'viola', 't3'] 가 된다. 각 조각은 따로 인코딩되므로 조각 안에 '/'가 있어도 된다. */
export function useRoute(): string[] {
  const [parts, setParts] = useState(current);
  useEffect(() => {
    const on = () => {
      setParts(current());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return parts;
}

export function navigate(parts: string[]): void {
  window.location.hash = href(...parts);
}

export function href(...parts: string[]): string {
  return `#/${parts.map((p) => encodeURIComponent(p)).join('/')}`;
}

/** 탭 전환처럼 스크롤을 유지하고 싶은 이동 */
export function replaceRoute(...parts: string[]): void {
  const y = window.scrollY;
  window.history.replaceState(null, '', href(...parts));
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  window.scrollTo({ top: y });
}
