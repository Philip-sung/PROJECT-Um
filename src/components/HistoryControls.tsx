import { useCallback, useEffect, useRef, useState } from 'react';
import type { HistoryResponse } from '../../shared/api';
import { api, onMutation } from '../lib/api';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { cx } from '../lib/util';

/** 화면 맨 위의 ↶ 되돌리기 · ↷ 다시하기. 입력칸 밖에서는 Ctrl/⌘+Z, Ctrl/⌘+Shift+Z(또는 Ctrl+Y)로도 된다. */
export function HistoryControls() {
  const { afterHistory } = useStore();
  const [head, setHead] = useState<HistoryResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<{ text: string; bad: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(() => {
    api
      .history()
      .then(setHead)
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    load();
    let pending: ReturnType<typeof setTimeout> | null = null;
    const off = onMutation(() => {
      if (pending) clearTimeout(pending);
      pending = setTimeout(load, 250);
    });
    return () => {
      off();
      if (pending) clearTimeout(pending);
    };
  }, [load]);

  const show = useCallback((text: string, bad = false) => {
    setToast({ text, bad });
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setToast(null), bad ? 6000 : 2600);
  }, []);

  const move = useCallback(
    async (dir: 'undo' | 'redo') => {
      if (busy) return;
      setBusy(true);
      try {
        const r = dir === 'undo' ? await api.undo() : await api.redo();
        setHead(r);
        if (r.moved) {
          await afterHistory();
          show(`${dir === 'undo' ? '되돌림' : '다시 함'} · ${r.moved}`);
        } else {
          show(dir === 'undo' ? '더 되돌릴 변경이 없다' : '다시 할 변경이 없다');
        }
      } catch (e) {
        show(e instanceof Error ? e.message : '실패', true);
      } finally {
        setBusy(false);
      }
    },
    [busy, afterHistory, show],
  );

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      const el = e.target;
      // 입력칸 안의 Ctrl+Z 는 브라우저의 글자 되돌리기에 맡긴다
      if (el instanceof HTMLElement && (el.closest('input, textarea, select') || el.isContentEditable)) return;
      const key = e.key.toLowerCase();
      if (key === 'z' && !e.shiftKey) {
        e.preventDefault();
        void move('undo');
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        e.preventDefault();
        void move('redo');
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [move]);

  const undoEntry = head ? head.entries[head.cursor - 1] : undefined;
  const redoEntry = head ? head.entries[head.cursor] : undefined;

  return (
    <div className="history-controls">
      <button className="btn small ghost" disabled={!undoEntry || busy} onClick={() => void move('undo')} title={undoEntry ? `되돌리기 (Ctrl+Z): ${undoEntry.label}` : '되돌릴 변경 없음'}>
        ↶
      </button>
      <button className="btn small ghost" disabled={!redoEntry || busy} onClick={() => void move('redo')} title={redoEntry ? `다시하기 (Ctrl+Shift+Z): ${redoEntry.label}` : '다시 할 변경 없음'}>
        ↷
      </button>
      <a className="btn small ghost" href={href('history')} title="변경 기록 · 복원 지점 · 초기화">
        기록
      </a>
      {toast && <div className={cx('history-toast', toast.bad && 'bad')}>{toast.text}</div>}
    </div>
  );
}
