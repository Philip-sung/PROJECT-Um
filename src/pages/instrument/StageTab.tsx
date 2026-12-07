import { marked } from 'marked';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { MIDI_FOR_TEST, MIDI_KINDS } from '../../../shared/midi-kinds';
import { buildExclude, buildSoundsPrompt, buildStudioPrompt, buildTestPrompt, excludeGloss, LOOP_KEYS, registerBands, TESTS, type PromptOptions } from '../../../shared/prompts';
import { TEST_IDS, type Instrument, type LibFile, type TestId } from '../../../shared/schema';
import type { StageExample, StyleLesson } from '../../../shared/styles';
import { NAME_POLICY, type SunoMode } from '../../../shared/suno';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { VideoList } from '../../components/Listen';
import { RangeKeyboard } from '../../components/Range';
import { ModeBadge, ModeSteps, StudySettings } from '../../components/SunoGuide';
import { CopyBox, Section } from '../../components/ui';
import { api, midiUrl } from '../../lib/api';
import { navigate } from '../../lib/router';
import { baselineSpecs, pageIndex, STAGE_KO, stagePages, type BaselineSpec, type StagePage } from '../../lib/stages';
import { useStore } from '../../lib/store';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';
import { PromptControls } from './PromptControls';

// ─────────────────────────────────────────────────────────────
// 다섯 단계(음색, 음역, 주법, 강약, 역할)의 한 화면.
// 단계 하나를 n.1, n.2 … 의 페이지로 나누고 이전과 다음으로만 넘긴다.
// 페이지마다 지금 위치와 그 페이지에서 할 일을 먼저 보이고, Suno 순서는 붙여 넣을 원문 바로 아래에 둔다.
// ─────────────────────────────────────────────────────────────

interface CardPrompt {
  key: string;
  title: string;
  note?: ReactNode;
  mode: SunoMode;
  label: string;
  style: string;
  ko: string;
  /** Advanced 프롬프트의 Exclude. 이 프롬프트만 쓰는 Exclude 가 없으면 공통 Exclude */
  exclude: string;
  /** Sounds 화면에서 원문 말고 칸으로 넣는 값 */
  fields?: { type: string; bpm?: number; key?: string };
  lesson?: string;
}

const REGISTER_KO: Record<'low' | 'mid' | 'high', string> = { low: '저음', mid: '중음', high: '고음' };

export interface NextTab {
  id: string;
  label: string;
}

