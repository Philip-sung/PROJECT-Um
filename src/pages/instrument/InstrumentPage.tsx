import { useCallback, useEffect, useState } from 'react';
import type { InstrumentLabResponse } from '../../../shared/api';
import { checklistFor, type ChecklistId, type Instrument, type TestId } from '../../../shared/schema';
import { api } from '../../lib/api';
import { href, navigate } from '../../lib/router';
import { statusOf, useStore } from '../../lib/store';
import { cx, hueStyle } from '../../lib/util';
import { ProgressBar, StatusBadge } from '../../components/ui';
import { OverviewTab } from './OverviewTab';
import { SoundsTab } from './SoundsTab';
import { TestTab } from './TestTab';
import { ExploreTab } from './ExploreTab';
import { LogicTab } from './LogicTab';
import { MineTab, StudyTab } from './StudyTab';
import { ChordLabTab } from './ChordLabTab';
import type { PromptState } from './PromptControls';

interface TabDef {
  id: string;
  label: string;
  check?: ChecklistId;
  test?: TestId;
}

export const TABS: readonly TabDef[] = [
  { id: 'overview', label: '개요' },
  { id: 'sounds', label: 'Sounds', check: 'sounds' },
  { id: 't1', label: 'T1 음색', check: 'timbre', test: 'timbre' },
  { id: 't2', label: 'T2 음역', check: 'register', test: 'register' },
  { id: 't3', label: 'T3 주법', check: 'articulation', test: 'articulation' },
  { id: 't4', label: 'T4 강약', check: 'dynamics', test: 'dynamics' },
  { id: 't5', label: 'T5 역할', check: 'role', test: 'role' },
  { id: 'chords', label: '코드 랩', check: 'chords' },
  { id: 'explore', label: '심화 탐구' },
  { id: 'logic', label: 'Logic 패치', check: 'logic' },
  { id: 'mine', label: '내 연주', check: 'mine' },
  { id: 'study', label: '스터디', check: 'study' },
];

const TAB_FOR_CHECK: Partial<Record<ChecklistId, string>> = Object.fromEntries(
  TABS.flatMap((t) => (t.check ? [[t.check, t.id]] : [])),
);

/** 뒤로가기로 돌아왔을 때 빈 화면 없이 바로 그리려고 악기마다 마지막으로 읽은 데이터를 둔다 (곧바로 새로 읽어 바꾼다) */
const labCache = new Map<string, InstrumentLabResponse>();

export interface TabProps {
  ins: Instrument;
  data: InstrumentLabResponse;
  refresh: () => void;
  prompt: PromptState;
  setPrompt: (p: PromptState) => void;
}

