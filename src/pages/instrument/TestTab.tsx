import { useMemo, useState } from 'react';
import { MIDI_FOR_TEST, MIDI_KINDS } from '../../../shared/midi-kinds';
import { buildTestPrompt, registerBands, TESTS, type PromptOptions } from '../../../shared/prompts';
import type { LibFile, PromptItem, TestId } from '../../../shared/schema';
import { CopyBox, Section, Segmented } from '../../components/ui';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { midiUrl } from '../../lib/api';
import { useStore } from '../../lib/store';
import { replaceRoute } from '../../lib/router';
import { cx } from '../../lib/util';
import { api } from '../../lib/api';
import type { TabProps } from './InstrumentPage';
import { PromptControls, SunoSteps } from './PromptControls';

function itemsFor(test: TestId, tp: TabProps): PromptItem[] {
  if (test === 'articulation') return tp.ins.articulations;
  if (test === 'dynamics') return tp.ins.dynamics.techniques;
  if (test === 'role') return tp.ins.roles;
  return [];
}

export function TestTab(props: TabProps & { test: TestId }) {
  const { test, ins, data, refresh, prompt, setPrompt } = props;
  const { catalog } = useStore();
  const meta = TESTS.find((t) => t.id === test);
  const items = itemsFor(test, props);
  const [itemId, setItemId] = useState<string>(items[0]?.id ?? '');
  const [register, setRegister] = useState<PromptOptions['register']>('full');
  const [evaluating, setEvaluating] = useState<{ file?: string } | null>(null);

  const opts: PromptOptions = { ...prompt, register, itemId };
  const built = useMemo(() => buildTestPrompt(ins, catalog.instruments, test, opts), [ins, catalog.instruments, test, opts.bpm, opts.dry, opts.excludeConfusable, opts.register, opts.itemId]);
  const files = data.files.filter((f) => f.slot === test);
  const suno = files.filter((f) => f.source !== 'mine');
  const mine = files.filter((f) => f.source === 'mine');
  const gens = data.lab.generations.filter((g) => g.test === test);
  const midiKind = MIDI_FOR_TEST[test] ?? 'melody';
  const midiMeta = MIDI_KINDS.find((m) => m.id === midiKind);
  const selected = items.find((i) => i.id === itemId);
  const done = data.lab.checklist[test] === true;

  return (
    <div className="stack">
      <Section title={`${meta?.code} ${meta?.ko} · ${meta?.en}`} sub={meta?.goal}>
        <TestContext test={test} props={props} />
      </Section>

      <Section title="Suno 프롬프트" sub="Custom Mode · Instrumental">
        {test === 'register' && ins.midi.kind === 'pitched' && (
          <Segmented
            value={register}
            onChange={setRegister}
            options={[
              { id: 'full', label: `전체 ${ins.range.low}–${ins.range.high}` },
              ...registerBands(ins).map((b) => ({ id: b.id, label: `${b.id === 'low' ? '저음' : b.id === 'mid' ? '중음' : '고음'} ${b.label}` })),
            ]}
          />
        )}
        {items.length > 0 && (
          <div className="item-picker">
            {test === 'articulation' && (
              <button className={cx('pick', itemId === 'tour' && 'on')} onClick={() => setItemId('tour')}>
                <strong>전체 순회</strong>
                <span className="muted small">모든 주법을 하나씩 차례로</span>
              </button>
            )}
            {items.map((it) => (
              <button key={it.id} className={cx('pick', itemId === it.id && 'on')} onClick={() => setItemId(it.id)}>
                <strong>{it.name}</strong>
                {it.logic && <span className="badge ghost">Logic: {it.logic}</span>}
                <span className="muted small">{it.ko}</span>
              </button>
            ))}
          </div>
        )}
        {selected && <p className="callout">{selected.ko}</p>}
        <PromptControls value={prompt} onChange={setPrompt} />
        <CopyBox label="Style of Music" text={built.style} limit={1000} rows={5} />
        <CopyBox label="Exclude" text={built.exclude} rows={2} />
        <p className="muted small">위 문장은 실험용 프롬프트다. Suno가 템포, 독주, 주법 지시를 정확히 지킨다는 보장은 없으므로 결과를 반드시 귀로 검증한다.</p>
        <details>
          <summary>Suno에서 하는 순서</summary>
          <SunoSteps mode="custom" />
        </details>
      </Section>

      <Section
        title="MIDI로 통제된 비교"
        sub={midiMeta?.desc}
        actions={
          <a className="btn small" href={midiUrl(ins.id, midiKind, prompt.bpm)} download>
            {midiMeta?.ko} .mid 받기
          </a>
        }
      >
        <SunoSteps mode="midi" />
      </Section>

      <Section title="결과물" sub="Suno 결과와 내가 직접 녹음한 것을 나란히 놓고 비교한다.">
        <div className="grid-2">
          <div>
            <h4>Suno 결과</h4>
            <UploadZone ins={ins} slot={test} source="suno" onDone={refresh} label="Suno 다운로드 파일을 여기로" />
            <FileList ins={ins} files={suno} onChange={refresh} onEvaluate={(f: LibFile) => setEvaluating({ file: f.rel })} empty="다운로드한 결과가 없습니다." />
          </div>
          <div>
            <h4>내 녹음</h4>
            <UploadZone ins={ins} slot={test} source="mine" onDone={refresh} label="MIDI controller 녹음 bounce를 여기로" />
            <FileList ins={ins} files={mine} onChange={refresh} empty="같은 음형을 직접 연주해 녹음해 보세요." />
          </div>
        </div>
      </Section>

      <Section
        title="결과 저장 · 평가"
        sub="결과마다 Suno 링크나 파일을 남긴다. 받지 않은 결과도 링크로 남겨 두면 나중에 다시 듣고 점수를 매길 수 있다."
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
            ins={ins}
            test={test}
            style={built.style}
            exclude={built.exclude}
            files={files}
            initialFile={evaluating.file}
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
            await api.setChecklist(ins.id, test, e.target.checked);
            refresh();
          }}
        />
        <span>
          <strong>
            {meta?.code} {meta?.ko} 정복 완료
          </strong>
          <span className="muted small"> 합격 결과를 듣고, 소리만으로 특징을 설명할 수 있으면 체크한다.</span>
        </span>
      </label>
    </div>
  );
}

