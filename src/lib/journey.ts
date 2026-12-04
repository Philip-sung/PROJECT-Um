import { useCallback, useMemo, useState } from 'react';
import type { CatalogResponse, InstrumentSummary, LogicResponse } from '../../shared/api';
import type { ChecklistId, Instrument, Journey, JourneyAction, JourneyState, JourneyUpdate, PatchNote } from '../../shared/schema';
import { DEFAULT_ACTIVE_PATHS, JourneyStateSchema, checklistFor } from '../../shared/schema';
import { api } from './api';
import { ENSEMBLES, STAGES, ensembleProjectId, soloProjectId, type StageId } from '../../shared/course';
import { isPitched } from '../../shared/score';
import { navigate } from './router';
import { useStore } from './store';

// ─────────────────────────────────────────────────────────────
// 단계(영역) 정의
// ─────────────────────────────────────────────────────────────

export interface Step {
  /** 경로가 달라도 같은 영역이면 같은 키 (예: i:viola:t2) */
  key: string;
  /** 묶음 — 묶음 하나를 마치면 ▶ 차례가 다음 경로로 넘어간다 */
  segment: string;
  segmentLabel: string;
  label: string;
  hint: string;
  route: string[];
  check?: { instrument: string; item: ChecklistId };
  patch?: string;
  /** 실습 코스의 한 단계 */
  project?: { id: string; stage: StageId };
  /** 휴대폰으로는 못 하는 영역. 모바일 환경에서 "PC 에서" 표시가 붙는다 */
  where?: 'pc' | 'mac';
}

export interface PathDef {
  id: string;
  label: string;
  desc: string;
  steps: Step[];
}

interface InstrumentStepDef {
  id: string;
  label: string;
  tab: string;
  item?: ChecklistId;
  hint: string;
  where?: 'pc' | 'mac';
}

const INSTRUMENT_STEPS: readonly InstrumentStepDef[] = [
  { id: 'overview', label: '개요', tab: 'overview', hint: '발음 원리·음역·음색·헷갈리는 악기 구분법을 읽고, 참고 감상을 한 곡 듣는다.' },
  { id: 'sounds', label: 'Sounds', tab: 'sounds', item: 'sounds', hint: 'One Shot으로 낮은·가운데·높은 음역의 15초 독주를 만들어 음역마다 달라지는 음색을 듣는다.' },
  { id: 't1', label: 'T1 음색', tab: 't1', item: 'timbre', hint: 'Style과 Exclude를 복사해 Suno에서 생성하고, 결과를 듣고 25점 평가를 남긴다.' },
  { id: 't2', label: 'T2 음역', tab: 't2', item: 'register', hint: '저·중·고 음역 프롬프트로 생성해 음역마다 음색이 어떻게 바뀌는지 듣는다.' },
  { id: 't3', label: 'T3 주법', tab: 't3', item: 'articulation', hint: '주법을 하나씩 골라 생성하고, 같은 주법을 Logic Articulation Set으로도 들어 본다.' },
  { id: 't4', label: 'T4 강약', tab: 't4', item: 'dynamics', hint: '셈여림 프롬프트와 강약 램프 MIDI로 세기에 따른 음색 변화를 듣는다.' },
  { id: 't5', label: 'T5 역할', tab: 't5', item: 'role', hint: '역할을 하나씩 골라 생성하고, 편곡 안에서 이 악기가 무엇을 맡는지 익힌다.' },
  { id: 'chords', label: '코드 랩', tab: 'chords', item: 'chords', hint: '코드 진행과 BPM을 정해 미리 듣고, MIDI·가이드 WAV로 Suno에 보내 코드가 지켜지는지 평가한다.' },
  { id: 'logic', label: 'Logic 패치', tab: 'logic', item: 'logic', hint: '단음 MIDI로 음 하나의 어택과 잔향을 듣고, 같은 MIDI로 패치를 바꿔 가며 패치마다 느낌을 한 줄씩 적는다.', where: 'mac' },
  { id: 'mine', label: '내 연주', tab: 'mine', item: 'mine', hint: 'MIDI controller로 같은 음형을 직접 쳐서 녹음하고 올린다.', where: 'mac' },
  { id: 'study', label: '스터디', tab: 'study', item: 'study', hint: '노트 템플릿을 자기 말로 채운다.' },
  { id: 'blind', label: '블라인드', tab: 'blind', item: 'blind', hint: '이 군의 오디오로 블라인드 테스트를 풀어 소리만으로 구분해 본다.' },
];

