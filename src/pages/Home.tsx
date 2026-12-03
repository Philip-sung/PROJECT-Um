import { checklistFor } from '../../shared/schema';
import { ProgressBar, ProgressRing, Section } from '../components/ui';
import { href } from '../lib/router';
import { statusOf, useStore } from '../lib/store';
import { cx, hueStyle } from '../lib/util';
import { useJourney } from '../lib/journey';
import { History } from '../components/Player';

export function Home() {
  const { catalog, overview, summary } = useStore();
  const all = catalog.instruments;
  const statuses = all.map((i) => statusOf(summary(i.id)));
  const conquered = statuses.filter((s) => s === 'done').length;
  const doing = statuses.filter((s) => s === 'doing').length;
  const passes = Object.values(overview?.instruments ?? {}).reduce((n, s) => n + s.passes, 0);
  const audio = Object.values(overview?.instruments ?? {}).reduce((n, s) => n + s.audio, 0);
  const month = overview?.month;
  const settings = overview?.settings;

  return (
    <div className="page">
      <header className="home-hero">
        <h1>Instrument Lab</h1>
        <p className="lead">악기 하나를 고르고, 같은 실험 템플릿으로 소리·음역·주법·표현·역할을 차례로 정복한다. 한 번의 실험에서는 하나의 악기만 바꾼다.</p>
      </header>

      <div className="stats">
        <div className="stat">
          <span className="stat-num">
            {conquered}
            <small>/{all.length}</small>
          </span>
          <span className="stat-label">정복한 악기</span>
        </div>
        <div className="stat">
          <span className="stat-num">{doing}</span>
          <span className="stat-label">진행 중</span>
        </div>
        <div className="stat">
          <span className="stat-num">{passes}</span>
          <span className="stat-label">합격 결과 · 오디오 {audio}개</span>
        </div>
        <div className="stat">
          <span className="stat-num">
            {month?.generations ?? 0}
            <small>/{settings?.monthlyGenerationBudget ?? 40}</small>
          </span>
          <span className="stat-label">{month?.label} 생성 기록</span>
          <ProgressBar done={month?.generations ?? 0} total={settings?.monthlyGenerationBudget ?? 40} />
        </div>
        <div className="stat">
          <span className="stat-num">
            {month?.downloads ?? 0}
            <small>/{settings?.monthlyDownloadBudget ?? 60}</small>
          </span>
          <span className="stat-label">이번 달 Suno 다운로드</span>
          <ProgressBar done={month?.downloads ?? 0} total={settings?.monthlyDownloadBudget ?? 60} />
        </div>
      </div>

      <JourneyCard />

      <StylesCard />

      <div className="family-grid">
        {catalog.families.map((f) => {
          const members = all.filter((i) => i.family === f.id);
          const done = members.reduce((n, i) => n + (summary(i.id)?.done ?? 0), 0);
          const total = members.reduce((n, i) => n + checklistFor(i).length, 0);
          return (
            <section key={f.id} className="family-card" style={hueStyle(f.hue)}>
              <a className="family-head" href={href('family', f.id)}>
                <h2>
                  {f.nameKo} <span className="en">{f.nameEn}</span>
                </h2>
                <span className="muted small">{members.length}종</span>
              </a>
              <p className="small muted clamp-2">{f.principle}</p>
              <ProgressBar done={done} total={total} />
              <div className="ins-chips">
                {members.map((i) => {
                  const s = summary(i.id);
                  return (
                    <a key={i.id} className={cx('ins-chip', `status-${statusOf(s)}`)} href={href('i', i.id)} title={`${i.nameEn} · ${s?.done ?? 0}/${checklistFor(i).length}`}>
                      <ProgressRing done={s?.done ?? 0} total={checklistFor(i).length} size={18} />
                      {i.nameKo}
                    </a>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

/** 양식 스터디 진행. 단원마다 완료한 레슨 수 */
function StylesCard() {
  const { catalog } = useStore();
  const j = useJourney();
  if (catalog.lessons.length === 0) return null;
  const done = (id: string) => j.ctx.marks.get(`st:${id}`) === 'done';
  const finished = catalog.lessons.filter((l) => done(l.id)).length;
  const styleOn = j.state.active.some((id) => id.startsWith('style:'));
  return (
    <Section
      title="양식 스터디"
      sub="소리와 악기의 속성을 깊이 쓴 거장·전통의 양식을 재현하며 배운다. 서양음악사가 골조이고 세계와 동양의 소리가 함께 있다."
      actions={
        <a className="btn small" href={href('styles')}>
          레슨 목록
        </a>
      }
    >
      <ProgressBar done={finished} total={catalog.lessons.length} label={`${finished}/${catalog.lessons.length} 레슨`} />
      <div className="ins-chips">
        {catalog.units.map((u) => {
          const lessons = catalog.lessons.filter((l) => l.unit === u.id);
          if (lessons.length === 0) return null;
          const first = lessons.find((l) => !done(l.id)) ?? lessons[0];
          return (
            <a key={u.id} className="ins-chip" href={first ? href('style', first.id) : href('styles')}>
              <ProgressRing done={lessons.filter((l) => done(l.id)).length} total={lessons.length} size={18} />
              {u.title}
            </a>
          );
        })}
      </div>
      {!styleOn && <p className="muted small">▶ 플레이어의 ☰ 에서 "양식 스터디" 경로를 켜면 ▶ 하나로 레슨을 차례로 돈다.</p>}
    </Section>
  );
}

/** 지금 할 영역과 지난 기록. 실제 진행은 화면 아래 ▶ 플레이어로 한다. */
function JourneyCard() {
  const j = useJourney();
  const pos = j.position;
  const pg = pos ? j.progress(pos.path) : null;
  const pathLabel = (id: string) => j.paths.find((p) => p.id === id)?.label ?? id;
  return (
    <Section title="지금 할 영역" sub="고를 필요 없이 화면 아래 가운데의 ▶ 만 누르면 된다. 누를 때마다 무엇을 했는지 기록이 남는다.">
      <div className="journey-card">
        <div className="journey-now">
          {pos && pg ? (
            <>
              <span className="small muted">
                {pos.path.label} · {pos.step.segmentLabel}
              </span>
              <h2>{pos.step.label}</h2>
              <p className="small">{pos.step.hint}</p>
              <ProgressBar done={pg.done} total={pg.total} label={`${pg.done}/${pg.total} 영역`} />
              <button className="btn primary" onClick={j.resume} disabled={j.busy}>
                ▶ 이어서 하기
              </button>
            </>
          ) : (
            <h2>켜 둔 경로를 모두 마쳤다</h2>
          )}
          <div className="small muted">
            순회 중인 경로: {j.state.active.map(pathLabel).join(' · ')}
          </div>
        </div>
        <div className="journey-history">
          <h4>지난 기록</h4>
          <History j={j} pathLabel={pathLabel} limit={8} />
        </div>
      </div>
    </Section>
  );
}
