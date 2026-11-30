import { useCallback, useEffect, useState } from 'react';
import type { HistoryResponse } from '../../shared/api';
import { Empty, Section } from '../components/ui';
import { api } from '../lib/api';
import { useStore } from '../lib/store';
import { cx, fmtDateTime } from '../lib/util';

type ResetScope = 'progress' | 'instrument' | 'all';

const RESETS: readonly { scope: ResetScope; title: string; desc: string }[] = [
  { scope: 'progress', title: '학습 진행만', desc: '모든 악기의 체크리스트, ▶ 플레이어의 위치와 지난 기록, Logic 패치의 "들어 봤음" 표시, 실습 코스의 단계 완료 표시를 비운다. 생성 기록·점수·노트·코드 랩·실습 결과물·파일은 그대로다.' },
  { scope: 'instrument', title: '악기 하나', desc: '고른 악기의 체크리스트·생성 기록·링크·코드 랩 진행·스터디 노트를 비운다. 그 악기 폴더의 오디오·자료 파일은 그대로다.' },
  { scope: 'all', title: '모든 기록', desc: '모든 악기의 기록과 노트, ▶ 플레이어, Logic 패치 메모, 블라인드 테스트 기록을 비운다. 오디오·자료 파일과 설정은 그대로다.' },
];

export function HistoryPage() {
  const { catalog, afterHistory } = useStore();
  const [h, setH] = useState<HistoryResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null);
  const [label, setLabel] = useState('');
  const [resetIns, setResetIns] = useState(catalog.instruments[0]?.id ?? '');

  const load = useCallback(() => {
    api
      .history()
      .then(setH)
      .catch((e: unknown) => setMsg({ text: e instanceof Error ? e.message : String(e), bad: true }));
  }, []);
  useEffect(load, [load]);

  const run = async (fn: () => Promise<HistoryResponse & { moved?: string | null }>, done: (r: HistoryResponse & { moved?: string | null }) => string) => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await fn();
      setH(r);
      await afterHistory();
      setMsg({ text: done(r), bad: false });
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : String(e), bad: true });
    } finally {
      setBusy(false);
    }
  };

  if (!h) return <div className="page muted">불러오는 중…</div>;
  const newestFirst = [...h.entries].reverse();

  return (
    <div className="page history-page">
      <header className="fam-hero">
        <h1>기록 · 복원</h1>
        <p className="lead">
          체크리스트, 생성 기록, 노트, 코드 랩, 파일 올리기·옮기기·삭제, ▶ 플레이어까지 모든 변경이 여기에 쌓인다. 어느 시점으로든 되돌리고 다시 할 수 있고, 되돌리기·복원·초기화 자체도 되돌릴 수 있다.
        </p>
      </header>
      {msg && <p className={cx('callout', msg.bad && 'warn')}>{msg.text}</p>}

      <Section
        title="변경 기록"
        sub="최근 300개까지 남는다. 코드 랩 자동 저장·노트 타이핑·▶ 이동처럼 잇달아 일어나는 변경은 3분 안이면 하나로 합쳐진다. 되돌린 뒤 새 변경을 하면 다시하기 갈래는 사라진다(그때 비켜 둔 업로드 파일은 .trash 로 간다)."
        actions={
          <button className="btn small" disabled={busy || h.cursor === 0} onClick={() => void run(() => api.goTo(0), () => '기록이 시작되기 전으로 돌아갔다')}>
            처음 상태로
          </button>
        }
      >
        {newestFirst.length === 0 ? (
          <Empty>아직 변경이 없다.</Empty>
        ) : (
          <ol className="change-list">
            {newestFirst.map((e, i) => {
              const isHead = !e.undone && (i === 0 || newestFirst[i - 1]?.undone === true);
              return (
                <li key={e.seq} className={cx('change', e.undone && 'undone', isHead && 'head')}>
                  <span className="change-time">{fmtDateTime(e.updatedAt)}</span>
                  <span className="change-label">{e.label}</span>
                  {isHead ? (
                    <span className="badge pass">지금 여기</span>
                  ) : (
                    <button className="btn small ghost" disabled={busy} onClick={() => void run(() => api.goTo(e.seq), () => `"${e.label}" 직후 상태로 옮겼다`)}>
                      {e.undone ? '여기까지 다시하기' : '여기로 되돌리기'}
                    </button>
                  )}
                </li>
              );
            })}
          </ol>
        )}
      </Section>

      <Section
        title="복원 지점"
        sub="기록 파일(체크리스트·생성 기록·노트·코드 랩·▶ 플레이어·Logic 메모·설정)의 통째 사본이다. 새 버전의 서버가 처음 뜰 때 자동으로 하나 생긴다. 오디오·자료 파일은 들어 있지 않다. 복원도 되돌릴 수 있다."
      >
        <div className="row gap wrap">
          <input value={label} placeholder="이름 (예: 데이터 정리 전)" onChange={(e) => setLabel(e.target.value)} style={{ flex: '1 1 14rem' }} />
          <button
            className="btn small primary"
            disabled={busy}
            onClick={() =>
              void run(
                () => api.createSnapshot(label),
                () => {
                  setLabel('');
                  return '지금 상태를 복원 지점으로 저장했다';
                },
              )
            }
          >
            지금 상태 저장
          </button>
        </div>
        {h.snapshots.length === 0 ? (
          <Empty>복원 지점이 없다.</Empty>
        ) : (
          <ul className="change-list">
            {h.snapshots.map((s) => (
              <li key={s.name} className="change">
                <span className="change-time">{fmtDateTime(s.at)}</span>
                <span className="change-label">
                  {s.label} <span className="muted small">· 파일 {s.files}개 · {s.commit.slice(0, 7)}</span>
                </span>
                <button
                  className="btn small ghost"
                  disabled={busy}
                  onClick={() => {
                    if (!window.confirm(`"${s.label}" 시점의 기록으로 돌아갈까요? 복원도 되돌리기로 취소할 수 있습니다.`)) return;
                    void run(() => api.restoreSnapshot(s.name), () => `"${s.label}" 시점으로 복원했다`);
                  }}
                >
                  이 지점으로 복원
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="초기화" sub="초기화도 변경 하나로 남으므로 바로 위 변경 기록에서 되돌릴 수 있다. 오디오·자료 파일은 어떤 초기화로도 지워지지 않는다.">
        <div className="reset-grid">
          {RESETS.map((r) => (
            <div key={r.scope} className="reset-card">
              <strong>{r.title}</strong>
              <p className="muted small">{r.desc}</p>
              {r.scope === 'instrument' && (
                <select value={resetIns} onChange={(e) => setResetIns(e.target.value)}>
                  {catalog.families.map((f) => (
                    <optgroup key={f.id} label={f.nameKo}>
                      {catalog.instruments
                        .filter((i) => i.family === f.id)
                        .map((i) => (
                          <option key={i.id} value={i.id}>
                            {i.nameKo}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              )}
              <button
                className="btn small danger"
                disabled={busy}
                onClick={() => {
                  const target = r.scope === 'instrument' ? (catalog.instruments.find((i) => i.id === resetIns)?.nameKo ?? resetIns) : r.title;
                  if (!window.confirm(`${target} 초기화를 할까요? 변경 기록에서 되돌릴 수 있습니다.`)) return;
                  void run(() => api.reset(r.scope, r.scope === 'instrument' ? resetIns : undefined), () => `${target} 초기화를 했다. 되돌리려면 ↶ 또는 변경 기록을 쓴다.`);
                }}
              >
                초기화
              </button>
            </div>
          ))}
        </div>
      </Section>
    </div>
  );
}
