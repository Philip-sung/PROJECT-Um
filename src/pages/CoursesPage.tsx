import { useState } from 'react';
import { ENSEMBLES, STAGES, WHERE_LABEL, ensembleProjectId, soloProjectId, type StageId } from '../../shared/course';
import { PATTERNS, isPitched, keyLabel } from '../../shared/score';
import { ProgressBar, Section } from '../components/ui';
import { href, navigate } from '../lib/router';
import { useStore } from '../lib/store';
import { cx } from '../lib/util';

/** 아직 안 한 첫 단계. 다 했으면 회고로 보낸다 */
function nextStage(done: Record<string, boolean> | undefined): StageId {
  return STAGES.find((s) => done?.[s.id] !== true)?.id ?? 'review';
}

export function CoursesPage() {
  const { catalog, overview, instrument } = useStore();
  const projects = overview?.projects ?? {};
  const pitched = catalog.instruments.filter(isPitched);
  const [pick, setPick] = useState(pitched[0]?.id ?? '');
  const soloStarted = Object.keys(projects).filter((id) => id.startsWith('solo-'));

  return (
    <div className="page courses">
      <header className="fam-hero">
        <h1>실습 코스</h1>
        <p className="lead">
          전문가가 Suno 를 쓰는 흐름 그대로, 진행을 정하고 Suno 로 아이디어를 얻은 뒤 Stem · MIDI 를 뽑아 Logic Pro 에서 고품질 가상악기로 다시 만들고 최종 WAV 까지 내보낸다. 악기 하나로 하는 악기별 코스와, 여러 악기를 한
          번에 다루는 앙상블 코스가 있다.
        </p>
      </header>

      <Section title="한 프로젝트의 여섯 단계" sub="휴대폰으로 시작해 PC 와 Mac 에서 마무리한다. 각 단계의 결과물은 프로젝트 폴더에 단계별로 쌓인다.">
        <ol className="pipeline">
          {STAGES.map((s) => (
            <li key={s.id} className={cx('pipeline-step', `where-${s.where}`)}>
              <strong>{s.title}</strong>
              <span className="where-tag">{WHERE_LABEL[s.where]}</span>
              <span className="muted small">{s.goal}</span>
            </li>
          ))}
        </ol>
        <p className="muted small">▶ 플레이어의 ☰ 에서 "실습 · 앙상블 프로덕션"이나 "실습 · 악기별 프로덕션" 경로를 켜면 ▶ 하나로 이 단계들을 차례로 돈다. 모바일 환경에서는 PC · Mac 단계에 표시가 붙는다.</p>
      </Section>

      <Section title="앙상블 코스" sub="편성마다 배울 것이 다르다. 진행·편성은 출발점일 뿐이고, 의도 단계에서 마음대로 바꿔도 된다.">
        <div className="course-grid">
          {ENSEMBLES.map((e) => {
            const id = ensembleProjectId(e.id);
            const done = projects[id];
            const count = STAGES.filter((s) => done?.[s.id]).length;
            return (
              <article key={e.id} className="course-card">
                <h3>{e.title}</h3>
                <p className="small">{e.focus}</p>
                <div className="chips small">
                  {e.score.parts.map((p) => (
                    <span key={p.id} className="chip">
                      {instrument(p.instrument)?.nameKo ?? p.instrument} · {PATTERNS.find((x) => x.id === p.pattern)?.ko}
                    </span>
                  ))}
                </div>
                <span className="muted small">
                  {keyLabel(e.score)} · {e.score.bpm} BPM · {e.score.meter}
                </span>
                <ProgressBar done={count} total={STAGES.length} label={`${count}/${STAGES.length}`} />
                <a className={cx('btn small', count === 0 && 'primary')} href={href('project', id, nextStage(done))}>
                  {count === 0 ? '시작하기' : count === STAGES.length ? '다시 보기' : '이어서'}
                </a>
              </article>
            );
          })}
        </div>
      </Section>

      <Section title="악기별 코스" sub="악기 하나만으로 끝까지 간다. 그 악기 코드 랩에서 정해 둔 진행이 있으면 이어받는다.">
        <div className="row gap wrap">
          <select value={pick} onChange={(e) => setPick(e.target.value)}>
            {catalog.families.map((f) => (
              <optgroup key={f.id} label={f.nameKo}>
                {pitched
                  .filter((i) => i.family === f.id)
                  .map((i) => (
                    <option key={i.id} value={i.id}>
                      {i.nameKo}
                    </option>
                  ))}
              </optgroup>
            ))}
          </select>
          <button className="btn small primary" disabled={!pick} onClick={() => navigate(['project', soloProjectId(pick), nextStage(projects[soloProjectId(pick)])])}>
            {projects[soloProjectId(pick)] ? '이어서' : '시작하기'}
          </button>
        </div>
        {soloStarted.length > 0 && (
          <ul className="course-list">
            {soloStarted.map((id) => {
              const ins = instrument(id.slice('solo-'.length));
              const count = STAGES.filter((s) => projects[id]?.[s.id]).length;
              return (
                <li key={id}>
                  <a href={href('project', id, nextStage(projects[id]))}>{ins?.nameKo ?? id} 솔로</a>
                  <ProgressBar done={count} total={STAGES.length} label={`${count}/${STAGES.length}`} />
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}
