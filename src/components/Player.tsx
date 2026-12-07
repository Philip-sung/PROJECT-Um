import { useEffect, useState } from 'react';
import { ACTION_LABEL, routeMatches, useJourney, type JourneyApi } from '../lib/journey';
import { navigate, registerOverlay } from '../lib/router';
import { pageIndex, stagePages, STAGE_TABS } from '../lib/stages';
import { useStore } from '../lib/store';
import { useWorkEnv } from '../lib/env';
import { cx } from '../lib/util';
import { ProgressBar } from './ui';

function Icon({ name }: { name: 'play' | 'prev' | 'next' | 'list' | 'check' }) {
  const paths: Record<typeof name, string> = {
    play: 'M8 5.5v13l11-6.5z',
    prev: 'M6 6h2v12H6zm3.5 6 8.5 6V6z',
    next: 'M16 6h2v12h-2zM6 18l8.5-6L6 6z',
    list: 'M4 6h16v2H4zm0 5h16v2H4zm0 5h10v2H4z',
    check: 'M9.5 16.2 5.3 12l-1.4 1.4 5.6 5.6 12-12-1.4-1.4z',
  };
  return (
    <svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true">
      <path d={paths[name]} fill="currentColor" />
    </svg>
  );
}

/** 화면 아래 가운데에 늘 떠 있는 학습 플레이어. ▶ 하나로 여러 학습 경로를 순회한다. */
export function Player({ parts }: { parts: string[] }) {
  const j = useJourney();
  const { loadLogic, instrument, catalog } = useStore();
  const [panel, setPanel] = useState<null | 'paths' | 'history'>(null);
  const [env] = useWorkEnv();
  // 패널이 열려 있는 동안 휴대폰 뒤로가기는 화면을 떠나지 않고 패널만 닫는다
  const open = panel !== null;
  useEffect(() => (open ? registerOverlay(() => setPanel(null)) : undefined), [open]);
  useEffect(() => {
    void loadLogic().catch(() => undefined);
  }, [loadLogic]);

  const pos = j.position;
  const here = pos ? routeMatches(pos.step, parts) : false;
  const viewing = parts[0] === 'i' ? instrument(parts[1] ?? '') : undefined;
  const offTrack = viewing && pos && !pos.step.key.startsWith(`i:${viewing.id}:`);
  const pg = pos ? j.progress(pos.path) : null;
  const rotating = j.preview && pos && j.preview.path.id !== pos.path.id;
  // 다섯 단계는 여러 페이지로 나뉘어 있어서, 마지막 페이지 전까지 ▶ 는 완료 대신 다음 페이지로 넘긴다
  const stageTest = here && parts[0] === 'i' ? STAGE_TABS[parts[2] ?? 't1'] : undefined;
  const stageIns = stageTest ? instrument(parts[1] ?? '') : undefined;
  const pages = stageIns && stageTest ? stagePages(stageIns, stageTest, catalog.lessons) : null;
  const pageAt = pages ? pageIndex(parts[3], pages.length) : 0;
  const nextPage = pages && pageAt < pages.length - 1 ? pages[pageAt + 1] : undefined;
  const stageNo = stageTest ? Object.values(STAGE_TABS).indexOf(stageTest) + 1 : 0;
  const turnPage = () => navigate(['i', parts[1] ?? '', parts[2] ?? 't1', String(pageAt + 2)]);

  return (
    <>
      {panel && <PlayerPanel j={j} tab={panel} setTab={setPanel} onClose={() => setPanel(null)} />}
      <div className="player-dock">
        {offTrack && viewing && (
          <button className="player-chip" onClick={() => j.jumpToInstrument(viewing.id)} disabled={j.busy}>
            ▶ 지금 보는 {viewing.nameKo}부터 이어가기
          </button>
        )}
        <div className={cx('player', here && 'here')} role="region" aria-label="학습 플레이어">
          <div className="player-side left">
            <button className="player-btn" onClick={j.back} disabled={!pos || pos.index === 0 || j.busy} title="이전 영역">
              <Icon name="prev" />
            </button>
            <div className="player-text">
              {pos && pg ? (
                <>
                  <span className="player-meta">
                    {pos.path.label} · {pg.done}/{pg.total}
                  </span>
                  <strong className="player-title">{pos.step.label}</strong>
                  {env === 'mobile' && pos.step.where && !j.isDone(pos.step) ? (
                    <span className="player-hint">
                      {pos.step.where === 'mac' ? 'Mac · Logic 에서 하는 영역이다.' : 'PC 에서 하는 영역이다.'} 지금은 ⏭ 로 넘겨 두면 경로 끝에서 다시 돌아온다.
                    </span>
                  ) : j.isDone(pos.step) ? (
                    <span className="player-hint">
                      ✓ 이미 완료한 영역이다{' '}
                      <button className="link" onClick={() => j.reopen(pos.step.key)} disabled={j.busy}>
                        완료 취소
                      </button>
                    </span>
                  ) : (
                    <span className="player-hint">{here ? pos.step.hint : '▶ 를 누르면 이 영역으로 이동한다'}</span>
                  )}
                </>
              ) : (
                <>
                  <strong className="player-title">켜 둔 경로를 모두 마쳤다</strong>
                  <span className="player-hint">☰ 에서 다른 경로를 켜면 이어서 순회한다</span>
                </>
              )}
            </div>
          </div>

          <div className="player-center">
            <button
              className={cx('player-play', here && !nextPage && 'done-mode')}
              onClick={nextPage ? turnPage : here ? j.complete : j.resume}
              disabled={!pos || j.busy}
              title={nextPage ? `이 단계의 다음 페이지: ${stageNo}.${pageAt + 2} ${nextPage.title}` : here ? '이 영역을 완료로 기록하고 다음 영역으로' : '이어서 하기'}
            >
              <Icon name={nextPage ? 'play' : here ? 'check' : 'play'} />
            </button>
            <span className="player-caption">{nextPage ? `다음 페이지 ${stageNo}.${pageAt + 2}` : here ? '완료 · 다음' : '이어서'}</span>
          </div>

          <div className="player-side right">
            <div className="player-text right">
              {j.preview ? (
                <>
                  <span className="player-meta">{rotating ? `다음 차례 · ${j.preview.path.label}` : '다음'}</span>
                  <span className="player-next">{j.preview.step.label}</span>
                </>
              ) : (
                pos && <span className="player-meta">이 영역이 마지막</span>
              )}
            </div>
            <button className="player-btn" onClick={j.skip} disabled={!pos || j.busy} title="완료 표시 없이 건너뛰기">
              <Icon name="next" />
            </button>
            <button className={cx('player-btn', panel && 'on')} onClick={() => setPanel(panel ? null : 'paths')} title="경로와 지난 기록">
              <Icon name="list" />
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

function PlayerPanel({ j, tab, setTab, onClose }: { j: JourneyApi; tab: 'paths' | 'history'; setTab: (t: 'paths' | 'history') => void; onClose: () => void }) {
  const pathLabel = (id: string) => j.paths.find((p) => p.id === id)?.label ?? id;
  return (
    <div className="player-panel" role="dialog">
      <div className="row gap">
        <div className="segmented">
          <button className={cx(tab === 'paths' && 'on')} onClick={() => setTab('paths')}>
            학습 경로
          </button>
          <button className={cx(tab === 'history' && 'on')} onClick={() => setTab('history')}>
            지난 기록 {j.history.length > 0 ? j.history.length : ''}
          </button>
        </div>
        <button className="btn small ghost" style={{ marginLeft: 'auto' }} onClick={onClose}>
          닫기
        </button>
      </div>
      {tab === 'paths' ? (
        <>
          <p className="small muted">체크한 경로를 ▶ 하나로 돌아가며 진행한다. 한 묶음(악기 하나, 또는 패치 8개)을 마치면 다음 경로로 차례가 넘어가고, 경로마다 위치를 따로 기억한다.</p>
          <ul className="path-list">
            {j.paths.map((p) => {
              const pg = j.progress(p);
              const on = j.state.active.includes(p.id);
              const playing = j.position?.path.id === p.id;
              return (
                <li key={p.id} className={cx(playing && 'playing', !on && 'off')}>
                  <label className="inline">
                    <input type="checkbox" checked={on} onChange={() => j.toggleActive(p.id)} disabled={j.busy} />
                    <strong>{p.label}</strong>
                  </label>
                  <span className="small muted">{p.desc}</span>
                  <ProgressBar done={pg.done} total={pg.total} label={`${pg.done}/${pg.total}`} />
                  {playing ? (
                    <span className="badge pass">재생 중</span>
                  ) : (
                    <button
                      className="btn small"
                      onClick={() => {
                        onClose();
                        j.switchPath(p.id);
                      }}
                      disabled={j.busy || p.steps.length === 0}
                    >
                      이 경로로 재생
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </>
      ) : (
        <History j={j} pathLabel={pathLabel} limit={80} onPick={onClose} />
      )}
    </div>
  );
}

export function History({ j, pathLabel, limit, onPick }: { j: JourneyApi; pathLabel: (id: string) => string; limit: number; onPick?: () => void }) {
  const events = [...j.history].reverse().slice(0, limit);
  if (events.length === 0) return <div className="empty">아직 기록이 없다. ▶ 를 누르면 여기에 쌓인다.</div>;
  let lastDay = '';
  return (
    <ul className="history">
      {events.map((e, i) => {
        const d = new Date(e.at);
        const day = `${d.getMonth() + 1}월 ${d.getDate()}일`;
        const showDay = day !== lastDay;
        lastDay = day;
        const step = j.byKey.get(e.key);
        return (
          <li key={`${e.at}-${i}`} className="history-item">
            {showDay && <div className="history-day">{day}</div>}
            {e.action === 'done' && step && j.isDone(step) && (
              <button className="btn small ghost history-reopen" onClick={() => j.reopen(e.key)} disabled={j.busy} title="이 영역을 다시 할 일로 돌린다">
                완료 취소
              </button>
            )}
            <button
              className="history-row"
              onClick={() => {
                if (!step) return;
                onPick?.();
                navigate(step.route);
              }}
              disabled={!step}
            >
              <span className="history-time">{`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`}</span>
              <span className={cx('badge', e.action === 'done' ? 'pass' : e.action === 'skip' ? 'warn' : 'ghost')}>{ACTION_LABEL[e.action]}</span>
              <span className="history-label">{step?.label ?? e.key}</span>
              <span className="small muted">{pathLabel(e.path)}</span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
