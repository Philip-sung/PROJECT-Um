import { useEffect, useMemo, useState } from 'react';
import type { GenerationRow } from '../../shared/api';
import { RUBRIC, passes, total } from '../components/lab';
import { Empty, Section } from '../components/ui';
import { api } from '../lib/api';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { cx, fmtDate } from '../lib/util';

const TEST_LABEL: Record<string, string> = {
  sounds: 'Sounds',
  timbre: 'T1 음색',
  register: 'T2 음역',
  articulation: 'T3 주법',
  dynamics: 'T4 강약',
  role: 'T5 역할',
  explore: '심화',
  chords: '코드 랩',
};

export function Evaluations() {
  const { catalog, instrument } = useStore();
  const [rows, setRows] = useState<GenerationRow[] | null>(null);
  const [fam, setFam] = useState('');
  const [test, setTest] = useState('');
  const [onlyPass, setOnlyPass] = useState(false);
  useEffect(() => {
    api.generations().then((r) => setRows(r.rows));
  }, []);
  const shown = useMemo(
    () => (rows ?? []).filter((r) => (!fam || r.family === fam) && (!test || r.test === test) && (!onlyPass || passes(r.scores))),
    [rows, fam, test, onlyPass],
  );
  if (!rows) return <div className="page muted">불러오는 중…</div>;
  return (
    <div className="page">
      <header className="fam-hero">
        <h1>평가 기록</h1>
        <p className="lead">모든 악기의 생성 기록과 25점 평가. library/evaluations.csv 로도 자동 저장된다.</p>
      </header>
      <Section
        title={`${shown.length}건`}
        actions={
          <a className="btn small" href="/api/evaluations.csv" download>
            CSV 내려받기
          </a>
        }
      >
        <div className="row gap wrap">
          <select value={fam} onChange={(e) => setFam(e.target.value)}>
            <option value="">모든 군</option>
            {catalog.families.map((f) => (
              <option key={f.id} value={f.id}>
                {f.nameKo}
              </option>
            ))}
          </select>
          <select value={test} onChange={(e) => setTest(e.target.value)}>
            <option value="">모든 테스트</option>
            {Object.entries(TEST_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <label className="inline">
            <input type="checkbox" checked={onlyPass} onChange={(e) => setOnlyPass(e.target.checked)} /> 합격만
          </label>
        </div>
        {shown.length === 0 ? (
          <Empty>기록이 없다.</Empty>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>날짜</th>
                  <th>악기</th>
                  <th>테스트</th>
                  <th>총점</th>
                  {RUBRIC.map((r) => (
                    <th key={r.key}>{r.label}</th>
                  ))}
                  <th>메모</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.id} className={cx(passes(r.scores) && 'pass')}>
                    <td>{fmtDate(r.createdAt)}</td>
                    <td>
                      <a href={href('i', r.instrument)}>{instrument(r.instrument)?.nameKo ?? r.instrument}</a>
                    </td>
                    <td>{TEST_LABEL[r.test] ?? r.test}</td>
                    <td>
                      <span className={cx('score-pill', passes(r.scores) ? 'pass' : 'fail')}>{total(r.scores)}</span>
                    </td>
                    {RUBRIC.map((k) => (
                      <td key={k.key}>{r.scores[k.key]}</td>
                    ))}
                    <td className="small">{r.note}</td>
                    <td>
                      {r.sunoUrl && (
                        <a href={r.sunoUrl} target="_blank" rel="noreferrer">
                          Suno ↗
                        </a>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
    </div>
  );
}
