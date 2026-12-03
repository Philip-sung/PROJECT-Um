import { lessonsFor } from '../../../shared/styles';
import { ListenList } from '../../components/Listen';
import { RangeKeyboard } from '../../components/Range';
import { Section } from '../../components/ui';
import { href, navigate } from '../../lib/router';
import { useStore } from '../../lib/store';
import type { TabProps } from './InstrumentPage';

export function OverviewTab({ ins }: TabProps) {
  const { family, instrument, catalog } = useStore();
  const fam = family(ins.family);
  const lessons = lessonsFor(ins.id, catalog.lessons);
  return (
    <div className="stack">
      <Section title="발음 원리" sub={fam ? `${fam.nameKo} 공통: ${fam.principle}` : undefined}>
        <p>{ins.mechanism}</p>
      </Section>

      <Section title="음역" sub={ins.range.notes}>
        <RangeKeyboard ins={ins} hue={fam?.hue ?? 260} />
      </Section>

      <Section title="음색">
        <div className="chips">
          {ins.timbre.keywords.map((k) => (
            <span key={k} className="chip">
              {k}
            </span>
          ))}
        </div>
        <dl className="registers">
          <div>
            <dt>저음역</dt>
            <dd>{ins.timbre.low}</dd>
          </div>
          <div>
            <dt>중음역</dt>
            <dd>{ins.timbre.mid}</dd>
          </div>
          <div>
            <dt>고음역</dt>
            <dd>{ins.timbre.high}</dd>
          </div>
        </dl>
      </Section>

      <Section title="귀로 확인할 포인트" sub="모든 테스트에서 이 항목들을 의식하며 듣는다.">
        <ul className="listen">
          {ins.listenFor.map((l) => (
            <li key={l}>{l}</li>
          ))}
        </ul>
      </Section>

      {ins.confusedWith.length > 0 && (
        <Section title="헷갈리는 악기와 구분법">
          <div className="confuse">
            {ins.confusedWith.map((c) => {
              const other = instrument(c.id);
              return (
                <a key={c.id} className="confuse-card" href={href('i', c.id)}>
                  <strong>
                    {ins.nameKo} vs {other?.nameKo ?? c.id}
                  </strong>
                  <p>{c.tip}</p>
                </a>
              );
            })}
          </div>
        </Section>
      )}

      <div className="grid-2">
        <Section title="주법 한눈에" actions={<button className="btn small" onClick={() => navigate(['i', ins.id, 't3'])}>T3에서 듣기</button>}>
          <ul className="compact-list">
            {ins.articulations.map((a) => (
              <li key={a.id}>
                <strong>{a.name}</strong> <span className="muted">{a.ko}</span>
              </li>
            ))}
          </ul>
        </Section>
        <Section title="음악적 역할" actions={<button className="btn small" onClick={() => navigate(['i', ins.id, 't5'])}>T5에서 듣기</button>}>
          <ul className="compact-list">
            {ins.roles.map((r) => (
              <li key={r.id}>
                <strong>{r.name}</strong> <span className="muted">{r.ko}</span>
              </li>
            ))}
          </ul>
        </Section>
      </div>

      {ins.references.length > 0 && (
        <Section title="참고 감상" sub="실제 연주로 귀를 보정하는 기준 음원. AI 결과물을 평가할 때 비교 대상으로 쓴다.">
          <ListenList items={ins.references} />
        </Section>
      )}

      {lessons.length > 0 && (
        <Section title="이 악기가 나오는 양식 레슨" sub="이 악기의 속성을 깊이 쓴 거장과 전통. T1~T5 의 거장 양식 틀도 여기서 나온다.">
          <ul className="compact-list">
            {lessons.map((l) => (
              <li key={l.id}>
                <a href={href('style', l.id)}>
                  <strong>{l.title}</strong>
                </a>{' '}
                <span className="muted">
                  {l.who} · {l.showcase.filter((s) => s.instrument === ins.id).map((s) => s.ko).join(' ') || l.property}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}
