import { marked } from 'marked';
import { useEffect, useMemo, useState } from 'react';
import type { InstrumentLabResponse } from '../../shared/api';
import { excludeGloss } from '../../shared/prompts';
import type { Instrument, TestId } from '../../shared/schema';
import { promptInstrument, type StyleLesson, type StylePrompt } from '../../shared/styles';
import { LYRICS_TAG_NOTE, NAME_POLICY } from '../../shared/suno';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../components/lab';
import { ListenList } from '../components/Listen';
import { ModeBadge, StudySettings, SunoModeGuide } from '../components/SunoGuide';
import { CopyBox, Empty, ProgressBar, Section } from '../components/ui';
import { api } from '../lib/api';
import { useJourney } from '../lib/journey';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { cx, hueStyle } from '../lib/util';

const TEST_TAB: Record<TestId, { tab: string; label: string }> = {
  timbre: { tab: 't1', label: 'T1 음색' },
  register: { tab: 't2', label: 'T2 음역' },
  articulation: { tab: 't3', label: 'T3 주법' },
  dynamics: { tab: 't4', label: 'T4 강약' },
  role: { tab: 't5', label: 'T5 역할' },
};

const lessonKey = (id: string) => `st:${id}`;

function docLabel(file: string): string {
  return file.replace(/\.md$/, '').replace(/^\d+_/, '').replace(/_/g, ' ');
}

function Markdown({ text }: { text: string }) {
  return <div className="markdown" dangerouslySetInnerHTML={{ __html: marked.parse(text, { async: false }) }} />;
}

// ─────────────────────────────────────────────────────────────
// 양식 스터디 첫 화면
// ─────────────────────────────────────────────────────────────