export function StageTab(props: TabProps & { test: TestId; tab: string; sub: string; nextTab?: NextTab }) {
  const { test, tab, sub, nextTab, ins, data, refresh, prompt, setPrompt } = props;
  const { catalog } = useStore();
  const meta = TESTS.find((t) => t.id === test);
  const number = TEST_IDS.indexOf(test) + 1;
  const pitched = ins.midi.kind === 'pitched';
  const [key, setKey] = useState<string>('C major');
  const [saving, setSaving] = useState<string | null>(null);
  const [evaluating, setEvaluating] = useState<{ file?: string } | null>(null);

  const pages = useMemo(() => stagePages(ins, test, catalog.lessons), [ins, test, catalog.lessons]);
  const at = pageIndex(sub, pages.length);
  const page = pages[at] ?? pages[0];
  const go = (i: number) => navigate(['i', ins.id, tab, String(i + 1)]);

  const base: PromptOptions = { ...prompt, register: 'full', itemId: '', frame: null };
  const shared = buildExclude(ins, catalog.instruments, prompt.excludeConfusable);
  const sharedKo = excludeGloss(shared, catalog.instruments);
  const specs = baselineSpecs(test, ins);
  const sounds = specs.some((s) => s.kind === 'oneshot' || s.kind === 'loop');

  const baselineCard = (s: BaselineSpec): CardPrompt => {
    if (s.kind === 'oneshot' || s.kind === 'loop') {
      const p = buildSoundsPrompt(ins, s.kind === 'loop' ? 'loop' : 'oneShot', { bpm: prompt.bpm, register: s.kind === 'loop' ? 'mid' : s.band, key });
      const band = s.kind === 'oneshot' ? registerBands(ins).find((b) => b.id === s.band) : undefined;
      return {
        key: s.kind === 'loop' ? 'loop' : `oneshot:${s.band}`,
        title: s.kind === 'loop' ? '4마디 반주 루프' : !pitched ? '드문드문 친 15초 독주' : `${REGISTER_KO[s.band]}역(${band?.label ?? ''})의 15초 독주`,
        note: s.kind === 'loop' ? '반주 음형을 끊김 없이 반복시켜, 이 악기가 리듬과 화성을 받치는 방식을 듣는다.' : undefined,
        mode: s.kind === 'loop' ? 'loop' : 'oneshot',
        label: s.kind === 'loop' ? 'Loop 프롬프트' : 'One Shot 프롬프트',
        style: p.text,
        ko: p.ko,
        exclude: '',
        fields: { type: p.type, bpm: p.bpm, key: p.key },
      };
    }
    const item = s.kind === 'item' ? s.item : undefined;
    const built = buildTestPrompt(ins, catalog.instruments, test, { ...base, itemId: item?.id ?? '' });
    return {
      key: item ? `item:${item.id}` : 'sweep',
      title: item ? item.name : pitched ? `음역 전체 ${ins.range.low}–${ins.range.high}` : '가장 낮은 소리에서 가장 높은 소리까지',
      note: item && (
        <>
          {item.logic && <span className="badge ghost">Logic: {item.logic}</span>} {item.ko}
        </>
      ),
      mode: 'custom',
      label: 'Styles',
      style: built.style,
      ko: built.styleKo,
      exclude: shared,
    };
  };

  const exampleCard = (e: StageExample): CardPrompt | null => {
    if (e.kind === 'prompt' && e.prompt) {
      return { key: e.key, title: 'Suno 프롬프트', mode: 'custom', label: 'Styles', style: e.prompt.style, ko: e.prompt.ko ?? '', exclude: e.prompt.exclude ?? shared };
    }
    if (e.kind === 'lesson' && e.frame) {
      const built = buildTestPrompt(ins, catalog.instruments, test, { ...base, frame: e.frame });
      return { key: e.key, title: '이 양식으로 만들기', mode: 'custom', label: 'Styles', style: built.style, ko: built.styleKo, exclude: shared, lesson: e.lesson?.id };
    }
    return null;
  };

  const files = data.files.filter((f) => f.slot === test);
  const card = (c: CardPrompt, showExclude: boolean) => (
    <PromptCard
      key={c.key}
      card={c}
      showExclude={showExclude}
      open={saving === c.key}
      onToggle={() => setSaving(saving === c.key ? null : c.key)}
      form={
        <GenerationForm
          ins={ins}
          test={test}
          style={c.style}
          exclude={c.exclude}
          files={files}
          lesson={c.lesson ?? ''}
          onSaved={() => {
            setSaving(null);
            refresh();
          }}
          onCancel={() => setSaving(null)}
        />
      }
    />
  );

  const settingsLine = (
    <p className="small muted settings-line">
      지금 설정: {prompt.bpm} BPM, {prompt.dry ? '건조한 녹음' : '방 울림을 살린 녹음'}, 헷갈리는 악기 Exclude {prompt.excludeConfusable ? '켬' : '끔'}
      {sounds && pitched ? `, Sounds Key ${key}` : ''}. 바꾸려면 만들기 준비 페이지({number}.2)로 돌아간다.
    </p>
  );

  const title = `${number}.${at + 1} ${page?.title ?? ''}`;
  const body = ((p: StagePage | undefined): ReactNode => {
    if (!p) return null;
    switch (p.kind) {
      case 'know':
        return (
          <Section title={title} sub={p.does}>
            <p className="callout">
              <strong>{number} {STAGE_KO[test]} 단계의 목표.</strong> {meta?.goal}
            </p>
            <StageKnowledge test={test} ins={ins} />
          </Section>
        );
      case 'setup':
        return (
          <>
            <Section title={title} sub={p.does}>
              <h4>프롬프트 설정</h4>
              <p className="small muted">여기서 정한 값이 이 단계의 모든 프롬프트 원문에 그대로 들어간다.</p>
              <PromptControls value={prompt} onChange={setPrompt} />
              {sounds && pitched && <KeySelect value={key} onChange={setKey} />}
              <h4>이 단계에서 할 일</h4>
              <ol className="steps">
                {pages.map((q, i) => (
                  <li key={`${q.kind}-${i}`}>
                    <strong>
                      {number}.{i + 1} {q.title}
                    </strong>
                    {i === at && <span className="badge ghost">지금 여기</span>}
                    <span className="muted small"> {q.does}</span>
                  </li>
                ))}
              </ol>
              <p className="small muted">Suno 에서 하는 순서는 프롬프트마다 원문 바로 아래에 적혀 있다. 프롬프트에는 작곡가와 연주자의 이름을 넣지 않는다. {NAME_POLICY}</p>
            </Section>
            <Section title="Suno Advanced 권장 설정" sub="거장 양식을 재현할 때 Advanced Options 에 맞춰 두는 값이다. 한 번 맞춰 두면 바꿀 일이 없다.">
              <StudySettings open />
            </Section>
          </>
        );
      case 'example': {
        const c = exampleCard(p.example);
        return (
          <Section title={title} sub={p.does}>
            {p.example.byline && <p className="small muted">{p.example.byline}</p>}
            <ExampleBody example={p.example} />
            {c && (
              <>
                <h4>Suno 에서 만들기</h4>
                {settingsLine}
                {card(c, true)}
              </>
            )}
          </Section>
        );
      }
      case 'baseline': {
        const cards = p.specs.map(baselineCard);
        const custom = cards.some((c) => c.mode === 'custom');
        return (
          <Section title={title} sub={p.does}>
            <p className="small muted">Suno 는 완성된 음악 속에서 악기의 성격을 더 잘 드러내고, 이렇게 속성만 떼어 요청하는 방식에는 약하다. 그래서 이 결과는 정답이 아니라 비교의 기준이다.</p>
            {settingsLine}
            {custom && <CopyBox label="Exclude (이 페이지의 Styles 프롬프트에 함께 넣는다)" text={shared} rows={2} ko={sharedKo} />}
            <div className="stack">{cards.map((c) => card(c, false))}</div>
          </Section>
        );
      }
      case 'midi': {
        const midiKind = MIDI_FOR_TEST[test] ?? 'melody';
        const midiMeta = MIDI_KINDS.find((m) => m.id === midiKind);
        const studio = buildStudioPrompt(ins, test, { bpm: prompt.bpm, itemId: '' });
        return (
          <Section
            title={title}
            sub={midiMeta?.desc}
            actions={
              <a className="btn small" href={midiUrl(ins.id, midiKind, prompt.bpm)} download>
                {midiMeta?.ko} .mid 받기
              </a>
            }
          >
            <CopyBox label="Studio Chat Bar" text={studio.en} rows={2} ko={studio.ko} />
            <ModeSteps mode="studio" />
            <p className="small muted">Studio 를 쓸 수 없으면 Create 의 Simple 에 같은 .mid 를 올린다. 같은 .mid 를 Logic 트랙에 끌어다 놓으면 Logic 패치로 같은 음형을 듣고 Suno 결과와 비교할 수 있다.</p>
          </Section>
        );
      }
      case 'results':
        return <Results title={title} test={test} meta={meta} props={props} files={files} evaluating={evaluating} setEvaluating={setEvaluating} />;
    }
  })(page);

  const prev = pages[at - 1];
  const next = pages[at + 1];
  return (
    <div className="stack">
      <div className="page-steps" aria-label="이 단계의 페이지">
        <span className="small">
          {ins.nameKo}, {number} {STAGE_KO[test]} 단계의 {at + 1}번째 페이지 (전체 {pages.length})
        </span>
        {pages.map((p, i) => (
          <span key={`${p.kind}-${i}`} className={cx('page-step', i === at && 'on', i < at && 'past')} title={`${number}.${i + 1} ${p.title}`} />
        ))}
      </div>
      {body}
      <nav className="page-nav">
        {prev ? (
          <button className="btn" onClick={() => go(at - 1)}>
            ← {number}.{at} {prev.title}
          </button>
        ) : (
          <span />
        )}
        {next ? (
          <button className="btn primary" onClick={() => go(at + 1)}>
            {number}.{at + 2} {next.title} →
          </button>
        ) : nextTab ? (
          <button className="btn primary" onClick={() => navigate(['i', ins.id, nextTab.id])}>
            다음 단계: {nextTab.label} →
          </button>
        ) : (
          <span />
        )}
      </nav>
    </div>
  );
}

