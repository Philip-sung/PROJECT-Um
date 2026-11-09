import { useEffect, useState } from 'react';

function current(): string[] {
  return decodeURIComponent(window.location.hash.replace(/^#\/?/, ''))
    .split('/')
    .filter((s) => s.length > 0);
}

/** 해시 라우터: #/i/viola/t3 → ['i', 'viola', 't3'] */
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