function instrumentSteps(ins: Instrument, extra?: (Step | null)[]): Step[] {
  const items = new Set(checklistFor(ins).map((c) => c.id));
  const steps = INSTRUMENT_STEPS.filter((d) => !d.item || items.has(d.item)).map(
    (d): Step => ({
      key: `i:${ins.id}:${d.id}`,
      segment: `i:${ins.id}`,
      segmentLabel: ins.nameKo,
      label: `${ins.nameKo} · ${d.label}`,
      hint: d.hint,
      route: d.id === 'blind' ? ['quiz', `family:${ins.family}`] : ['i', ins.id, d.tab],
      check: d.item ? { instrument: ins.id, item: d.item } : undefined,
      where: d.where,
    }),
  );
  return [...steps, ...(extra ?? []).filter((s): s is Step => s !== null)];
}

/** Logic 패치 청취 경로에 쓰는 라이브러리 (설계안에서 "설치"로 고른 것) */
export const RECOMMENDED_CATEGORIES = ['Piano', 'Bass', 'Guitar', 'Studio Strings', 'Orchestral', 'Studio Horns', 'Mallet', 'Drum Kit', 'Percussion', 'World'];
const PATCHES_PER_SEGMENT = 8;

export function buildPaths(catalog: CatalogResponse, logic: LogicResponse | null): PathDef[] {
  const byId = new Map(catalog.instruments.map((i) => [i.id, i]));
  const paths: PathDef[] = [];

  // 1) 커리큘럼 순 악기 정복 — 단계마다 새 악기를 정복하고 끝에 비교 실험실
  const seen = new Set<string>();
  const cur: Step[] = [];
  for (const stage of [...catalog.curriculum].sort((a, b) => a.stage - b.stage)) {
    const fresh = stage.instruments.map((id) => byId.get(id)).filter((i): i is Instrument => i !== undefined && !seen.has(i.id));
    fresh.forEach((ins, idx) => {
      seen.add(ins.id);
      const isLast = idx === fresh.length - 1;
      const compare: Step = {
        key: `cmp:${stage.stage}`,
        segment: `i:${ins.id}`,
        segmentLabel: ins.nameKo,
        label: `${stage.stage}단계 비교 실험실 · ${stage.title}`,
        hint: '이 단계 악기들의 결과를 같은 행에서 좌우로 오가며 듣고, 헷갈리는 지점을 확인한다.',
        route: ['compare', String(stage.stage)],
      };
      cur.push(...instrumentSteps(ins, isLast ? [compare] : []));
    });
    if (fresh.length === 0) {
      cur.push({
        key: `cmp:${stage.stage}`,
        segment: `cmp:${stage.stage}`,
        segmentLabel: `${stage.stage}단계 비교`,
        label: `${stage.stage}단계 비교 실험실 · ${stage.title}`,
        hint: '이 단계 악기들의 결과를 나란히 듣고 차이를 확인한다.',
        route: ['compare', String(stage.stage)],
      });
    }
  }
  for (const ins of catalog.instruments) if (!seen.has(ins.id)) cur.push(...instrumentSteps(ins));
  paths.push({ id: 'curriculum', label: '커리큘럼 순 악기 정복', desc: '설계안의 비교 단계 순서로 악기를 하나씩 정복하고, 단계가 끝날 때마다 비교 실험실에 들른다.', steps: cur });

  // 2) Logic 패치 청취 — 설치된 패치만, 카테고리·폴더별 8개씩 묶음
  const hintOf = new Map<string, string>();
  for (const ins of catalog.instruments) for (const p of ins.logic.patches) if (!hintOf.has(p.path)) hintOf.set(p.path, p.hint);
  const logicSteps: Step[] = [];
  const installed = (logic?.patches ?? []).filter((p) => p.installed && RECOMMENDED_CATEGORIES.includes(p.category));
  installed.sort(
    (a, b) =>
      RECOMMENDED_CATEGORIES.indexOf(a.category) - RECOMMENDED_CATEGORIES.indexOf(b.category) ||
      a.folder.localeCompare(b.folder) ||
      a.name.localeCompare(b.name),
  );
  const counters = new Map<string, number>();
  for (const p of installed) {
    const group = `${p.category}/${p.folder}`;
    const n = counters.get(group) ?? 0;
    counters.set(group, n + 1);
    const chunk = Math.floor(n / PATCHES_PER_SEGMENT);
    logicSteps.push({
      key: `p:${p.path}`,
      segment: `p:${group}#${chunk}`,
      segmentLabel: `${p.category}${p.folder ? ` › ${p.folder.replace(/^z0\d /, '')}` : ''}`,
      label: `Logic · ${p.name}`,
      hint: hintOf.get(p.path) ?? '같은 MIDI로 들어 보고 느낌을 한 줄로 적는다. 이름만 보고 소리가 떠오르게 만드는 것이 목표다.',
      route: ['atlas', 'focus', p.path],
      patch: p.path,
      where: 'mac',
    });
  }
  paths.push({ id: 'logic', label: 'Logic 패치 청취', desc: '설치된 Logic 패치를 하나씩 듣고 느낌을 적는다. 라이브러리를 더 받고 다시 스캔하면 경로가 늘어난다.', steps: logicSteps });

  // 3) 실습 코스 — 의도부터 Logic 최종본까지. 프로젝트 하나가 묶음 하나다
  const courseSteps = (id: string, title: string): Step[] =>
    STAGES.map((st) => ({
      key: `pr:${id}:${st.id}`,
      segment: `pr:${id}`,
      segmentLabel: title,
      label: `${title} · ${st.title}`,
      hint: st.goal,
      route: ['project', id, st.id],
      project: { id, stage: st.id },
      where: st.where === 'any' ? undefined : st.where,
    }));
  paths.push({
    id: 'course:ensemble',
    label: '실습 · 앙상블 프로덕션',
    desc: '편성 8종을 의도 → Suno → Stem·MIDI → Logic 재구성 → 믹스 → 회고까지 끝까지 만든다.',
    steps: ENSEMBLES.flatMap((e) => courseSteps(ensembleProjectId(e.id), e.title)),
  });
  const soloOrder = [...new Set([...[...catalog.curriculum].sort((a, b) => a.stage - b.stage).flatMap((s) => s.instruments), ...catalog.instruments.map((i) => i.id)])]
    .map((id) => byId.get(id))
    .filter((i): i is Instrument => i !== undefined && isPitched(i));
  paths.push({
    id: 'course:solo',
    label: '실습 · 악기별 프로덕션',
    desc: '커리큘럼 순서로 악기 하나씩, 그 악기만으로 Suno 아이디어에서 Logic 최종본까지 만든다.',
    steps: soloOrder.flatMap((ins) => courseSteps(soloProjectId(ins.id), `${ins.nameKo} 솔로`)),
  });

  // 4) 양식 스터디 — 서양음악사 골조와 세계·동양의 소리. 단원 하나가 묶음 하나다
  const unitById = new Map(catalog.units.map((u) => [u.id, u]));
  const styleSteps = (region: 'west' | 'world'): Step[] =>
    catalog.lessons
      .filter((l) => unitById.get(l.unit)?.region === region)
      .map((l) => {
        const unit = unitById.get(l.unit);
        return {
          key: `st:${l.id}`,
          segment: `st:${l.unit}`,
          segmentLabel: unit?.title ?? l.unit,
          label: `${unit?.title ?? l.unit} · ${l.title}`,
          hint: '레퍼런스를 먼저 듣고 근거 문서를 읽은 뒤, 프롬프트로 생성해 같은 귀로 비교한다.',
          route: ['style', l.id],
        };
      });
  paths.push({
    id: 'style:west',
    label: '양식 스터디 · 서양음악사',
    desc: '중세 성가에서 영화음악까지, 소리와 악기의 속성을 깊이 쓴 거장의 양식을 시대순으로 재현하며 배운다.',
    steps: styleSteps('west'),
  });
  paths.push({
    id: 'style:world',
    label: '양식 스터디 · 세계와 동양의 소리',
    desc: '한국·일본·중국·인도에서 아프리카·라틴까지, 각 전통의 소리를 그 전통의 말로 배운다.',
    steps: styleSteps('world'),
  });

  // 5) 군별 정복 — 군 개요(음역 스펙트럼) 후 군 안의 악기를 차례로
  for (const fam of catalog.families) {
    const members = catalog.instruments.filter((i) => i.family === fam.id);
    const first = members[0];
    if (!first) continue;
    const intro: Step = {
      key: `fam:${fam.id}`,
      segment: `i:${first.id}`,
      segmentLabel: first.nameKo,
      label: `${fam.nameKo} 개요 · 음역 스펙트럼`,
      hint: '군 공통의 발음 원리를 읽고, 음역 스펙트럼에서 악기들이 음역을 어떻게 나누는지 본다.',
      route: ['family', fam.id],
    };
    paths.push({
      id: `family:${fam.id}`,
      label: `${fam.nameKo} 정복`,
      desc: `${fam.nameKo} ${members.length}종을 군 안에서 차례로 정복한다.`,
      steps: [intro, ...members.flatMap((m) => instrumentSteps(m))],
    });
  }
  return paths;
}

