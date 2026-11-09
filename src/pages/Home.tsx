import { CHECKLIST } from '../../shared/schema';
import { ProgressBar, ProgressRing, Section } from '../components/ui';
import { href } from '../lib/router';
import { statusOf, useStore } from '../lib/store';
import { cx, fmtDate, hueStyle } from '../lib/util';

export function Home() {
  const { catalog, overview, summary } = useStore();
  const all = catalog.instruments;
  const statuses = all.map((i) => statusOf(summary(i.id)));
  const conquered = statuses.filter((s) => s === 'done').length;
  const doing = statuses.filter((s) => s === 'doing').length;
  const passes = Object.values(overview?.instruments ?? {}).reduce((n, s) => n + s.passes, 0);
  const audio = Object.values(overview?.instruments ?? {}).reduce((n, s) => n + s.audio, 0);
  const recent = all
    .filter((i) => summary(i.id)?.updatedAt)
    .sort((a, b) => (summary(b.id)?.updatedAt ?? '').localeCompare(summary(a.id)?.updatedAt ?? ''))
    .slice(0, 6);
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
            <small>/{settings?.monthlyDownloadBudget ?? 20}</small>
          </span>
          <span className="stat-label">이번 달 Suno 다운로드</span>
          <ProgressBar done={month?.downloads ?? 0} total={settings?.monthlyDownloadBudget ?? 20} />
        </div>
      </div>

      {recent.length > 0 && (
        <Section title="이어서 하기">
          <div className="recent">
            {recent.map((i) => {
              const s = summary(i.id);
              return (
                <a key={i.id} className="recent-card" href={href('i', i.id)}>
                  <strong>{i.nameKo}</strong>
                  <span className="muted small">
                    {i.nameEn} · {fmtDate(s?.updatedAt ?? '')}
                  </span>
                  <ProgressBar done={s?.done ?? 0} total={s?.total ?? CHECKLIST.length} />
                </a>
              );
            })}
          </div>
        </Section>
      )}

      <div className="family-grid">
        {catalog.families.map((f) => {
          const members = all.filter((i) => i.family === f.id);
          const done = members.reduce((n, i) => n + (summary(i.id)?.done ?? 0), 0);
          const total = members.length * CHECKLIST.length;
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
                    <a key={i.id} className={cx('ins-chip', `status-${statusOf(s)}`)} href={href('i', i.id)} title={`${i.nameEn} · ${s?.done ?? 0}/${CHECKLIST.length}`}>
                      <ProgressRing done={s?.done ?? 0} total={CHECKLIST.length} size={18} />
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