function Results({
  title,
  test,
  meta,
  props,
  files,
  evaluating,
  setEvaluating,
}: {
  title: string;
  test: TestId;
  meta: (typeof TESTS)[number] | undefined;
  props: TabProps;
  files: LibFile[];
  evaluating: { file?: string } | null;
  setEvaluating: (e: { file?: string } | null) => void;
}) {
  const { ins, data, refresh } = props;
  const suno = files.filter((f) => f.source !== 'mine');
  const mine = files.filter((f) => f.source === 'mine');
  const gens = data.lab.generations.filter((g) => g.test === test);
  const done = data.lab.checklist[test] === true;
  return (
    <>
      <Section title={title} sub="Suno 결과와 내가 직접 녹음한 것을 나란히 놓고 비교한다.">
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

      <Section title="결과 기록" sub="앞의 페이지에서 프롬프트마다 있는 ＋ 결과 저장으로 남긴 기록이 여기 모인다. 위에 올린 파일 옆의 평가를 누르면 그 파일로 기록을 새로 만든다.">
        {evaluating && (
          <GenerationForm
            ins={ins}
            test={test}
            style=""
            exclude=""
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
          <strong>{meta?.ko} 정복 완료</strong>
          <span className="muted small"> 예시와 내 결과를 듣고, 소리만으로 이 속성을 설명할 수 있으면 체크한다.</span>
        </span>
      </label>
    </>
  );
}

function PromptCard({ card, showExclude, open, onToggle, form }: { card: CardPrompt; showExclude: boolean; open: boolean; onToggle: () => void; form: ReactNode }) {
  return (
    <div className="prompt-card">
      <h4>
        {card.title} <ModeBadge mode={card.mode} />
      </h4>
      {card.note && <p className="small muted">{card.note}</p>}
      {card.fields && (
        <p className="small sounds-fields">
          Sounds 칸: <span className="badge ghost">Type: {card.fields.type}</span>
          {card.fields.bpm !== undefined && <span className="badge ghost">BPM: {card.fields.bpm}</span>}
          {card.fields.key && <span className="badge ghost">Key: {card.fields.key}</span>}
        </p>
      )}
      <CopyBox label={card.label} text={card.style} limit={1000} rows={3} ko={card.ko} />
      {showExclude && card.exclude && <CopyBox label="Exclude" text={card.exclude} rows={2} />}
      <ModeSteps mode={card.mode} />
      <button className={cx('btn small', open && 'ghost')} onClick={onToggle}>
        {open ? '닫기' : '＋ 결과 저장'}
      </button>
      {open && form}
    </div>
  );
}

function KeySelect({ value, onChange }: { value: string; onChange: (k: string) => void }) {
  return (
    <label className="inline">
      Sounds Key
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {LOOP_KEYS.map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
      </select>
    </label>
  );
}

function ExampleBody({ example }: { example: StageExample }) {
  return (
    <div className="frame-detail">
      <h4>이 예시에서 들을 것</h4>
      <p className="callout ok">{example.why}</p>
      {example.listen.length > 0 && (
        <>
          <h4>먼저 들을 연주</h4>
          <VideoList items={example.listen} />
        </>
      )}
      {example.lesson && <LessonNotes lesson={example.lesson} />}
    </div>
  );
}

/**
 * 거장 양식 예시에서 소리에 관한 것(양식이 쓴 소리의 성질, 결과와 비교할 점)은 펼쳐 두고,
 * 음악사(개념과 근거 문서)는 읽지 않아도 되는 배경이라 접어 둔다.
 */
function LessonNotes({ lesson }: { lesson: StyleLesson }) {
  return (
    <div className="lesson-background">
      <h4>이 양식이 쓴 소리</h4>
      <p className="small">{lesson.property}</p>
      <h4>Suno 결과와 비교할 때 확인할 것</h4>
      <ul className="listen small">
        {lesson.listenFor.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      <details className="doc-section">
        <summary className="small">음악사 배경 ({lesson.who}). 읽지 않아도 다음으로 넘어갈 수 있다</summary>
        <p className="small muted">{lesson.concept}</p>
        {lesson.docs.map((d) => (
          <DocSection key={`${d.file}#${d.section}`} file={d.file} section={d.section} />
        ))}
      </details>
    </div>
  );
}

function docLabel(file: string): string {
  return file.replace(/\.md$/, '').replace(/^\d+_/, '').replace(/_/g, ' ');
}

function DocSection({ file, section }: { file: string; section: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!open || text !== null) return;
    api
      .studyDoc(file, section)
      .then((r) => setText(r.markdown))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [open, text, file, section]);
  return (
    <details className="doc-section" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <strong>{section}</strong> <span className="muted small">근거 문서: {docLabel(file)}</span>
      </summary>
      {error && <p className="callout warn">{error}</p>}
      {open && text === null && !error && <p className="muted small">불러오는 중…</p>}
      {text !== null && <div className="markdown" dangerouslySetInnerHTML={{ __html: marked.parse(text, { async: false }) }} />}
    </details>
  );
}

/** 단계마다 그 단계에서만 보이는 악기 지식. 같은 내용이 두 단계에 나오지 않는다 */
function StageKnowledge({ test, ins }: { test: TestId; ins: Instrument }) {
  const { family, instrument } = useStore();
  const fam = family(ins.family);
  if (test === 'timbre') {
    return (
      <>
        <h4>소리가 나는 원리</h4>
        {fam && <p className="muted small">{fam.nameKo} 공통: {fam.principle}</p>}
        <p>{ins.mechanism}</p>
        <h4>음색</h4>
        <div className="chips">
          {ins.timbre.keywords.map((k) => (
            <span key={k} className="chip">
              {k}
            </span>
          ))}
        </div>
        <h4>귀로 확인할 포인트</h4>
        <ul className="listen">
          {ins.listenFor.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
        {ins.confusedWith.length > 0 && (
          <>
            <h4>헷갈리는 악기와 구분법</h4>
            <div className="confuse">
              {ins.confusedWith.map((c) => (
                <div key={c.id} className="confuse-card">
                  <strong>
                    {ins.nameKo} vs {instrument(c.id)?.nameKo ?? c.id}
                  </strong>
                  <p>{c.tip}</p>
                </div>
              ))}
            </div>
          </>
        )}
        <p className="muted small">음 하나의 어택·감쇠·잔향은 Suno 가 만들지 않는다. Logic 패치 단계에서 단음 MIDI 를 샘플 악기로 재생해 듣는다.</p>
      </>
    );
  }
  if (test === 'register') {
    const desc = { low: ins.timbre.low, mid: ins.timbre.mid, high: ins.timbre.high };
    return (
      <>
        <RangeKeyboard ins={ins} hue={fam?.hue ?? 260} />
        {ins.range.notes && <p className="muted small">{ins.range.notes}</p>}
        <dl className="registers">
          {registerBands(ins).map((b) => (
            <div key={b.id}>
              <dt>
                {REGISTER_KO[b.id]}역 <span className="muted small">{ins.midi.kind === 'pitched' ? b.label : ''}</span>
              </dt>
              <dd>{desc[b.id]}</dd>
            </div>
          ))}
        </dl>
      </>
    );
  }
  if (test === 'articulation') {
    return <p className="muted">이 악기에는 {ins.articulations.length}가지 주법이 정리되어 있다. 뒤의 양식 없이 만들기 페이지에 주법마다 프롬프트가 하나씩 있고, 같은 주법을 Logic 패치 단계에서 Articulation Set 으로도 들어 본다. 주법은 악기마다 다르게 설계되어 있어서 다른 악기와 같은 기준으로 평가하지 않는다.</p>;
  }
  if (test === 'dynamics') return <p>{ins.dynamics.overview}</p>;
  return (
    <p className="muted">
      편곡 안에서의 역할을 혼자 연주시키면 그 악기가 반주 속에서 무엇을 담당하는지 귀에 남는다. 뒤의 양식 없이 만들기 페이지에 역할마다 프롬프트가 하나씩 있다.
      {ins.midi.kind === 'pitched' && ' 코드 진행과 패턴을 직접 정해 같은 역할을 정확히 듣는 것은 다음 단계인 코드 랩에서 한다.'}
    </p>
  );
}
