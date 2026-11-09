import { useEffect, useMemo, useState } from 'react';
import type { QuizItem } from '../../shared/api';
import type { QuizResult } from '../../shared/schema';
import { Empty, Section } from '../components/ui';
import { api } from '../lib/api';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { cx, pick, shuffle } from '../lib/util';

interface Round {
  item: QuizItem;
  choices: string[];
  guess?: string;
}

export function Quiz({ initialScope = 'all' }: { initialScope?: string }) {
  const { catalog, instrument } = useStore();
  const [pool, setPool] = useState<QuizItem[] | null>(null);
  const [log, setLog] = useState<QuizResult[]>([]);
  const [scope, setScope] = useState(initialScope);
  const [round, setRound] = useState<Round | null>(null);

  useEffect(() => {
    api.quizPool().then((r) => {
      setPool(r.items);
      setLog(r.log);
    });
  }, []);

  const inScope = useMemo(() => {
    const items = pool ?? [];
    if (scope === 'all') return items;
    if (scope.startsWith('family:')) return items.filter((i) => i.family === scope.slice(7));
    if (scope.startsWith('stage:')) {
      const st = catalog.curriculum.find((s) => String(s.stage) === scope.slice(6));
      return items.filter((i) => st?.instruments.includes(i.instrument));
    }
    return items;
  }, [pool, scope, catalog.curriculum]);
  const candidates = [...new Set(inScope.map((i) => i.instrument))];

  const newRound = () => {
    const item = pick(inScope);
    if (!item) return;
    const ins = instrument(item.instrument);
    const confusable = (ins?.confusedWith ?? []).map((c) => c.id).filter((id) => candidates.includes(id));
    const others = shuffle([...new Set([...confusable, ...shuffle(candidates)])].filter((id) => id !== item.instrument)).slice(0, 3);
    setRound({ item, choices: shuffle([item.instrument, ...others]) });
  };

  const answer = async (guess: string) => {
    if (!round || round.guess) return;
    setRound({ ...round, guess });
    await api.quizResult(round.item.instrument, guess, round.item.rel);
    setLog([...log, { at: new Date().toISOString(), answer: round.item.instrument, guess, file: round.item.rel }]);
  };

  const stats = useMemo(() => {
    const m = new Map<string, { n: number; ok: number }>();
    for (const r of log.slice(-300)) {
      const s = m.get(r.answer) ?? { n: 0, ok: 0 };
      s.n += 1;
      if (r.guess === r.answer) s.ok += 1;
      m.set(r.answer, s);
    }
    return [...m].sort((a, b) => b[1].n - a[1].n);
  }, [log]);

  if (!pool) return <div className="page muted">오디오를 모으는 중…</div>;

  return (
    <div className="page">
      <header className="fam-hero">
        <h1>블라인드 테스트</h1>
        <p className="lead">라이브러리에 모인 오디오를 무작위로 틀고, 이름을 보지 않고 악기를 맞힌다. 소리만 듣고 악기를 구분하는 것이 이 시스템의 최종 목표다.</p>
      </header>

      <Section title="범위">
        <select value={scope} onChange={(e) => setScope(e.target.value)}>
          <option value="all">전체</option>
          <optgroup label="군">
            {catalog.families.map((f) => (
              <option key={f.id} value={`family:${f.id}`}>
                {f.nameKo}
              </option>
            ))}
          </optgroup>
          <optgroup label="커리큘럼 단계">
            {catalog.curriculum.map((s) => (
              <option key={s.stage} value={`stage:${s.stage}`}>
                {s.stage}단계 · {s.title}
              </option>
            ))}
          </optgroup>
        </select>
        <span className="muted small">
          {' '}
          오디오 {inScope.length}개 · 악기 {candidates.length}종
        </span>
      </Section>

      {candidates.length < 2 ? (
        <Empty>이 범위에 오디오가 있는 악기가 2종 이상 필요하다. 악기 페이지에서 Suno 결과나 Logic bounce를 먼저 모은다.</Empty>
      ) : (
        <Section title="문제" actions={<button className="btn primary" onClick={newRound}>{round ? '다음 문제' : '시작'}</button>}>
          {round && (
            <div className="quiz">
              <audio key={round.item.url} controls autoPlay src={round.item.url} />
              <div className="quiz-choices">
                {round.choices.map((c) => {
                  const ins = instrument(c);
                  const state = round.guess ? (c === round.item.instrument ? 'right' : c === round.guess ? 'wrong' : '') : '';
                  return (
                    <button key={c} className={cx('btn big', state)} onClick={() => void answer(c)} disabled={round.guess !== undefined}>
                      {ins?.nameKo ?? c}
                      <span className="muted small"> {ins?.nameEn}</span>
                    </button>
                  );
                })}
              </div>
              {round.guess && (
                <p className={cx('callout', round.guess === round.item.instrument ? 'ok' : 'warn')}>
                  {round.guess === round.item.instrument ? '정답. ' : `오답. 정답은 ${instrument(round.item.instrument)?.nameKo}. `}
                  <a href={href('i', round.item.instrument)}>악기 페이지</a> · <span className="muted small">{round.item.rel}</span>
                  {round.guess !== round.item.instrument && (
                    <>
                      <br />
                      {instrument(round.item.instrument)?.confusedWith.find((c) => c.id === round.guess)?.tip ?? ''}
                    </>
                  )}
                </p>
              )}
            </div>
          )}
        </Section>
      )}

      <Section title="악기별 정답률" sub="최근 300문제 기준. 5문제 이상에서 80%를 넘기면 해당 악기 체크리스트의 블라인드 항목을 체크한다.">
        {stats.length === 0 ? (
          <Empty>아직 기록이 없다.</Empty>
        ) : (
          <ul className="quiz-stats">
            {stats.map(([id, s]) => {
              const rate = Math.round((s.ok / s.n) * 100);
              return (
                <li key={id} className={cx(s.n >= 5 && rate >= 80 && 'pass')}>
                  <a href={href('i', id)}>{instrument(id)?.nameKo ?? id}</a>
                  <span>
                    {s.ok}/{s.n}
                  </span>
                  <span className="rate">{rate}%</span>
                  {s.n >= 5 && rate >= 80 && <span className="badge pass">블라인드 기준 충족</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Section>
    </div>
  );
}