export function StylesHome() {
  const { catalog } = useStore();
  const journey = useJourney();
  const [docs, setDocs] = useState<{ file: string; title: string }[]>([]);
  useEffect(() => {
    api
      .studyDocs()
      .then((r) => setDocs(r.docs))
      .catch(() => setDocs([]));
  }, []);
  const done = (id: string) => journey.ctx.marks.get(lessonKey(id)) === 'done';
  const regions: { id: 'west' | 'world'; title: string; lead: string }[] = [
    { id: 'west', title: '서양음악사 — 골조', lead: '중세 성가에서 영화음악까지. 각 시대의 거장이 소리와 악기의 속성을 어떻게 썼는지 시대순으로 재현한다.' },
    { id: 'world', title: '세계와 동양의 소리', lead: '한국·일본·중국·인도에서 아프리카·라틴까지. 각 전통을 그 전통의 이론과 말로 배운다. 서양음악사와 만난 지점은 서로 이어 둔다.' },
  ];
  const total = catalog.lessons.length;
  const finished = catalog.lessons.filter((l) => done(l.id)).length;
  return (
    <div className="page">
      <header className="fam-hero">
        <h1>양식 스터디</h1>
        <p className="lead">
          Suno 는 음 하나를 MIDI 처럼 정확히 다루는 도구가 아니라 완성된 음악을 만드는 모델이다. 그래서 소리와 악기의 속성을 가장 깊이 쓴 작곡가·연주자·전통의 양식을 재현하게 하고, 그 결과를 음악사가 인정하는 레퍼런스와 나란히 들으며 배운다.
        </p>
        <ProgressBar done={finished} total={total} label={`${finished}/${total} 레슨`} />
      </header>

      <Section title="한 레슨을 공부하는 순서">
        <ol className="steps">
          <li>근거 문서의 절을 읽는다. 음악론·화성론·음악사의 개념이 이 양식의 어디에서 들리는지 먼저 안다.</li>
          <li>레퍼런스를 먼저 듣는다. 생성물보다 먼저 진짜 소리로 귀를 맞춘다.</li>
          <li>프롬프트로 생성한다. 각 원문 위의 풀이가 그 영어가 무엇을 요구하는지 알려 준다.</li>
          <li>레퍼런스와 결과를 번갈아 들으며 "귀로 확인할 것"을 하나씩 대조하고, 결과를 저장한다.</li>
          <li>같은 양식을 악기 페이지의 T1~T5 에서 양식 틀로 씌워, 악기 하나의 속성으로 좁혀 다시 듣는다.</li>
        </ol>
        <p className="muted small">{NAME_POLICY}</p>
        <StudySettings />
      </Section>

      {docs.length > 0 && (
        <Section title="근거 문서" sub="레슨이 인용하는 음악론·화성론·음악사·관현악법·세계음악 자료. 저장소의 docs/study 에 있다.">
          <ul className="plain doc-list">
            {docs.map((d) => (
              <li key={d.file}>
                <a href={href('styles', 'doc', d.file)}>{d.title}</a> <span className="muted small">{d.file}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {regions.map((r) => {
        const units = catalog.units.filter((u) => u.region === r.id);
        if (units.length === 0) return null;
        return (
          <section key={r.id} className="region">
            <h2>{r.title}</h2>
            <p className="muted">{r.lead}</p>
            {units.map((u) => {
              const lessons = catalog.lessons.filter((l) => l.unit === u.id);
              return (
                <div key={u.id} className="unit-block">
                  <h3>
                    {u.title} <span className="muted small">{u.period}</span>
                  </h3>
                  <p className="small">{u.summary}</p>
                  <div className="lesson-grid">
                    {lessons.map((l) => (
                      <LessonCard key={l.id} lesson={l} done={done(l.id)} />
                    ))}
                  </div>
                </div>
              );
            })}
          </section>
        );
      })}
      {catalog.lessons.length === 0 && <Empty>레슨이 아직 없습니다. catalog/styles 에 레슨 파일을 넣으세요.</Empty>}
    </div>
  );
}

function LessonCard({ lesson, done }: { lesson: StyleLesson; done: boolean }) {
  const { catalog } = useStore();
  const contacts = catalog.lessons.filter((l) => l.contact === lesson.id);
  return (
    <a className={cx('lesson-card', done && 'done')} href={href('style', lesson.id)}>
      <strong>
        {done ? '✓ ' : ''}
        {lesson.title}
      </strong>
      <span className="muted small">
        {lesson.who} · {lesson.period}
      </span>
      <span className="small">{lesson.property}</span>
      {contacts.length > 0 && <span className="small accent">세계의 소리와 만남: {contacts.map((c) => c.title).join(', ')}</span>}
    </a>
  );
}

// ─────────────────────────────────────────────────────────────
// 근거 문서 한 편
// ─────────────────────────────────────────────────────────────

export function StudyDocPage({ file }: { file: string }) {
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api
      .studyDoc(file)
      .then((r) => setText(r.markdown))
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, [file]);
  return (
    <div className="page">
      <nav className="crumbs">
        <a href={href('styles')}>양식 스터디</a> › <span>{docLabel(file)}</span>
      </nav>
      {error && <div className="error">{error}</div>}
      {text === null ? <div className="muted">불러오는 중…</div> : <Markdown text={text} />}
    </div>
  );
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
        <strong>{section}</strong> <span className="muted small">{docLabel(file)}</span>
      </summary>
      {error && <p className="callout warn">{error}</p>}
      {open && text === null && !error && <p className="muted small">불러오는 중…</p>}
      {text !== null && <Markdown text={text} />}
      <a className="small" href={href('styles', 'doc', file)}>
        문서 전체 열기
      </a>
    </details>
  );
}

// ─────────────────────────────────────────────────────────────
// 레슨 한 편
// ─────────────────────────────────────────────────────────────

export function LessonPage({ id }: { id: string }) {
  const { catalog, instrument, family } = useStore();
  const journey = useJourney();
  const lesson = catalog.lessons.find((l) => l.id === id);
  const [labs, setLabs] = useState<Record<string, InstrumentLabResponse>>({});
  const [saving, setSaving] = useState<{ prompt: StylePrompt; ins: string } | null>(null);
  const [epoch, setEpoch] = useState(0);

  const insIds = useMemo(() => {
    if (!lesson) return [];
    return [...new Set([...lesson.prompts.map((p) => promptInstrument(lesson, p)), ...lesson.instruments])].filter((x) => instrument(x) !== undefined);
  }, [lesson, instrument]);

  useEffect(() => {
    let alive = true;
    void Promise.all(insIds.map((i) => api.instrument(i).then((d) => [i, d] as const).catch(() => null))).then((rows) => {
      if (!alive) return;
      const next: Record<string, InstrumentLabResponse> = {};
      for (const row of rows) if (row) next[row[0]] = row[1];
      setLabs(next);
    });
    return () => {
      alive = false;
    };
  }, [insIds, epoch]);

  if (!lesson) return <div className="page">알 수 없는 레슨: {id}</div>;
  const unit = catalog.units.find((u) => u.id === lesson.unit);
  const same = catalog.lessons.filter((l) => catalog.units.find((u) => u.id === l.unit)?.region === unit?.region);
  const at = same.findIndex((l) => l.id === lesson.id);
  const prev = same[at - 1];
  const next = same[at + 1];
  const contacts = catalog.lessons.filter((l) => l.contact === lesson.id);
  const contactOf = lesson.contact ? catalog.lessons.find((l) => l.id === lesson.contact) : undefined;
  const done = journey.ctx.marks.get(lessonKey(lesson.id)) === 'done';
  const refresh = () => setEpoch((e) => e + 1);

  const results = insIds.flatMap((i) => {
    const d = labs[i];
    const ins = instrument(i);
    if (!d || !ins) return [];
    const gens = d.lab.generations.filter((g) => g.lesson === lesson.id);
    return gens.length > 0 ? [{ ins, data: d, gens }] : [];
  });

  return (
    <div className="page lesson">
      <header className="ins-hero">
        <nav className="crumbs">
          <a href={href('styles')}>양식 스터디</a> › <span>{unit?.title ?? lesson.unit}</span>
        </nav>
        <div className="ins-title">
          <h1>{lesson.title}</h1>
          {done && <span className="badge pass">완료</span>}
        </div>
        <p className="lead">
          {lesson.who} · {lesson.period}
        </p>
        <p>{lesson.concept}</p>
        <p className="callout">{lesson.property}</p>
        <div className="ins-meta">
          {done ? (
            <button className="btn small ghost" onClick={() => journey.reopen(lessonKey(lesson.id))}>
              완료 취소
            </button>
          ) : (
            <button className="btn small primary" onClick={() => journey.markDone(lessonKey(lesson.id))}>
              이 레슨 완료
            </button>
          )}
          {prev && (
            <a className="btn small ghost" href={href('style', prev.id)}>
              ← {prev.title}
            </a>
          )}
          {next && (
            <a className="btn small ghost" href={href('style', next.id)}>
              {next.title} →
            </a>
          )}
        </div>
      </header>

      <div className="stack">
        <Section title="근거 문서" sub="이 양식을 듣기 전에 알아야 할 음악론·화성론·음악사. 펼치면 해당 절이 열린다.">
          {lesson.docs.map((d) => (
            <DocSection key={`${d.file}#${d.section}`} file={d.file} section={d.section} />
          ))}
        </Section>

        <Section title="먼저 듣기" sub="음악사가 인정하는 레퍼런스. 생성하기 전에, 그리고 결과를 들은 뒤에 다시 듣는다.">
          <ListenList items={lesson.listen} />
        </Section>

        <Section title="귀로 확인할 것" sub="레퍼런스와 Suno 결과를 번갈아 들으며 하나씩 대조한다.">
          <ul className="listen">
            {lesson.listenFor.map((l) => (
              <li key={l}>{l}</li>
            ))}
          </ul>
        </Section>

        <Section title="프롬프트" sub="복사되는 것은 영어 원문이다. 원문 위의 풀이가 그 영어가 무엇을 표현하고 요구하는지 알려 준다.">
          <div className="explore-grid">
            {lesson.prompts.map((p) => (
              <PromptCard key={p.id} lesson={lesson} prompt={p} onSave={(ins) => setSaving({ prompt: p, ins })} />
            ))}
          </div>
        </Section>

        {saving && (
          <SaveResult
            lesson={lesson}
            saving={saving}
            labs={labs}
            onDone={() => {
              setSaving(null);
              refresh();
            }}
          />
        )}

        <Section title="이 레슨의 결과" sub="이 레슨에서 저장한 결과와, T1~T5 에서 이 양식 틀을 씌워 저장한 결과가 모인다.">
          {results.length === 0 ? (
            <Empty>아직 저장한 결과가 없습니다.</Empty>
          ) : (
            results.map(({ ins, data, gens }) => (
              <div key={ins.id}>
                <h4>
                  <a href={href('i', ins.id)}>{ins.nameKo}</a>
                </h4>
                <GenerationLog ins={ins} generations={gens} files={data.files} onChange={refresh} />
              </div>
            ))
          )}
        </Section>

        {lesson.showcase.length > 0 && (
          <Section title="악기 하나로 좁혀 듣기" sub="악기 페이지의 T1~T5 에서 이 양식을 틀로 씌우면, 같은 양식을 악기 하나의 속성으로 좁혀 들을 수 있다.">
            <ul className="compact-list">
              {lesson.showcase.map((s) => {
                const ins = instrument(s.instrument);
                const t = TEST_TAB[s.test];
                return (
                  <li key={`${s.instrument}-${s.test}`}>
                    <a href={href('i', s.instrument, t.tab)}>
                      <strong>
                        {ins?.nameKo ?? s.instrument} · {t.label}
                      </strong>
                    </a>{' '}
                    <span className="muted">{s.ko}</span>
                  </li>
                );
              })}
            </ul>
          </Section>
        )}

        <Section title="연결">
          <div className="ins-chips">
            {lesson.instruments.map((i) => {
              const ins = instrument(i);
              if (!ins) return null;
              return (
                <a key={i} className="ins-chip" href={href('i', i)} style={hueStyle(family(ins.family)?.hue ?? 260)}>
                  {ins.nameKo}
                </a>
              );
            })}
          </div>
          {contactOf && (
            <p className="small">
              서양음악사와 만나는 곳: <a href={href('style', contactOf.id)}>{contactOf.title}</a>
            </p>
          )}
          {contacts.length > 0 && (
            <p className="small">
              이 시대가 만난 세계의 소리:{' '}
              {contacts.map((c, i) => (
                <span key={c.id}>
                  {i > 0 && ' · '}
                  <a href={href('style', c.id)}>{c.title}</a>
                </span>
              ))}
            </p>
          )}
        </Section>
      </div>
    </div>
  );
}

function promptLabel(p: StylePrompt): string {
  if (p.mode === 'studio') return 'Studio Chat Bar';
  if (p.mode === 'oneshot' || p.mode === 'loop') return 'Sounds 프롬프트';
  if (p.mode === 'simple-midi') return 'Song description (Simple)';
  return 'Styles';
}

function PromptCard({ lesson, prompt: p, onSave }: { lesson: StyleLesson; prompt: StylePrompt; onSave: (ins: string) => void }) {
  const { catalog } = useStore();
  const target = promptInstrument(lesson, p);
  return (
    <article className="explore-card">
      <h4>
        {p.title} <ModeBadge mode={p.mode} />
      </h4>
      {(p.bpm !== undefined || p.key) && (
        <p className="small sounds-fields">
          {p.mode === 'oneshot' || p.mode === 'loop' ? 'Sounds 칸' : '맞출 값'}: {p.bpm !== undefined && <span className="badge ghost">BPM · {p.bpm}</span>}
          {p.key && <span className="badge ghost">Key · {p.key}</span>}
        </p>
      )}
      {!p.instrumental && <p className="callout">성악이 본질인 양식이다. Instrumental 을 끄고 Lyrics 칸에 아래 가사를 넣는다.</p>}
      <CopyBox label={promptLabel(p)} text={p.style} limit={1000} rows={5} ko={p.ko} />
      {p.lyrics && <CopyBox label="Lyrics" text={p.lyrics} rows={Math.min(10, p.lyrics.split('\n').length + 1)} ko={p.lyricsKo || LYRICS_TAG_NOTE} />}
      {p.exclude && <CopyBox label="Exclude" text={p.exclude} rows={2} ko={excludeGloss(p.exclude, catalog.instruments)} />}
      {p.chart && (
        <div className="chart-handoff">
          <p className="small">
            코드 랩 진행: {p.chart.key} · {p.chart.meter} · {p.chart.bpm} BPM —{' '}
            <a href={href('i', target, 'chords')}>코드 랩 열기</a>
          </p>
          <CopyBox
            label="코드 차트 (코드 랩의 섹션에 붙여 넣기)"
            text={p.chart.progression}
            rows={2}
            ko={`${p.chart.ko} 코드 랩에서 조·박자·BPM 을 위 값으로 맞추고 이 차트를 넣으면, 같은 진행의 MIDI 와 가이드 WAV 를 만들어 Studio · Cover 로 보낼 수 있다.`}
          />
        </div>
      )}
      <details>
        <summary className="small">Suno 에서 하는 순서</summary>
        <SunoModeGuide mode={p.mode} lyrics={p.lyrics.length > 0} compact />
      </details>
      <button className="btn small" onClick={() => onSave(target)}>
        ＋ 결과 저장
      </button>
    </article>
  );
}

function SaveResult({
  lesson,
  saving,
  labs,
  onDone,
}: {
  lesson: StyleLesson;
  saving: { prompt: StylePrompt; ins: string };
  labs: Record<string, InstrumentLabResponse>;
  onDone: () => void;
}) {
  const { instrument } = useStore();
  const options = [...new Set([saving.ins, ...lesson.instruments])].map((i) => instrument(i)).filter((x): x is Instrument => x !== undefined);
  const [insId, setInsId] = useState(saving.ins);
  const ins = instrument(insId) ?? options[0];
  if (!ins) return null;
  const files = labs[ins.id]?.files.filter((f) => f.slot === 'explore') ?? [];
  return (
    <Section title={`결과 저장 · ${saving.prompt.title}`} sub="결과는 고른 악기의 심화 탐구 폴더에 들어가고, 이 레슨 표시가 붙는다.">
      <label className="inline">
        기록할 악기
        <select value={ins.id} onChange={(e) => setInsId(e.target.value)}>
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.nameKo}
            </option>
          ))}
        </select>
      </label>
      <GenerationForm
        key={ins.id}
        ins={ins}
        test="explore"
        style={saving.prompt.style}
        exclude={saving.prompt.exclude}
        files={files}
        lesson={lesson.id}
        lyrics={saving.prompt.lyrics}
        onSaved={onDone}
        onCancel={onDone}
      />
      <details>
        <summary className="small">파일만 먼저 올리기</summary>
        <UploadZone ins={ins} slot="explore" source="suno" onDone={onDone} />
        <FileList ins={ins} files={files} onChange={onDone} />
      </details>
    </Section>
  );
}
