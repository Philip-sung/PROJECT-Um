import { useEffect, useMemo, useState } from 'react';
import type { LogicPatchView } from '../../shared/api';
import { PatchNoteSchema, type PatchNote } from '../../shared/schema';
import { MIDI_KINDS } from '../../shared/midi-kinds';
import { Empty, ProgressBar, Section, Stars } from '../components/ui';
import { api, midiUrl } from '../lib/api';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { cx, shuffle } from '../lib/util';
import { FeelInput, PatchHeader } from './instrument/LogicTab';

/** 설계안에서 "설치"로 고른 라이브러리 */
const DEFAULT_CATEGORIES = ['Bass', 'Drum Kit', 'Guitar', 'Mallet', 'Orchestral', 'Percussion', 'Piano', 'Studio Horns', 'Studio Strings', 'World'];
const PAGE = 120;

export function Atlas({ focus }: { focus?: string }) {
  const { logic, loadLogic, setLogic, catalog } = useStore();
  const [err, setErr] = useState('');
  const [cats, setCats] = useState<string[]>(DEFAULT_CATEGORIES);
  const [q, setQ] = useState('');
  const [installedOnly, setInstalledOnly] = useState(false);
  const [unnoted, setUnnoted] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [cards, setCards] = useState(false);

  useEffect(() => {
    loadLogic().catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [loadLogic]);

  const usedBy = useMemo(() => {
    const m = new Map<string, { id: string; nameKo: string; hint: string }[]>();
    for (const i of catalog.instruments) for (const p of i.logic.patches) m.set(p.path, [...(m.get(p.path) ?? []), { id: i.id, nameKo: i.nameKo, hint: p.hint }]);
    return m;
  }, [catalog.instruments]);

  const categories = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of logic?.patches ?? []) counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    return [...counts].sort((a, b) => a[0].localeCompare(b[0]));
  }, [logic]);

  const notes = logic?.notes ?? {};
  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (logic?.patches ?? []).filter((p) => {
      if (!cats.includes(p.category)) return false;
      if (installedOnly && !p.installed) return false;
      if (unnoted && notes[p.path]?.feel) return false;
      if (needle && !`${p.path} ${notes[p.path]?.feel ?? ''}`.toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [logic, cats, q, installedOnly, unnoted, notes]);

  const save = async (path: string, patch: Partial<PatchNote>) => {
    const saved = await api.savePatchNote(path, patch);
    if (logic) setLogic({ ...logic, notes: { ...logic.notes, [path]: saved } });
  };

  if (err) return <div className="page error">{err}</div>;
  if (!logic) return <div className="page muted">Logic 패치 목록을 불러오는 중…</div>;

  const listened = filtered.filter((p) => notes[p.path]?.listened).length;
  const shown = filtered.slice(0, limit);

  return (
    <div className="page">
      <header className="fam-hero">
        <h1>Logic 음색 아틀라스</h1>
        <p className="lead">결국 Logic Pro로 곡을 쓰게 되므로, 패치 이름만 보고 소리가 떠오를 때까지 듣고 적는다. 메모는 악기 페이지의 Logic 탭과 공유된다.</p>
        <p className="muted small">
          {logic.logicApp} · Logic {logic.logicVersion} · 스캔 {logic.scannedAt.slice(0, 10)} · 전체 {logic.patches.length}개, 설치 {logic.patches.filter((p) => p.installed).length}개
        </p>
      </header>

      {focus && <FocusPatch path={focus} notes={notes} onSave={(path, n) => void save(path, n)} />}

      <Section
        title="필터"
        actions={
          <button className="btn primary" disabled={filtered.filter((p) => notes[p.path]?.feel).length < 2} onClick={() => setCards(true)}>
            플래시카드로 외우기
          </button>
        }
      >
        <div className="chips">
          {categories.map(([c, n]) => (
            <button key={c} className={cx('chip toggle', cats.includes(c) && 'on')} onClick={() => setCats(cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c])}>
              {c.replace(/^z01 /, '')} <span className="muted">{n}</span>
            </button>
          ))}
        </div>
        <div className="row gap wrap">
          <input placeholder="패치 이름·메모 검색" value={q} onChange={(e) => setQ(e.target.value)} />
          <label className="inline">
            <input type="checkbox" checked={installedOnly} onChange={(e) => setInstalledOnly(e.target.checked)} /> 설치된 것만
          </label>
          <label className="inline">
            <input type="checkbox" checked={unnoted} onChange={(e) => setUnnoted(e.target.checked)} /> 메모 안 한 것만
          </label>
          <button className="btn small ghost" onClick={() => setCats(DEFAULT_CATEGORIES)}>
            설치 권장 라이브러리
          </button>
        </div>
        <ProgressBar done={listened} total={filtered.length} label={`${listened}/${filtered.length} 청취`} />
      </Section>

      {cards && <Flashcards patches={filtered.filter((p) => notes[p.path]?.feel)} notes={notes} onClose={() => setCards(false)} />}

      {filtered.length === 0 ? (
        <Empty>조건에 맞는 패치가 없다.</Empty>
      ) : (
        <ul className="patches atlas">
          {shown.map((p) => {
            const note = notes[p.path] ?? PatchNoteSchema.parse({});
            const users = usedBy.get(p.path) ?? [];
            return (
              <li key={p.path} className={cx('patch', note.listened && 'listened', !p.installed && 'not-installed')}>
                <PatchHeader path={p.path} view={p} note={note} onSave={(n) => void save(p.path, n)} />
                <div className="row gap wrap small">
                  {p.articulations.length > 0 && <span className="badge ghost">Articulation {p.articulations.length}</span>}
                  {users.map((u) => (
                    <a key={u.id} className="badge link" href={href('i', u.id, 'logic')}>
                      {u.nameKo}
                    </a>
                  ))}
                </div>
                {users[0] && <p className="small muted">{users[0].hint}</p>}
                <FeelInput value={note.feel} onSave={(feel) => void save(p.path, { feel })} />
              </li>
            );
          })}
        </ul>
      )}
      {filtered.length > limit && (
        <button className="btn" onClick={() => setLimit(limit + PAGE)}>
          {filtered.length - limit}개 더 보기
        </button>
      )}
    </div>
  );
}

