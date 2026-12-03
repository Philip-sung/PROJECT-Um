import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fileUrl, type ProjectFile } from '../../shared/api';
import { STAGES, StageIdSchema, WHERE_LABEL, projectFromTemplate, stageOf, type Project, type StageDef, type StageId } from '../../shared/course';
import { PATTERNS, ScoreSchema, compile, keyLabel, scoreMidi, type Score } from '../../shared/score';
import { ScoreWorkbench, useScoreDraft, type Route } from '../components/ScoreWorkbench';
import { Empty, ProgressBar, Section } from '../components/ui';
import { api } from '../lib/api';
import { useWorkEnv } from '../lib/env';
import { href, navigate } from '../lib/router';
import { useStore } from '../lib/store';
import { downloadBlob } from '../lib/synth';
import { cx, fmtDateTime, fmtSize } from '../lib/util';

/** 뒤로가기로 돌아왔을 때 빈 화면 없이 바로 그리려고 프로젝트마다 마지막으로 읽은 상태를 둔다 (곧바로 새로 읽어 바꾼다) */
const projectCache = new Map<string, { project: Project; files: ProjectFile[] }>();

export function ProjectPage({ id, stage }: { id: string; stage: string }) {
  const store = useStore();
  const { catalog, settings, refreshOverview } = store;
  const [project, setProjectState] = useState<Project | null>(() => projectCache.get(id)?.project ?? null);
  const [files, setFiles] = useState<ProjectFile[]>(() => projectCache.get(id)?.files ?? []);
  const setProject = useCallback(
    (p: Project) => {
      projectCache.set(id, { project: p, files: projectCache.get(id)?.files ?? [] });
      setProjectState(p);
    },
    [id],
  );
  const [error, setError] = useState('');
  const [epoch, setEpoch] = useState(0);

  const load = useCallback(async () => {
    try {
      const r = await api.project(id);
      if (r.project) {
        projectCache.set(id, { project: r.project, files: r.files });
        setProjectState(r.project);
        setFiles(r.files);
        return;
      }
      // 처음 여는 코스는 템플릿으로 만든다. 악기별은 그 악기 코드 랩의 진행을 이어받는다
      const lookup = (x: string) => catalog.instruments.find((i) => i.id === x);
      let existing: Score | undefined;
      if (id.startsWith('solo-')) {
        const lab = await api.instrument(id.slice('solo-'.length)).catch(() => null);
        const parsed = ScoreSchema.safeParse(lab?.lab.score);
        if (parsed.success) existing = parsed.data;
      }
      const fresh = projectFromTemplate(id, lookup, settings.defaultBpm, existing);
      if (!fresh) {
        setError(`알 수 없는 실습 코스: ${id}`);
        return;
      }
      setProject(await api.createProject(fresh));
      setFiles([]);
      refreshOverview();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, [id, catalog.instruments, settings.defaultBpm, refreshOverview, setProject]);

  useEffect(() => {
    void load();
  }, [load]);
  // 되돌리기·복원 뒤에는 새로 읽고 작업 화면을 새로 그린다
  useEffect(() => {
    if (store.historyVersion > 0) void load().then(() => setEpoch((e) => e + 1));
  }, [store.historyVersion, load]);

  if (error) return <div className="page error">{error}</div>;
  if (!project) return <div className="page muted">불러오는 중…</div>;
  const parsedStage = StageIdSchema.safeParse(stage);
  return <ProjectWorkspace key={epoch} project={project} files={files} stage={parsedStage.success ? parsedStage.data : 'intent'} reload={load} setProject={setProject} />;
}

function ProjectWorkspace({
  project,
  files,
  stage,
  reload,
  setProject,
}: {
  project: Project;
  files: ProjectFile[];
  stage: StageId;
  reload: () => Promise<void>;
  setProject: (p: Project) => void;
}) {
  const { catalog, refreshOverview } = useStore();
  const [env] = useWorkEnv();
  const lookup = useMemo(() => {
    const byId = new Map(catalog.instruments.map((i) => [i.id, i]));
    return (x: string) => byId.get(x);
  }, [catalog]);
  const anchor = project.kind === 'solo' ? lookup(project.template) : undefined;
  const { score, setScore, saveState } = useScoreDraft(`project:${project.id}`, () => project.score, (s) => api.saveProjectScore(project.id, s));
  const [route, setRoute] = useState<Route>(env === 'mobile' ? 'custom' : 'studio');
  const [confusable, setConfusable] = useState(true);
  const def = STAGES.find((s) => s.id === stage);
  if (!def) return null;
  const doneCount = STAGES.filter((s) => stageOf(project, s.id).done).length;

  const saveStage = async (patch: { done?: boolean; note?: string; links?: string[] }) => {
    setProject(await api.saveProjectStage(project.id, stage, patch));
    if (patch.done !== undefined) refreshOverview();
  };
  const downloadAnswerMidi = () => {
    const compiled = compile(score, lookup);
    const bytes = scoreMidi(score, compiled, lookup);
    downloadBlob(new Blob([bytes.slice()], { type: 'audio/midi' }), `${project.id}-${score.key.tonic}${score.key.mode === 'minor' ? 'm' : ''}-${score.bpm}bpm-answer.mid`);
  };
  const stageFiles = files.filter((f) => f.stage === stage);
  const parts = score.parts.filter((p) => !p.muted);

  return (
    <div className="page project">
      <nav className="crumbs">
        <a href={href('courses')}>실습 코스</a> › {project.title}
      </nav>
      <header className="fam-hero">
        <h1>
          {project.title} <span className="badge ghost">{project.kind === 'solo' ? '악기별' : '앙상블'}</span>
        </h1>
        <p className="lead">
          {keyLabel(score)} · {score.bpm} BPM · {score.meter} ·{' '}
          {parts.map((p, i) => (
            <span key={p.id}>
              {i > 0 && ' · '}
              <a href={href('i', p.instrument)}>{lookup(p.instrument)?.nameKo ?? p.instrument}</a> {PATTERNS.find((x) => x.id === p.pattern)?.ko}
            </span>
          ))}
        </p>
        <ProgressBar done={doneCount} total={STAGES.length} label={`${doneCount}/${STAGES.length} 단계`} />
      </header>

      <div className="tabs stage-tabs" role="tablist">
        {STAGES.map((s, i) => {
          const done = stageOf(project, s.id).done;
          return (
            <button key={s.id} role="tab" aria-selected={s.id === stage} className={cx('tab', s.id === stage && 'on', done && 'done')} onClick={() => navigate(['project', project.id, s.id])}>
              {done ? '✓ ' : `${i + 1}. `}
              {s.title}
              {s.where !== 'any' && <span className="where-tag">{WHERE_LABEL[s.where]}</span>}
            </button>
          );
        })}
      </div>

      <div className="stack">
        <Section title={`${STAGES.indexOf(def) + 1}. ${def.title}`} sub={def.goal}>
          {env === 'mobile' && def.where !== 'any' && (
            <p className="callout warn">{def.where === 'mac' ? 'Mac 의 Logic Pro 에서 하는 단계다.' : 'PC(Windows 또는 Mac)의 Suno 웹·Studio 에서 하는 단계다.'} 휴대폰에서는 안내를 미리 읽어 두고, ▶ 로 넘겨 두면 경로 끝에서 다시 돌아온다.</p>
          )}
          <StageGuide def={def} project={project} score={score} onAnswerMidi={downloadAnswerMidi} />
        </Section>

        {stage === 'intent' && (
          <>
            <IntentNote project={project} onSaved={setProject} />
            <ScoreWorkbench
              score={score}
              setScore={setScore}
              saveState={saveState}
              anchor={anchor}
              stem={project.id}
              route={route}
              setRoute={setRoute}
              confusable={confusable}
              setConfusable={setConfusable}
              show={['editor']}
            />
          </>
        )}
        {stage === 'generate' && (
          <ScoreWorkbench
            score={score}
            setScore={setScore}
            saveState={saveState}
            anchor={anchor}
            stem={project.id}
            route={route}
            setRoute={setRoute}
            confusable={confusable}
            setConfusable={setConfusable}
            show={['suno']}
          />
        )}
        {stage === 'rebuild' && <LogicPatches parts={parts.map((p) => ({ id: p.id, instrument: p.instrument, pattern: p.pattern }))} />}
        {stage === 'review' && <ReviewAB project={project} files={files} />}

        {stage === 'generate' && <TakeLinks links={stageOf(project, stage).links} onChange={(links) => void saveStage({ links })} />}
        {stage !== 'intent' && (
          <Section title="이 단계의 파일" sub={FILE_HINT[stage]}>
            <ProjectUpload projectId={project.id} stage={stage} onDone={reload} />
            <ProjectFiles projectId={project.id} files={stageFiles} onChange={reload} />
          </Section>
        )}

        <StageFooter key={stage} stage={stage} project={project} onSave={saveStage} />
      </div>
    </div>
  );
}

const FILE_HINT: Record<StageId, string> = {
  intent: '',
  generate: '고른 테이크만 파일로 받아 올린다 (Premier 월 60곡). 나머지는 위 링크로 남긴다.',
  extract: '스템 WAV 와 Get MIDI 로 뽑은 .mid 를 올린다. 파일 이름에 파트 이름을 넣어 두면 나중에 찾기 쉽다.',
  rebuild: 'Logic 에서 파트별로 내보낸 오디오(File › Export › All Tracks as Audio Files)를 올린다.',
  mix: '최종 바운스 WAV 를 올린다. 회고 단계에서 Suno 테이크와 나란히 듣는다.',
  review: '회고에 쓸 메모·캡처가 있으면 올린다.',
};

function StageGuide({ def, project, score, onAnswerMidi }: { def: StageDef; project: Project; score: Score; onAnswerMidi: () => void }) {
  const [env] = useWorkEnv();
  const ensemble = project.kind === 'ensemble';
  if (def.id === 'intent') {
    return (
      <ol className="steps">
        <li>아래 의도 메모에 한 줄씩 적는다: 어떤 장면의 음악인지, 파트마다 무엇을 맡는지, 들어야 할 포인트.</li>
        <li>작업대에서 조 · BPM · 코드 차트 · 편성(패턴·옥타브)을 정하고 ▶ 로 들어 본다. 마디를 누르면 거기부터 듣는다.</li>
        <li>여기서 정한 진행이 이 프로젝트의 정답지다. Suno 프롬프트, 정답 MIDI, Logic 재구성 모두 이 진행에서 나온다.</li>
      </ol>
    );
  }
  if (def.id === 'generate') {
    return (
      <ol className="steps">
        <li>
          {env === 'mobile'
            ? '휴대폰에서는 텍스트 → Advanced 갈래로 Suno 앱(Custom)에서 생성한다. Studio · MIDI 갈래는 PC 에서 한다.'
            : 'PC 라면 MIDI → Studio 갈래가 음표를 가장 정확히 따른다. 빠르게 아이디어만 볼 때는 텍스트 → Advanced 갈래를 쓴다.'}
        </li>
        <li>2~4번 생성해 듣고, 의도에 가장 가까운 테이크 하나를 고른다. 듣기만 하면 다운로드 한도를 쓰지 않는다.</li>
        <li>후보의 Suno 링크는 모두 아래 "테이크 링크"에 남기고, 고른 테이크만 파일로 받아 올린다.</li>
      </ol>
    );
  }
  if (def.id === 'extract') {
    return (
      <>
        <ol className="steps">
          <li>PC 브라우저(화면 폭 768px 이상)에서 Suno Studio 를 열고, 고른 테이크를 프로젝트에 클립으로 올린다.</li>
          <li>Stems 패널에서 스템을 추출한다. {ensemble ? '편성의 파트마다' : '이 악기의'} 스템을 확인한다.</li>
          <li>스템을 골라 Get MIDI 를 누른다(10 크레딧). 파트마다 .mid 가 나온다. 스템 오디오는 클립 우클릭 → Download .WAV, 전체는 Export → Multitrack.</li>
          <li>Premier 는 Studio 안에서 받는 파일을 월 다운로드 한도에 세지 않는다.</li>
          <li>
            정답 MIDI 도 받아 둔다:{' '}
            <button className="btn small" onClick={onAnswerMidi}>
              정답 .mid 받기
            </button>{' '}
            Suno 가 뽑은 MIDI 와 비교해 어디가 달라졌는지가 이 단계의 학습 포인트다.
          </li>
        </ol>
      </>
    );
  }
  if (def.id === 'rebuild') {
    return (
      <ol className="steps">
        <li>
          Logic Pro 새 프로젝트: 템포 {score.bpm}, 박자 {score.meter}, 조 {keyLabel(score)}. 정답 MIDI 를 끌어다 놓으면 파트마다 소프트웨어 악기 트랙이 생긴다{' '}
          <button className="btn small" onClick={onAnswerMidi}>
            정답 .mid 받기
          </button>
        </li>
        <li>Suno 스템 WAV 는 오디오 트랙으로 깔고 볼륨을 낮춰 참고용으로 둔다. Get MIDI 로 뽑은 .mid 는 정답 MIDI 옆 트랙에 놓고, Suno 가 바꾼 리듬·보이싱 중 좋은 것만 옮겨 온다.</li>
        <li>파트마다 아래 추천 Logic 패치를 골라 바꿔 가며 듣는다. Articulation Set 이 있는 패치는 주법도 맞춘다.</li>
        <li>Logic 12 이상이면 정답 MIDI 영역을 골라 Chord ID 로 코드 트랙을 채운다. 비어 있는 역할(베이스·건반 등)은 Session Player 가 그 코드 트랙을 따라 치게 할 수 있다. Session Players · Stem Splitter 는 Apple silicon Mac 에서만 된다.</li>
        <li>{ensemble ? '모든 파트를' : '이 악기 파트를'} 고친 뒤 File › Export › All Tracks as Audio Files 로 파트별 오디오를 내보내 아래에 올린다.</li>
      </ol>
    );
  }
  if (def.id === 'mix') {
    return (
      <ol className="steps">
        <li>밸런스: 선율을 가운데 앞에, 화성 파트는 좌우로 벌리고, 베이스는 가운데 둔다.</li>
        <li>EQ: 파트끼리 겹치는 대역을 정리한다. 베이스가 아닌 파트는 저역을 깎아 베이스 자리를 비운다.</li>
        <li>공간: 리버브 버스 하나에 모든 파트를 보내 같은 방에서 연주하는 소리로 묶는다.</li>
        <li>마스터링: Mastering Assistant 로 시작해 스트리밍 기준 약 -14 LUFS 를 맞춘다.</li>
        <li>File › Bounce › Project or Section 으로 24-bit / 48kHz WAV 를 내보내 아래에 올린다.</li>
      </ol>
    );
  }
  return (
    <ol className="steps">
      <li>아래에서 Suno 테이크와 Logic 최종본을 번갈아 듣는다. 휴대폰 이어폰으로도 들어 본다.</li>
      <li>메모로 남긴다: 의도대로 됐는가, Suno 가 바꾼 것 중 살린 것, 파트마다 고른 Logic 패치와 이유, 다음 프로젝트에서 바꿀 것.</li>
      <li>{project.kind === 'solo' ? '이 악기의 코드 랩 · Logic 패치 탭의 메모와 함께 보면 악기 하나가 처음부터 결과물까지 정리된다.' : '편성의 악기 페이지로 가서 이 앙상블에서 들은 점을 노트에 옮겨 둔다.'}</li>
    </ol>
  );
}

function IntentNote({ project, onSaved }: { project: Project; onSaved: (p: Project) => void }) {
  const [text, setText] = useState(project.intent);
  const [saved, setSaved] = useState(true);
  return (
    <Section title="의도 메모" sub="장면 · 역할 · 들을 포인트. 입력칸에서 벗어나면 저장된다.">
      <textarea
        rows={4}
        value={text}
        placeholder={'예) 비 오는 밤 창가. 바이올린이 선율, 기타는 분산화음으로 바닥을 깐다.\n들을 점: Db 에서 Ab 로 갈 때 기타 보이싱이 얼마나 부드러운가.'}
        onChange={(e) => {
          setText(e.target.value);
          setSaved(false);
        }}
        onBlur={async () => {
          if (saved) return;
          onSaved(await api.saveProjectIntent(project.id, text));
          setSaved(true);
        }}
      />
      {!saved && <span className="muted small">저장 대기 — 입력칸 밖을 누르면 저장된다</span>}
    </Section>
  );
}

function TakeLinks({ links, onChange }: { links: string[]; onChange: (links: string[]) => void }) {
  const [draft, setDraft] = useState('');
  return (
    <Section title="테이크 링크" sub="생성한 후보의 Suno 링크를 모두 남긴다. 앱에서는 곡의 공유 → 링크 복사.">
      <div className="row gap wrap">
        <input value={draft} placeholder="https://suno.com/song/…" onChange={(e) => setDraft(e.target.value)} style={{ flex: '1 1 14rem' }} />
        <button
          className="btn small primary"
          disabled={draft.trim().length === 0}
          onClick={() => {
            onChange([...links, draft.trim()]);
            setDraft('');
          }}
        >
          추가
        </button>
      </div>
      {links.length === 0 ? (
        <Empty>아직 링크가 없다.</Empty>
      ) : (
        <ol className="take-links">
          {links.map((l, i) => (
            <li key={`${l}-${i}`}>
              <a href={l} target="_blank" rel="noreferrer">
                테이크 {i + 1} ↗
              </a>
              <span className="muted small take-url">{l}</span>
              <button className="btn small ghost danger" onClick={() => onChange(links.filter((_, k) => k !== i))}>
                ✕
              </button>
            </li>
          ))}
        </ol>
      )}
    </Section>
  );
}

function LogicPatches({ parts }: { parts: { id: string; instrument: string; pattern: string }[] }) {
  const { instrument, logic, loadLogic } = useStore();
  useEffect(() => {
    void loadLogic().catch(() => undefined);
  }, [loadLogic]);
  return (
    <Section title="파트별 추천 Logic 패치" sub="카탈로그가 악기마다 고른 패치다. 설치 여부와 Logic 아틀라스에 남긴 느낌 메모를 함께 보여 준다.">
      <div className="patch-picks">
        {parts.map((p) => {
          const ins = instrument(p.instrument);
          if (!ins) return null;
          return (
            <div key={p.id} className="patch-pick">
              <strong>
                <a href={href('i', ins.id, 'logic')}>{ins.nameKo}</a> <span className="muted small">{PATTERNS.find((x) => x.id === p.pattern)?.ko}</span>
              </strong>
              {ins.logic.patches.length === 0 ? (
                <span className="muted small">추천 패치가 없다. Logic 라이브러리에서 비슷한 음색을 고른다.</span>
              ) : (
                <ul className="plain small">
                  {ins.logic.patches.map((lp) => {
                    const view = logic?.patches.find((x) => x.path === lp.path);
                    const note = logic?.notes[lp.path];
                    return (
                      <li key={lp.path}>
                        <code>{lp.path}</code> {view && <span className={cx('badge', view.installed ? 'pass' : 'warn')}>{view.installed ? '설치됨' : '미설치'}</span>}
                        <div className="muted">{lp.hint}</div>
                        {note?.feel && <div>내 메모: {note.feel}</div>}
                      </li>
                    );
                  })}
                </ul>
              )}
              {ins.logic.tips && <p className="muted small">{ins.logic.tips}</p>}
            </div>
          );
        })}
      </div>
    </Section>
  );
}

function ReviewAB({ project, files }: { project: Project; files: ProjectFile[] }) {
  const audio = (stage: StageId) => files.filter((f) => f.stage === stage && f.kind === 'audio');
  const col = (title: string, list: ProjectFile[], empty: string) => (
    <div>
      <h4>{title}</h4>
      {list.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        list.map((f) => (
          <div key={f.rel} className="ab-item">
            <span className="small">{f.name}</span>
            <audio controls preload="none" src={fileUrl('projects', project.id, f.rel)} />
          </div>
        ))
      )}
    </div>
  );
  return (
    <Section title="A/B 듣기" sub="같은 진행이 Suno 와 Logic 에서 어떻게 달라졌는지 나란히 듣는다.">
      <div className="grid-2">
        {col('Suno 테이크', audio('generate'), 'Suno 생성 단계에 테이크 파일을 올리면 여기 나온다.')}
        {col('Logic 최종본', audio('mix').length > 0 ? audio('mix') : audio('rebuild'), '믹스 단계에 최종 바운스를 올리면 여기 나온다.')}
      </div>
    </Section>
  );
}

function StageFooter({ stage, project, onSave }: { stage: StageId; project: Project; onSave: (patch: { done?: boolean; note?: string }) => Promise<void> }) {
  const st = stageOf(project, stage);
  const [note, setNote] = useState(st.note);
  const dirty = useRef(false);
  return (
    <>
      <Section title="단계 메모" sub="들은 것, 막힌 곳, 다음에 바꿀 것. 입력칸에서 벗어나면 저장된다.">
        <textarea
          rows={3}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            dirty.current = true;
          }}
          onBlur={() => {
            if (!dirty.current) return;
            dirty.current = false;
            void onSave({ note });
          }}
        />
      </Section>
      <label className={cx('conquer', st.done && 'on')}>
        <input type="checkbox" checked={st.done} onChange={(e) => void onSave({ done: e.target.checked })} />
        <span>
          <strong>이 단계 완료</strong>
          <span className="muted small"> ▶ 플레이어의 실습 경로도 이 표시를 따른다. 풀면 다시 할 일로 돌아간다.</span>
        </span>
      </label>
    </>
  );
}