export function InstrumentPage({ id, tab }: { id: string; tab: string }) {
  const store = useStore();
  const ins = store.instrument(id);
  const fam = ins ? store.family(ins.family) : undefined;
  const [data, setData] = useState<InstrumentLabResponse | null>(() => labCache.get(id) ?? null);
  const [error, setError] = useState('');
  const [prompt, setPrompt] = useState<PromptState>({
    bpm: store.settings.defaultBpm,
    dry: store.settings.dry,
    excludeConfusable: true,
  });

  const reload = useCallback(
    () =>
      api
        .instrument(id)
        .then((d) => {
          labCache.set(id, d);
          setData(d);
          setError('');
        })
        .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e))),
    [id],
  );
  // 되돌리기·복원 뒤에는 새 데이터를 받은 다음 탭을 새로 그린다. 탭이 들고 있던 편집 상태(노트·코드 랩)가 옛 값을 다시 저장하지 않게 한다
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    if (store.historyVersion > 0) void reload().then(() => setEpoch((e) => e + 1));
  }, [store.historyVersion, reload]);

  useEffect(() => {
    void reload();
  }, [reload]);

  // ▶ 플레이어가 체크리스트를 바꾸면 다시 읽는다
  useEffect(() => {
    if (store.labVersion > 0) reload();
  }, [store.labVersion, reload]);

  const refresh = useCallback(() => {
    reload();
    store.refreshOverview();
  }, [reload, store]);

  if (!ins || !fam) return <div className="page">알 수 없는 악기: {id}</div>;
  const items = checklistFor(ins);
  const tabs = TABS.filter((t) => !t.check || items.some((c) => c.id === t.check));
  const active = tabs.find((t) => t.id === tab) ?? tabs[0];
  const summary = store.summary(ins.id);
  const lab = data?.lab;
  const done = items.filter((c) => lab?.checklist[c.id] === true).length;
  const next = items.find((c) => lab?.checklist[c.id] !== true);

  const toggle = async (item: ChecklistId, value: boolean) => {
    await api.setChecklist(ins.id, item, value);
    refresh();
  };

  return (
    <div className="page instrument" style={hueStyle(fam.hue)}>
      <header className="ins-hero">
        <nav className="crumbs">
          <a href={href()}>대시보드</a> › <a href={href('family', fam.id)}>{fam.nameKo}</a>
          {ins.subgroup && <> › <span>{ins.subgroup}</span></>}
        </nav>
        <div className="ins-title">
          <h1>
            {ins.nameKo} <span className="en">{ins.nameEn}</span>
          </h1>
          <StatusBadge status={statusOf(summary)} />
        </div>
        <p className="lead">{ins.summary}</p>
        <div className="ins-meta">
          <span>
            음역 <strong>{ins.range.low}–{ins.range.high}</strong>
          </span>
          <span>
            sweet spot <strong>{ins.range.sweetSpot}</strong>
          </span>
          <span>
            Logic 패치 <strong>{ins.logic.patches.length}</strong>
          </span>
          <ProgressBar done={done} total={items.length} label={`${done}/${items.length} 정복`} />
          {ins.midi.kind === 'pitched' && (
            <a className="btn small" href={href('project', `solo-${ins.id}`, 'intent')}>
              이 악기 실습 코스
            </a>
          )}
          {store.overview?.capabilities.finder && (
            <button className="btn small" onClick={() => void api.open(ins.id)}>
              Finder에서 폴더 열기
            </button>
          )}
        </div>
      </header>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={t.id === active?.id}
            className={cx('tab', t.id === active?.id && 'on', t.check && lab?.checklist[t.check] && 'done')}
            onClick={() => navigate(['i', ins.id, t.id])}
          >
            {t.check && lab?.checklist[t.check] ? '✓ ' : ''}
            {t.label}
          </button>
        ))}
      </div>

      <div className="ins-body">
        <main className="ins-main" key={epoch}>
          {error && <div className="error">{error}</div>}
          {!data ? (
            <div className="muted">불러오는 중…</div>
          ) : active?.test ? (
            <TestTab key={active.test} test={active.test} ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          ) : active?.id === 'sounds' ? (
            <SoundsTab ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          ) : active?.id === 'chords' ? (
            <ChordLabTab ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          ) : active?.id === 'explore' ? (
            <ExploreTab ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          ) : active?.id === 'logic' ? (
            <LogicTab ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          ) : active?.id === 'mine' ? (
            <MineTab ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          ) : active?.id === 'study' ? (
            <StudyTab ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          ) : (
            <OverviewTab ins={ins} data={data} refresh={refresh} prompt={prompt} setPrompt={setPrompt} />
          )}
        </main>

        <aside className="ins-side">
          <div className="side-card">
            <h4>정복 체크리스트</h4>
            <ul className="checklist">
              {items.map((c) => {
                const tabId = TAB_FOR_CHECK[c.id];
                return (
                  <li key={c.id}>
                    <label className={cx(lab?.checklist[c.id] && 'checked')}>
                      <input type="checkbox" checked={lab?.checklist[c.id] === true} onChange={(e) => void toggle(c.id, e.target.checked)} />
                      <span>{c.label}</span>
                    </label>
                    {tabId ? (
                      <button className="link small" onClick={() => navigate(['i', ins.id, tabId])}>
                        열기
                      </button>
                    ) : c.id === 'blind' ? (
                      <a className="link small" href={href('quiz')}>
                        테스트
                      </a>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            {next && <p className="small muted">다음 할 일: {next.label}</p>}
          </div>
          {ins.confusedWith.length > 0 && (
            <div className="side-card">
              <h4>헷갈리는 악기</h4>
              <ul className="plain">
                {ins.confusedWith.map((c) => {
                  const other = store.instrument(c.id);
                  return (
                    <li key={c.id}>
                      <a href={href('i', c.id)}>{other?.nameKo ?? c.id}</a>
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