// ─────────────────────────────────────────────────────────────
// 완료 판정과 다음 영역 계산
// ─────────────────────────────────────────────────────────────

interface DoneContext {
  summary: (id: string) => InstrumentSummary | undefined;
  notes: Record<string, PatchNote>;
  /** 체크 항목이 없는 영역(개요·비교 실험실 등)의 마지막 완료 / 완료 취소 기록 */
  marks: Map<string, 'done' | 'reopen'>;
  /** 서버 반영 전에 다음 영역을 계산할 때 방금 끝낸 영역을 완료로 친다 */
  assume: Set<string>;
  /** 실습 코스 프로젝트별 단계 완료 */
  projects: Record<string, Record<string, boolean>>;
}

/**
 * 체크 항목이 있는 영역은 체크리스트가, Logic 패치 영역은 "들어 봤음"이 완료의 원천이다.
 * 그래서 체크를 풀면 ▶ 플레이어도 그 영역을 다시 할 일로 본다.
 */
export function isDone(step: Step, ctx: DoneContext): boolean {
  if (ctx.assume.has(step.key)) return true;
  if (step.check) return ctx.summary(step.check.instrument)?.checklist[step.check.item] === true;
  if (step.patch) return ctx.notes[step.patch]?.listened === true;
  if (step.project) return ctx.projects[step.project.id]?.[step.project.stage] === true;
  const mark = ctx.marks.get(step.key);
  if (mark) return mark === 'done';
  if (step.key.startsWith('i:') && step.key.endsWith(':overview')) {
    const id = step.key.split(':')[1] ?? '';
    return (ctx.summary(id)?.done ?? 0) > 0;
  }
  return false;
}