function TestContext({ test, props }: { test: TestId; props: TabProps }) {
  const { ins } = props;
  if (test === 'timbre') {
    return (
      <>
        <div className="chips">
          {ins.timbre.keywords.map((k) => (
            <span key={k} className="chip">
              {k}
            </span>
          ))}
        </div>
        <ul className="listen">
          {ins.listenFor.slice(0, 3).map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </>
    );
  }
  if (test === 'register') {
    return (
      <dl className="registers">
        {registerBands(ins).map((b) => (
          <div key={b.id}>
            <dt>
              {b.id === 'low' ? '저음역' : b.id === 'mid' ? '중음역' : '고음역'} <span className="muted small">{b.label}</span>
            </dt>
            <dd>{b.id === 'low' ? ins.timbre.low : b.id === 'mid' ? ins.timbre.mid : ins.timbre.high}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (test === 'articulation') {
    return <p className="muted">이 악기에는 {ins.articulations.length}가지 주법이 정리되어 있다. 하나씩 골라 생성하고, 같은 주법을 Logic Articulation Set으로도 들어 본다. 주법은 악기마다 다르게 설계되어 있어서 다른 악기와 같은 기준으로 평가하지 않는다.</p>;
  }
  if (test === 'dynamics') return <p>{ins.dynamics.overview}</p>;
  return (
    <p className="muted">
      편곡 안에서의 역할을 혼자 연주시키면 그 악기가 반주 속에서 무엇을 담당하는지 귀에 남는다. 역할을 고르고 생성한다. 코드 진행과 패턴을 직접 정해 같은 역할을 정확히 들어 보려면{' '}
      <button className="link" onClick={() => replaceRoute('i', ins.id, 'chords')}>
        코드 랩
      </button>
      으로 간다.
    </p>
  );
}
