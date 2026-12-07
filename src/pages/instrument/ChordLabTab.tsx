import { useState } from 'react';
import { buildScorePrompt } from '../../../shared/prompts';
import { ScoreSchema, defaultScore, isPitched, scoreSummary } from '../../../shared/score';
import type { LibFile, SunoRoute } from '../../../shared/schema';
import { FileList, GenerationForm, GenerationLog, ROUTE_LABEL, UploadZone } from '../../components/lab';
import { ROUTE_OPTIONS, ScoreWorkbench, useScoreDraft, type Route } from '../../components/ScoreWorkbench';
import { Empty, Section } from '../../components/ui';
import { api } from '../../lib/api';
import { useWorkEnv } from '../../lib/env';
import { useStore } from '../../lib/store';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';

export function ChordLabTab(props: TabProps) {
  if (!isPitched(props.ins)) {
    return (
      <Section title="코드 랩">
        <Empty>음높이가 없는 악기라 코드 진행을 연주할 수 없다. 리듬은 음색에서 역할까지의 다섯 단계와 MIDI 템플릿에서 듣는다.</Empty>
      </Section>
    );
  }
  return <ChordLab {...props} />;
}

function ChordLab({ ins, data, refresh, prompt, setPrompt }: TabProps) {
  const { catalog } = useStore();
  const [env] = useWorkEnv();
  const { score, setScore, saveState } = useScoreDraft(
    ins.id,
    () => {
      const parsed = ScoreSchema.safeParse(data.lab.score);
      return parsed.success ? parsed.data : defaultScore(ins, prompt.bpm);
    },
    (s) => api.saveScore(ins.id, s),
  );
  const [route, setRoute] = useState<Route>(env === 'mobile' ? 'custom' : 'studio');
  const [evaluating, setEvaluating] = useState<null | { file?: string }>(null);
  const built = buildScorePrompt(score, catalog.instruments, prompt.excludeConfusable);

  const gens = data.lab.generations.filter((g) => g.test === 'chords');
  const files = data.files.filter((f) => f.slot === 'chords');
  const suno = files.filter((f) => f.source === 'suno');
  const mine = files.filter((f) => f.source === 'mine');
  const done = data.lab.checklist.chords === true;

  return (
    <div className="stack chordlab">
      <ScoreWorkbench
        score={score}
        setScore={setScore}
        saveState={saveState}
        anchor={ins}
        stem={ins.id}
        route={route}
        setRoute={setRoute}
        confusable={prompt.excludeConfusable}
        setConfusable={(v) => setPrompt({ ...prompt, excludeConfusable: v })}
      />

      <Section title="결과물" sub="Suno 결과와 같은 진행을 직접 연주한 녹음을 나란히 둔다.">
        <div className="grid-2">
          <div>
            <h4>Suno 결과</h4>
            <UploadZone ins={ins} slot="chords" source="suno" onDone={refresh} label="Suno 다운로드 파일을 여기로" />
            <FileList ins={ins} files={suno} onChange={refresh} onEvaluate={(f: LibFile) => setEvaluating({ file: f.rel })} empty="다운로드한 결과가 없습니다." />
          </div>
          <div>
            <h4>내 연주</h4>
            <UploadZone ins={ins} slot="chords" source="mine" onDone={refresh} label="같은 진행을 직접 연주한 bounce를 여기로" />
            <FileList ins={ins} files={mine} onChange={refresh} empty="같은 진행을 MIDI controller로 직접 연주해 보세요." />
          </div>
        </div>
      </Section>

      <Section
        title="결과 저장 · 코드 유지 평가"
        sub={<RouteStats gens={gens} />}
        actions={
          !evaluating && (
            <button className="btn small primary" onClick={() => setEvaluating({})}>
              ＋ 결과 저장
            </button>
          )
        }
      >
        {evaluating && (
          <GenerationForm
            key={`${route}-${evaluating.file ?? ''}`}
            ins={ins}
            test="chords"
            style={route === 'midi' ? built.simple : built.style}
            exclude={route === 'midi' ? '' : built.exclude}
            files={files}
            initialFile={evaluating.file}
            chords={{ route, lyrics: route === 'midi' ? '' : built.lyrics, chart: scoreSummary(score) }}
            onSaved={() => {
              setEvaluating(null);
              refresh();
            }}
            onCancel={() => setEvaluating(null)}
          />
        )}
        <GenerationLog ins={ins} generations={gens} files={data.files} onChange={refresh} />
      </Section>

      <label className={cx('conquer', done && 'on')}>
        <input
          type="checkbox"
          checked={done}
          onChange={async (e) => {
            await api.setChecklist(ins.id, 'chords', e.target.checked);
            refresh();
          }}
        />
        <span>
          <strong>코드 랩 정복 완료</strong>
          <span className="muted small"> 정한 진행이 지켜진 결과를 얻고, 이 악기가 그 진행에서 어떤 역할을 하는지 귀로 설명할 수 있으면 체크한다.</span>
        </span>
      </label>
    </div>
  );
}

function RouteStats({ gens }: { gens: { route: SunoRoute; chordHold: number }[] }) {
  const rows = ROUTE_OPTIONS.map((r) => {
    const rated = gens.filter((g) => g.route === r.id && g.chordHold > 0);
    const avg = rated.length > 0 ? rated.reduce((n, g) => n + g.chordHold, 0) / rated.length : null;
    return { r, n: rated.length, avg };
  }).filter((x) => x.n > 0);
  if (rows.length === 0) return <>결과마다 코드 유지 점수를 남기면 갈래별 평균이 여기에 쌓인다.</>;
  return (
    <>
      코드 유지 평균 —{' '}
      {rows.map((x, i) => (
        <span key={x.r.id}>
          {i > 0 && ' · '}
          {ROUTE_LABEL[x.r.id]} <strong>{x.avg?.toFixed(1)}</strong>/5 ({x.n}건)
        </span>
      ))}
    </>
  );
}