function firstUndone(path: PathDef, from: number, ctx: DoneContext): number {
  for (let i = Math.max(0, from); i < path.steps.length; i++) {
    const s = path.steps[i];
    if (s && !isDone(s, ctx)) return i;
  }
  return -1;
}

/** 화면에 보일 현재 위치: 저장된 위치를 그대로 쓴다(⏮로 돌아간 완료 영역도 다시 볼 수 있게).
 *  저장된 위치가 없으면 아직 안 한 첫 영역. */
export function currentIndex(path: PathDef, savedKey: string | undefined, ctx: DoneContext): number {
  const saved = savedKey ? path.steps.findIndex((s) => s.key === savedKey) : -1;
  return saved >= 0 ? saved : firstUndone(path, 0, ctx);
}

/** 경로를 넘어갈 때의 위치: 저장된 위치부터 아직 안 한 첫 영역. 뒤에 없으면 처음부터 다시(건너뛴 영역이 돌아온다). */
export function resolveIndex(path: PathDef, savedKey: string | undefined, ctx: DoneContext): number {
  const saved = savedKey ? path.steps.findIndex((s) => s.key === savedKey) : -1;
  const after = firstUndone(path, saved, ctx);
  return after >= 0 ? after : firstUndone(path, 0, ctx);
}

