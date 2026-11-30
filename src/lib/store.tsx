import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CatalogResponse, LogicResponse, OverviewResponse, InstrumentSummary } from '../../shared/api';
import type { Family, Instrument, Journey, Settings } from '../../shared/schema';
import { SettingsSchema } from '../../shared/schema';
import { api } from './api';
import { discardDrafts } from './drafts';

interface Store {
  catalog: CatalogResponse;
  overview: OverviewResponse | null;
  settings: Settings;
  refreshOverview: () => void;
  instrument: (id: string) => Instrument | undefined;
  family: (id: string) => Family | undefined;
  summary: (id: string) => InstrumentSummary | undefined;
  logic: LogicResponse | null;
  loadLogic: (force?: boolean) => Promise<LogicResponse>;
  setLogic: (l: LogicResponse) => void;
  setSettings: (s: Settings) => void;
  journey: Journey | null;
  setJourney: (j: Journey) => void;
  /** 악기 기록이 화면 밖(▶ 플레이어)에서 바뀌었을 때 열린 악기 페이지가 다시 읽도록 올리는 번호 */
  labVersion: number;
  bumpLab: () => void;
  /** 되돌리기·다시하기·복원·초기화가 일어날 때마다 오르는 번호. 화면이 들고 있던 편집 상태를 버리고 다시 읽게 한다 */
  historyVersion: number;
  /** 기록이 통째로 바뀐 뒤 화면의 모든 데이터를 서버에서 다시 읽는다 */
  afterHistory: () => Promise<void>;
}

const Ctx = createContext<Store | null>(null);

export function useStore(): Store {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [logic, setLogic] = useState<LogicResponse | null>(null);
  const [settings, setSettings] = useState<Settings>(SettingsSchema.parse({}));
  const [error, setError] = useState<string | null>(null);
  const [journey, setJourney] = useState<Journey | null>(null);
  const [labVersion, setLabVersion] = useState(0);
  const bumpLab = useCallback(() => setLabVersion((v) => v + 1), []);
  const [historyVersion, setHistoryVersion] = useState(0);

  const refreshOverview = useCallback(() => {
    api
      .overview()
      .then((o) => {
        setOverview(o);
        setSettings(o.settings);
      })
      .catch((e: unknown) => console.error(e));
  }, []);

  useEffect(() => {
    api
      .catalog()
      .then(setCatalog)
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
    refreshOverview();
    api
      .journey()
      .then(setJourney)
      .catch((e: unknown) => console.error(e));
    const onFocus = () => refreshOverview();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [refreshOverview]);

  const loadLogic = useCallback(
    async (force = false) => {
      if (logic && !force) return logic;
      const l = await api.logic();
      setLogic(l);
      return l;
    },
    [logic],
  );

  const afterHistory = useCallback(async () => {
    discardDrafts();
    refreshOverview();
    const [j, l] = await Promise.all([api.journey(), api.logic()]);
    setJourney(j);
    setLogic(l);
    setHistoryVersion((v) => v + 1);
    setLabVersion((v) => v + 1);
  }, [refreshOverview]);

  const value = useMemo<Store | null>(() => {
    if (!catalog) return null;
    const byId = new Map(catalog.instruments.map((i) => [i.id, i]));
    const famById = new Map(catalog.families.map((f) => [f.id, f]));
    return {
      catalog,
      overview,
      settings,
      refreshOverview,
      instrument: (id) => byId.get(id),
      family: (id) => famById.get(id),
      summary: (id) => overview?.instruments[id],
      logic,
      loadLogic,
      setLogic,
      setSettings,
      journey,
      setJourney,
      labVersion,
      bumpLab,
      historyVersion,
      afterHistory,
    };
  }, [catalog, overview, settings, refreshOverview, logic, loadLogic, journey, labVersion, bumpLab, historyVersion, afterHistory]);

  if (error) {
    return (
      <div className="boot-error">
        <h1>카탈로그를 불러오지 못했습니다</h1>
        <pre>{error}</pre>
        <p>catalog/ 폴더의 JSON을 고친 뒤 새로고침하세요. 터미널에서 <code>npm run validate</code>로 오류 위치를 볼 수 있습니다.</p>
      </div>
    );
  }
  if (!value) return <div className="boot">불러오는 중…</div>;
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export type Status = 'todo' | 'doing' | 'done';
export function statusOf(s: InstrumentSummary | undefined): Status {
  if (!s || (s.done === 0 && s.files === 0 && s.generations === 0)) return 'todo';
  return s.done >= s.total ? 'done' : 'doing';
}
export const STATUS_LABEL: Record<Status, string> = { todo: '미착수', doing: '진행 중', done: '정복' };
