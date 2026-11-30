import { checklistFor } from '../../shared/schema';
import { RangeChart } from '../components/Range';
import { ProgressBar, Section, StatusBadge } from '../components/ui';
import { href } from '../lib/router';
import { statusOf, useStore } from '../lib/store';
import { hueStyle } from '../lib/util';

export function FamilyPage({ id }: { id: string }) {
  const { catalog, family, summary } = useStore();
  const fam = family(id);
  if (!fam) return <div className="page">알 수 없는 군: {id}</div>;
  const members = catalog.instruments.filter((i) => i.family === id);
  const groups = new Map<string, typeof members>();
  for (const i of members) {
    const key = i.subgroup ?? '';
    groups.set(key, [...(groups.get(key) ?? []), i]);
  }
  const stages = catalog.curriculum.filter((s) => s.instruments.some((x) => members.some((m) => m.id === x)));

  return (
    <div className="page" style={hueStyle(fam.hue)}>
      <nav className="crumbs">
        <a href={href()}>대시보드</a> › {fam.nameKo}
      </nav>
      <header className="fam-hero">
        <h1>
          {fam.nameKo} <span className="en">{fam.nameEn}</span>
        </h1>
        <p className="lead">{fam.principle}</p>
        <p className="muted">{fam.description}</p>
      </header>

      <Section title="음역 스펙트럼" sub="진한 구간이 sweet spot. 같은 군 안에서 음역이 어떻게 나뉘는지 본다.">
        <RangeChart instruments={members} />
      </Section>

      {[...groups].map(([g, list]) => (
        <div key={g || 'all'} className="stack">
          {g && <h3 className="group-title">{g}</h3>}
          <div className="ins-grid">
            {list.map((i) => {
              const s = summary(i.id);
              return (
                <a key={i.id} className="ins-card" href={href('i', i.id)}>
                  <div className="ins-card-head">
                    <strong>{i.nameKo}</strong>
                    <span className="en">{i.nameEn}</span>
                    <StatusBadge status={statusOf(s)} />
                  </div>
                  <p className="small clamp-2">{i.summary}</p>
                  <div className="small muted">
                    {i.midi.kind === 'pitched' ? `${i.range.low}–${i.range.high} · sweet ${i.range.sweetSpot}` : '음높이 없는 타악기'} · Logic {i.logic.patches.length}
                  </div>
                  <ProgressBar done={s?.done ?? 0} total={checklistFor(i).length} label={`${s?.done ?? 0}/${checklistFor(i).length}`} />
                  {s && (s.audio > 0 || s.passes > 0) && (
                    <div className="small muted">
                      오디오 {s.audio} · 합격 {s.passes}
                    </div>
                  )}
                </a>
              );
            })}
          </div>
        </div>
      ))}

      {stages.length > 0 && (
        <Section title="이 군이 포함된 비교 단계">
          <ul className="plain">
            {stages.map((s) => (
              <li key={s.stage}>
                <a href={href('compare', String(s.stage))}>
                  {s.stage}단계 · {s.title}
                </a>{' '}
                <span className="muted small">{s.focus}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