export interface Position {
  path: PathDef;
  index: number;
  step: Step;
}

interface Plan {
  state: JourneyState;
  position: Position | null;
}

/** 현재 영역을 끝낸 뒤(또는 건너뛴 뒤) 갈 곳. 묶음 경계를 넘으면 다음 활성 경로로 차례를 넘긴다. */
export function planNext(paths: PathDef[], state: JourneyState, pos: Position, ctx: DoneContext): Plan {
  const nextIdx = firstUndone(pos.path, pos.index + 1, ctx);
  // 뒤에 남은 영역이 없으면 위치를 비워 둔다 — 다음에 이 경로로 돌아오면 건너뛴 영역부터 다시 찾는다
  const cursors = { ...state.cursors, [pos.path.id]: nextIdx >= 0 ? (pos.path.steps[nextIdx]?.key ?? '') : '' };
  const sameSegment = nextIdx >= 0 && pos.path.steps[nextIdx]?.segment === pos.step.segment;
  const active = state.active.filter((id) => paths.some((p) => p.id === id));
  if (!sameSegment && active.length > 1) {
    const at = Math.max(0, active.indexOf(pos.path.id));
    for (let k = 1; k <= active.length; k++) {
      const candidate = paths.find((p) => p.id === active[(at + k) % active.length]);
      if (!candidate) continue;
      const idx = resolveIndex(candidate, cursors[candidate.id], ctx);
      const step = candidate.steps[idx];
      if (idx >= 0 && step) {
        return { state: { ...state, current: candidate.id, cursors: { ...cursors, [candidate.id]: step.key } }, position: { path: candidate, index: idx, step } };
      }
    }
  }
  const step = pos.path.steps[nextIdx];
  if (nextIdx >= 0 && step) return { state: { ...state, current: pos.path.id, cursors }, position: { path: pos.path, index: nextIdx, step } };
  return { state: { ...state, cursors }, position: null };
}

export function routeMatches(step: Step, parts: string[]): boolean {
  const [a = '', b = '', c = ''] = parts;
  const [ra = '', rb = '', rc = ''] = step.route;
  if (ra === 'quiz') return a === 'quiz';
  if (ra === 'i') return a === 'i' && b === rb && (c || 'overview') === rc;
  if (ra === 'atlas') return a === 'atlas' && b === 'focus' && c === rc;
  if (ra === 'project') return a === 'project' && b === rb && (c || 'intent') === rc;
  return a === ra && b === rb;
}

// ─────────────────────────────────────────────────────────────
// hook
// ─────────────────────────────────────────────────────────────

export const ACTION_LABEL: Record<JourneyAction, string> = {
  done: '완료',
  skip: '건너뜀',
  back: '뒤로',
  resume: '이어서 시작',
  jump: '여기로 이동',
  switch: '경로 전환',
  reopen: '완료 취소',
};

