import { useMemo, useState } from 'react';
import { MIDI_FOR_TEST, MIDI_KINDS } from '../../../shared/midi-kinds';
import { buildStudioPrompt, buildTestPrompt, registerBands, TESTS, type PromptOptions } from '../../../shared/prompts';
import type { LibFile, PromptItem, TestId } from '../../../shared/schema';
import { frameOptions, type FrameOption } from '../../../shared/styles';
import { NAME_POLICY } from '../../../shared/suno';
import { CopyBox, Section, Segmented } from '../../components/ui';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { ListenList } from '../../components/Listen';
import { midiUrl } from '../../lib/api';
import { useStore } from '../../lib/store';
import { href, navigate } from '../../lib/router';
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
  const frames = useMemo(() => frameOptions(ins, test, catalog.lessons), [ins, test, catalog.lessons]);
  // 거장 양식이 있으면 그 양식으로 시작한다. Suno 는 분리된 단음보다 완성된 소품에서 악기의 성격을 더 잘 드러낸다
  const [frameId, setFrameId] = useState<string>(frames[0]?.lesson.id ?? '');
  const frame = frames.find((f) => f.lesson.id === frameId);

  const opts: PromptOptions = { ...prompt, register, itemId, frame: frame?.lesson.frame ?? null };
  const built = useMemo(
    () => buildTestPrompt(ins, catalog.instruments, test, opts),
    [ins, catalog.instruments, test, opts.bpm, opts.dry, opts.excludeConfusable, opts.register, opts.itemId, opts.frame],
  );
  const studio = buildStudioPrompt(ins, test, opts);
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

      <Section
        title="거장 양식"
        sub="이 속성을 깊이 쓴 작곡가·연주자·전통의 양식으로 완성된 소품을 만들게 한다. 먼저 레퍼런스를 듣고, 같은 귀로 Suno 결과를 듣는다."
        actions={
          frame && (
            <a className="btn small" href={href('style', frame.lesson.id)}>
              레슨 열기
            </a>
          )
        }
      >
        <FramePicker frames={frames} value={frameId} onChange={setFrameId} />
        {frame && <FrameDetail option={frame} />}
      </Section>

      <Section title="Suno 프롬프트" sub="Create · Advanced · Instrumental">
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
        <CopyBox label="Styles" text={built.style} limit={1000} rows={5} ko={built.styleKo} />
        <CopyBox label="Exclude" text={built.exclude} rows={2} ko={built.excludeKo} />
        <p className="muted small">Suno 가 템포·독주·주법 지시를 정확히 지킨다는 보장은 없으므로 결과를 반드시 귀로 검증한다. 프롬프트에는 거장의 이름을 넣지 않는다. {NAME_POLICY}</p>
        <details>
          <summary>Suno 에서 하는 순서</summary>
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
        <CopyBox label="Studio Chat Bar" text={studio.en} rows={2} ko={studio.ko} />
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
            lesson={frame?.lesson.id ?? ''}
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

function FramePicker({ frames, value, onChange }: { frames: FrameOption[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="item-picker">
      {frames.map((f) => (
        <button key={f.lesson.id} className={cx('pick', value === f.lesson.id && 'on')} onClick={() => onChange(f.lesson.id)}>
          <strong>
            {f.showcase && <span className="badge pass">추천</span>} {f.lesson.title}
          </strong>
          <span className="muted small">
            {f.lesson.who} · {f.lesson.period}
          </span>
        </button>
      ))}
      <button className={cx('pick', value === '' && 'on')} onClick={() => onChange('')}>
        <strong>양식 없이 · 분리 실험</strong>
        <span className="muted small">단음·음계로 속성만 떼어 낸다. Suno 가 약한 방식이라 비교 기준선으로만 쓴다.</span>
      </button>
    </div>
  );
}

function FrameDetail({ option }: { option: FrameOption }) {
  const { lesson, showcase } = option;
  return (
    <div className="frame-detail">
      {showcase && <p className="callout ok">{showcase}</p>}
      <p className="small">{lesson.property}</p>
      <h4>먼저 들을 레퍼런스</h4>
      <ListenList items={lesson.listen.slice(0, 3)} />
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
      <button className="link" onClick={() => navigate(['i', ins.id, 'chords'])}>
        코드 랩
      </button>
      으로 간다.
    </p>
  );
}