/** ▶ 플레이어의 Logic 경로가 여는 "지금 들을 패치" 카드 */
function FocusPatch({ path, notes, onSave }: { path: string; notes: Record<string, PatchNote>; onSave: (path: string, n: Partial<PatchNote>) => void }) {
  const { logic, catalog, settings } = useStore();
  const p = logic?.patches.find((x) => x.path === path);
  if (!p) return <Empty>패치를 찾을 수 없다: {path}</Empty>;
  const note = notes[path] ?? PatchNoteSchema.parse({});
  const users = catalog.instruments.filter((i) => i.logic.patches.some((x) => x.path === path));
  const midiFrom = users[0] ?? catalog.instruments.find((i) => i.id === 'piano');
  return (
    <section className="card focus-patch">
      <header className="card-head">
        <div>
          <span className="small muted">지금 들을 패치</span>
          <h2>{p.name}</h2>
          <span className="small muted">{p.path.split('/').join(' › ')}</span>
        </div>
        <span className={cx('badge', p.installed ? 'ok' : 'warn')}>{p.installed ? '설치됨' : '미설치'}</span>
      </header>
      <ol className="steps">
        <li>Logic에서 새 Software Instrument 트랙을 만들고 Library에서 위 경로의 패치를 고른다.</li>
        <li>아래 MIDI를 트랙에 끌어다 놓고 재생한다. 직접 MIDI controller로 쳐 봐도 된다.</li>
        <li>느낌을 한 줄로 적고 별점을 준 뒤, 아래 ▶ 버튼으로 다음 패치로 넘어간다.</li>
      </ol>
      {users.map((u) => (
        <p key={u.id} className="small">
          <a href={href('i', u.id, 'logic')}>{u.nameKo}</a> · {u.logic.patches.find((x) => x.path === path)?.hint}
        </p>
      ))}
      {p.articulations.length > 0 && (
        <div className="chips small">
          {p.articulations.map((a) => (
            <span key={a} className="chip">
              {a}
            </span>
          ))}
        </div>
      )}
      {midiFrom && (
        <div className="row gap wrap">
          {MIDI_KINDS.map((m) => (
            <a key={m.id} className="btn small" href={midiUrl(midiFrom.id, m.id, settings.defaultBpm)} download>
              ⬇ {m.ko}
            </a>
          ))}
          <span className="small muted">({midiFrom.nameKo} 음역 기준)</span>
        </div>
      )}
      <div className="row gap">
        <Stars value={note.rating} onChange={(rating) => onSave(path, { rating })} />
      </div>
      <FeelInput value={note.feel} onSave={(feel) => onSave(path, { feel })} />
    </section>
  );
}

function Flashcards({ patches, notes, onClose }: { patches: LogicPatchView[]; notes: Record<string, PatchNote>; onClose: () => void }) {
  const [deck] = useState(() => shuffle(patches));
  const [i, setI] = useState(0);
  const [reveal, setReveal] = useState(false);
  const [reverse, setReverse] = useState(false);
  const [known, setKnown] = useState(0);
  const p = deck[i % deck.length];
  if (!p) return null;
  const note = notes[p.path];
  const next = (ok: boolean) => {
    if (ok) setKnown(known + 1);
    setReveal(false);
    setI(i + 1);
  };
  return (
    <div className="modal" role="dialog" onClick={onClose}>
      <div className="flashcard" onClick={(e) => e.stopPropagation()}>
        <div className="row gap">
          <span className="muted small">
            {(i % deck.length) + 1}/{deck.length} · 맞힘 {known}
          </span>
          <label className="inline small">
            <input type="checkbox" checked={reverse} onChange={(e) => setReverse(e.target.checked)} /> 역방향 (느낌 → 이름)
          </label>
          <button className="btn small ghost" onClick={onClose}>
            닫기
          </button>
        </div>
        <div className="fc-front">
          {reverse ? <p className="fc-feel">{note?.feel}</p> : <h2>{p.name}</h2>}
          <span className="muted small">{p.category}</span>
        </div>
        {reveal ? (
          <div className="fc-back">
            {reverse ? <h2>{p.name}</h2> : <p className="fc-feel">{note?.feel}</p>}
            <span className="muted small">{p.path}</span>
            {p.articulations.length > 0 && <p className="small muted">{p.articulations.join(' · ')}</p>}
            <div className="row gap">
              <button className="btn primary" onClick={() => next(true)}>
                떠올렸다
              </button>
              <button className="btn" onClick={() => next(false)}>
                못 떠올렸다
              </button>
            </div>
          </div>
        ) : (
          <button className="btn primary" onClick={() => setReveal(true)}>
            {reverse ? '어떤 패치일까?' : '어떤 소리였지? 떠올린 뒤 확인'}
          </button>
        )}
      </div>
    </div>
  );
}
