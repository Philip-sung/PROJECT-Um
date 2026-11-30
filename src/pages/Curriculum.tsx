import { useEffect, useState } from 'react';
import { fileUrl, type InstrumentLabResponse } from '../../shared/api';
import { checklistFor, type Instrument, type LibFile, type SlotId } from '../../shared/schema';
import { RangeChart } from '../components/Range';
import { total } from '../components/lab';
import { Empty, ProgressBar, Section } from '../components/ui';
import { api } from '../lib/api';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { hueStyle } from '../lib/util';

export function Curriculum() {
  const { catalog, instrument, summary, family } = useStore();
  return (
    <div className="page">
      <header className="fam-hero">
        <h1>커리큘럼</h1>
        <p className="lead">전체 라이브러리를 한꺼번에 학습하지 않는다. 소리를 내는 원리가 비슷한 악기를 묶어, 같은 조건에서 나란히 들으며 차이를 귀에 새긴다.</p>
      </header>
      <ol className="stages">
        {catalog.curriculum.map((s) => {
          const members = s.instruments.map((id) => instrument(id)).filter((i): i is Instrument => i !== undefined);
          const done = members.reduce((n, i) => n + (summary(i.id)?.done ?? 0), 0);
          return (
            <li key={s.stage} className="stage">
              <div className="stage-num">{s.stage}</div>
              <div className="stage-body">
                <h3>
                  {s.title} <span className="muted small">{s.focus}</span>
                </h3>
                <p className="small">{s.why}</p>
                <div className="ins-chips">
                  {members.map((i) => (
                    <a key={i.id} className="ins-chip" href={href('i', i.id)} style={hueStyle(family(i.family)?.hue ?? 260)}>
                      {i.nameKo} <span className="muted small">{summary(i.id)?.done ?? 0}/{checklistFor(i).length}</span>
                    </a>
                  ))}
                </div>
                <ProgressBar done={done} total={members.reduce((n, i) => n + checklistFor(i).length, 0)} />
              </div>
              <a className="btn" href={href('compare', String(s.stage))}>
                비교 실험실 →
              </a>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

const ROWS: { slot: SlotId; label: string }[] = [
  { slot: 'sounds', label: 'Sounds' },
  { slot: 'timbre', label: 'T1 음색' },
  { slot: 'register', label: 'T2 음역' },
  { slot: 'articulation', label: 'T3 주법' },
  { slot: 'dynamics', label: 'T4 강약' },
  { slot: 'role', label: 'T5 역할' },
  { slot: 'chords', label: '코드 랩' },
  { slot: 'logic', label: 'Logic bounce' },
];

/** 행(테스트)마다 가장 점수가 높은 생성물의 파일, 없으면 최신 Suno 파일을 고른다. */
function bestFile(data: InstrumentLabResponse, slot: SlotId): { file: LibFile; score?: number } | null {
  const scored = data.lab.generations
    .filter((g) => g.test === slot && g.file)
    .map((g) => ({ g, file: data.files.find((f) => f.rel === g.file) }))
    .filter((x): x is { g: (typeof x)['g']; file: LibFile } => x.file !== undefined)
    .sort((a, b) => total(b.g.scores) - total(a.g.scores));
  const top = scored[0];
  if (top) return { file: top.file, score: total(top.g.scores) };
  const latest = data.files.find((f) => f.slot === slot && f.kind === 'audio' && f.source !== 'mine');
  return latest ? { file: latest } : null;
}

export function Compare({ stage }: { stage: number }) {
  const { catalog, instrument, family } = useStore();
  const s = catalog.curriculum.find((x) => x.stage === stage);
  const members = (s?.instruments ?? []).map((id) => instrument(id)).filter((i): i is Instrument => i !== undefined);
  const [labs, setLabs] = useState<Record<string, InstrumentLabResponse>>({});
  useEffect(() => {
    let alive = true;
    const load = async (id: string): Promise<[string, InstrumentLabResponse]> => [id, await api.instrument(id)];
    void Promise.all((s?.instruments ?? []).map(load)).then((pairs) => {
      if (alive) setLabs(Object.fromEntries(pairs));
    });
    return () => {
      alive = false;
    };
  }, [s]);
  if (!s) return <div className="page">알 수 없는 단계</div>;

  return (
    <div className="page">
      <nav className="crumbs">
        <a href={href('curriculum')}>커리큘럼</a> › {s.stage}단계
      </nav>
      <header className="fam-hero">
        <h1>
          {s.stage}단계 · {s.title}
        </h1>
        <p className="lead">{s.why}</p>
      </header>

      <Section title="음역 비교">
        <RangeChart instruments={members} />
      </Section>

      <Section title="음색 키워드">
        <div className="compare-table" style={{ gridTemplateColumns: `8rem repeat(${members.length}, minmax(12rem, 1fr))` }}>
          <div />
          {members.map((i) => (
            <a key={i.id} className="ct-head" href={href('i', i.id)} style={hueStyle(family(i.family)?.hue ?? 260)}>
              {i.nameKo}
            </a>
          ))}
          <div className="ct-row-label">키워드</div>
          {members.map((i) => (
            <div key={i.id} className="chips small">
              {i.timbre.keywords.map((k) => (
                <span key={k} className="chip">
                  {k}
                </span>
              ))}
            </div>
          ))}
          <div className="ct-row-label">발음 원리</div>
          {members.map((i) => (
            <p key={i.id} className="small">
              {i.mechanism}
            </p>
          ))}
        </div>
      </Section>

      <Section title="나란히 듣기" sub="각 칸은 그 테스트에서 가장 점수가 높은 결과(없으면 최신 파일)다. 같은 행을 좌우로 오가며 듣는다.">
        <div className="compare-table" style={{ gridTemplateColumns: `8rem repeat(${members.length}, minmax(12rem, 1fr))` }}>
          <div />
          {members.map((i) => (
            <a key={i.id} className="ct-head" href={href('i', i.id)} style={hueStyle(family(i.family)?.hue ?? 260)}>
              {i.nameKo}
            </a>
          ))}
          {ROWS.map((r) => (
            <CompareRow key={r.slot} label={r.label} slot={r.slot} members={members} labs={labs} />
          ))}
        </div>
      </Section>

      <Section title="서로 헷갈리는 지점">
        {members.flatMap((i) => i.confusedWith.filter((c) => members.some((m) => m.id === c.id)).map((c) => ({ i, c }))).length === 0 ? (
          <Empty>이 단계 안에서 서로 지정된 혼동 쌍이 없다.</Empty>
        ) : (
          <ul className="listen">
            {members.flatMap((i) =>
              i.confusedWith
                .filter((c) => members.some((m) => m.id === c.id))
                .map((c) => (
                  <li key={`${i.id}-${c.id}`}>
                    <strong>
                      {i.nameKo} vs {instrument(c.id)?.nameKo}
                    </strong>{' '}
                    {c.tip}
                  </li>
                )),
            )}
          </ul>
        )}
      </Section>
    </div>
  );
}

function CompareRow({ label, slot, members, labs }: { label: string; slot: SlotId; members: Instrument[]; labs: Record<string, InstrumentLabResponse> }) {
  return (
    <>
      <div className="ct-row-label">{label}</div>
      {members.map((i) => {
        const data = labs[i.id];
        const best = data ? bestFile(data, slot) : null;
        return (
          <div key={i.id} className="ct-cell">
            {best ? (
              <>
                <span className="small muted ellipsis" title={best.file.name}>
                  {best.score !== undefined ? `${best.score}/25 · ` : ''}
                  {best.file.name}
                </span>
                <audio controls preload="none" src={fileUrl(i.family, i.id, best.file.rel)} />
              </>
            ) : (
              <span className="muted small">—</span>
            )}
          </div>
        );
      })}
    </>
  );
}