function ProjectUpload({ projectId, stage, onDone }: { projectId: string; stage: StageId; onDone: () => Promise<void> }) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const send = async (list: File[]) => {
    if (list.length === 0) return;
    setBusy(true);
    setMsg('');
    try {
      const r = await api.uploadProject(projectId, stage, list);
      setMsg(`${r.saved.length}개 저장됨`);
      await onDone();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '업로드 실패');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div
      className={cx('dropzone', over && 'over')}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void send([...e.dataTransfer.files]);
      }}
      onClick={() => input.current?.click()}
      role="button"
      tabIndex={0}
    >
      <input ref={input} type="file" multiple hidden onChange={(e) => void send([...(e.currentTarget.files ?? [])])} />
      <strong>{busy ? '올리는 중…' : '파일을 끌어다 놓거나 눌러서 고르기'}</strong>
      <span className="muted small">library/projects/{projectId}/{stage}/</span>
      {msg && <span className="small accent">{msg}</span>}
    </div>
  );
}

function ProjectFiles({ projectId, files, onChange }: { projectId: string; files: ProjectFile[]; onChange: () => Promise<void> }) {
  if (files.length === 0) return <Empty>아직 파일이 없다.</Empty>;
  return (
    <ul className="files">
      {files.map((f) => {
        const url = fileUrl('projects', projectId, f.rel);
        return (
          <li key={f.rel} className="file">
            <div className="file-head">
              <span className="badge ghost">{f.kind === 'midi' ? 'MIDI' : f.kind === 'audio' ? '오디오' : '자료'}</span>
              <a className="file-name" href={url} target="_blank" rel="noreferrer" download={f.kind === 'midi' ? f.name : undefined}>
                {f.name}
              </a>
              <span className="muted small">
                {fmtDateTime(f.mtime)} · {fmtSize(f.size)}
              </span>
              <span className="file-actions">
                <button
                  className="btn small ghost danger"
                  onClick={async () => {
                    if (!window.confirm(`${f.name} 을(를) library/.trash 로 옮길까요? 되돌리기로 되살릴 수 있습니다.`)) return;
                    await api.trashProjectFile(projectId, f.rel);
                    await onChange();
                  }}
                >
                  삭제
                </button>
              </span>
            </div>
            {f.kind === 'audio' && <audio controls preload="none" src={url} />}
          </li>
        );
      })}
    </ul>
  );
}