export function useJourney() {
  const store = useStore();
  const { catalog, logic, journey, setJourney, summary, refreshOverview, bumpLab, loadLogic } = store;
  const [busy, setBusy] = useState(false);
  const paths = useMemo(() => buildPaths(catalog, logic), [catalog, logic]);
  const byKey = useMemo(() => {
    const m = new Map<string, Step>();
    for (const p of paths) for (const s of p.steps) if (!m.has(s.key)) m.set(s.key, s);
    return m;
  }, [paths]);
  const state: JourneyState = journey ?? JourneyStateSchema.parse({});
  const history = journey?.history ?? [];
  const marks = useMemo(() => {
    const m = new Map<string, 'done' | 'reopen'>();
    for (const e of history) if (e.action === 'done' || e.action === 'reopen') m.set(e.key, e.action);
    return m;
  }, [history]);
  const ctx: DoneContext = { summary, notes: logic?.notes ?? {}, marks, assume: new Set(), projects: store.overview?.projects ?? {} };
  const assuming = (key: string): DoneContext => ({ ...ctx, assume: new Set([...ctx.assume, key]) });

  const pathById = (id: string | null) => paths.find((p) => p.id === id);
  const active = state.active.filter((id) => pathById(id));
  const currentPath = pathById(state.current) ?? pathById(active[0] ?? DEFAULT_ACTIVE_PATHS[0] ?? 'curriculum');

  let position: Position | null = null;
  if (currentPath) {
    const idx = currentIndex(currentPath, state.cursors[currentPath.id], ctx);
    const step = currentPath.steps[idx];
    if (idx >= 0 && step) position = { path: currentPath, index: idx, step };
  }
  if (!position) {
    for (const id of active) {
      const p = pathById(id);
      if (!p) continue;
      const idx = currentIndex(p, state.cursors[p.id], ctx);
      const step = p.steps[idx];
      if (idx >= 0 && step) {
        position = { path: p, index: idx, step };
        break;
      }
    }
  }

  const preview = position ? planNext(paths, { ...state, current: position.path.id }, position, assuming(position.step.key)).position : null;

  const commit = useCallback(
    async (u: JourneyUpdate, go: Step | null) => {
      setBusy(true);
      try {
        const saved = await api.updateJourney(u);
        setJourney(saved);
        if (u.effects?.checklist || u.effects?.projectStage) {
          refreshOverview();
          bumpLab();
        }
        if (u.effects?.patchListened || u.effects?.patchUnlistened) await loadLogic(true);
        if (go) navigate(go.route);
      } finally {
        setBusy(false);
      }
    },
    [setJourney, refreshOverview, bumpLab, loadLogic],
  );

  const base = (): JourneyState => ({ ...state, active: state.active.length > 0 ? state.active : DEFAULT_ACTIVE_PATHS });

  return {
    paths,
    byKey,
    state,
    history,
    position,
    preview,
    busy,
    ctx,
    /** 지금 영역으로 간다 (다른 화면에 있을 때) */
    resume: () => {
      if (!position) return;
      void commit(
        {
          state: { ...base(), current: position.path.id, cursors: { ...state.cursors, [position.path.id]: position.step.key } },
          event: { action: 'resume', path: position.path.id, key: position.step.key },
          label: `▶ 이어서 · ${position.step.label}`,
        },
        position.step,
      );
    },
    /** 지금 영역을 완료로 기록하고 다음 영역으로 */
    complete: () => {
      if (!position) return;
      const plan = planNext(paths, { ...base(), current: position.path.id }, position, assuming(position.step.key));
      void commit(
        {
          state: plan.state,
          event: { action: 'done', path: position.path.id, key: position.step.key },
          effects: {
            checklist: position.step.check,
            patchListened: position.step.patch,
            projectStage: position.step.project ? { ...position.step.project, done: true } : undefined,
          },
          label: `▶ 완료 · ${position.step.label}`,
        },
        plan.position?.step ?? null,
      );
    },
    /** 완료 표시 없이 다음 영역으로 */
    skip: () => {
      if (!position) return;
      const plan = planNext(paths, { ...base(), current: position.path.id }, position, assuming(position.step.key));
      void commit(
        { state: plan.state, event: { action: 'skip', path: position.path.id, key: position.step.key }, label: `▶ 건너뜀 · ${position.step.label}` },
        plan.position?.step ?? null,
      );
    },
    /** 같은 경로의 바로 앞 영역으로 */
    back: () => {
      if (!position || position.index === 0) return;
      const prev = position.path.steps[position.index - 1];
      if (!prev) return;
      void commit(
        {
          state: { ...base(), current: position.path.id, cursors: { ...state.cursors, [position.path.id]: prev.key } },
          event: { action: 'back', path: position.path.id, key: prev.key },
          label: `▶ 뒤로 · ${prev.label}`,
        },
        prev,
      );
    },
    /** 지금 보고 있는 악기부터 이어가기 */
    jumpToInstrument: (id: string) => {
      const order = [position?.path.id, ...active, 'curriculum'].filter((x): x is string => typeof x === 'string');
      const path = order.map((pid) => pathById(pid)).find((p) => p?.steps.some((s) => s.key.startsWith(`i:${id}:`)));
      if (!path) return;
      const steps = path.steps.map((s, i) => ({ s, i })).filter(({ s }) => s.key.startsWith(`i:${id}:`));
      const target = steps.find(({ s }) => !isDone(s, ctx)) ?? steps[0];
      if (!target) return;
      void commit(
        {
          state: { ...base(), current: path.id, cursors: { ...state.cursors, [path.id]: target.s.key } },
          event: { action: 'jump', path: path.id, key: target.s.key },
          label: `▶ 이동 · ${target.s.label}`,
        },
        target.s,
      );
    },
    /** 재생할 경로를 바꾼다 */
    switchPath: (id: string) => {
      const p = pathById(id);
      if (!p) return;
      const idx = resolveIndex(p, state.cursors[p.id], ctx);
      const step = p.steps[idx];
      if (!step) return;
      const nextActive = state.active.includes(id) ? state.active : [...state.active, id];
      void commit(
        { state: { ...base(), active: nextActive, current: id, cursors: { ...state.cursors, [id]: step.key } }, event: { action: 'switch', path: id, key: step.key }, label: `▶ 경로 전환 · ${p.label}` },
        step,
      );
    },
    /** ▶ 순회에 포함할 경로를 켜고 끈다 */
    toggleActive: (id: string) => {
      const on = state.active.includes(id);
      const nextActive = on ? state.active.filter((x) => x !== id) : [...state.active, id];
      if (nextActive.length === 0) return;
      void commit(
        { state: { ...base(), active: nextActive, current: on && state.current === id ? (nextActive[0] ?? null) : state.current }, label: `▶ 경로 ${on ? '끄기' : '켜기'} · ${pathById(id)?.label ?? id}` },
        null,
      );
    },
    /** 완료한 영역을 다시 할 일로 돌린다. 체크 항목·Logic 들어 봤음도 함께 푼다 */
    reopen: (key: string) => {
      const step = byKey.get(key);
      if (!step) return;
      const pathId = paths.find((p) => p.steps.some((s) => s.key === key) && state.active.includes(p.id))?.id ?? position?.path.id ?? 'curriculum';
      void commit(
        {
          state: base(),
          event: { action: 'reopen', path: pathId, key },
          effects: {
            checklist: step.check ? { ...step.check, done: false } : undefined,
            patchUnlistened: step.patch,
            projectStage: step.project ? { ...step.project, done: false } : undefined,
          },
          label: `완료 취소 · ${step.label}`,
        },
        null,
      );
    },
    /** 화면을 옮기지 않고 영역 하나를 완료로 기록한다 (양식 레슨 화면의 완료 버튼) */
    markDone: (key: string) => {
      const step = byKey.get(key);
      if (!step) return;
      const pathId = paths.find((p) => p.steps.some((s) => s.key === key) && state.active.includes(p.id))?.id ?? paths.find((p) => p.steps.some((s) => s.key === key))?.id ?? 'curriculum';
      void commit({ state: base(), event: { action: 'done', path: pathId, key }, label: `완료 · ${step.label}` }, null);
    },
    isDone: (step: Step) => isDone(step, ctx),
    progress: (p: PathDef) => ({ done: p.steps.filter((s) => isDone(s, ctx)).length, total: p.steps.length }),
  };
}

export type JourneyApi = ReturnType<typeof useJourney>;
export type { Journey };
