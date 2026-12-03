import { useEffect, useRef, useState } from 'react';
import { href, navigate, useRoute } from './lib/router';
import { StoreProvider, useStore } from './lib/store';
import { cx } from './lib/util';
import { Home } from './pages/Home';
import { FamilyPage } from './pages/FamilyPage';
import { InstrumentPage } from './pages/instrument/InstrumentPage';
import { Compare, Curriculum } from './pages/Curriculum';
import { Atlas } from './pages/Atlas';
import { Quiz } from './pages/Quiz';
import { Evaluations } from './pages/Evaluations';
import { SettingsPage } from './pages/Settings';
import { Player } from './components/Player';
import { HistoryControls } from './components/HistoryControls';
import { EnvToggle } from './components/EnvToggle';
import { HistoryPage } from './pages/HistoryPage';
import { CoursesPage } from './pages/CoursesPage';
import { ProjectPage } from './pages/ProjectPage';
import { LessonPage, StudyDocPage, StylesHome } from './pages/StylesPage';

const NAV = [
  { id: '', label: '대시보드' },
  { id: 'curriculum', label: '커리큘럼' },
  { id: 'styles', label: '양식 스터디' },
  { id: 'courses', label: '실습 코스' },
  { id: 'atlas', label: 'Logic 아틀라스' },
  { id: 'quiz', label: '블라인드 테스트' },
  { id: 'evals', label: '평가 기록' },
  { id: 'history', label: '기록·복원' },
  { id: 'settings', label: '설정' },
];

export function App() {
  return (
    <StoreProvider>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const parts = useRoute();
  const [head = '', a = '', b = ''] = parts;
  return (
    <>
      <header className="topbar">
        <a className="brand" href={href()}>
          <img className="brand-icon" src="/icons/icon-192.png" alt="" />
          Instrument Lab
        </a>
        <nav>
          {NAV.map((n) => (
            <a key={n.id} href={href(...(n.id ? [n.id] : []))} className={cx(head === n.id || (n.id === 'curriculum' && head === 'compare') || (n.id === 'courses' && head === 'project') || (n.id === 'styles' && head === 'style') ? 'on' : '')}>
              {n.label}
            </a>
          ))}
        </nav>
        <HistoryControls />
        <EnvToggle />
        <Search />
      </header>
      {head === 'i' ? (
        <InstrumentPage key={a} id={a} tab={b || 'overview'} />
      ) : head === 'family' ? (
        <FamilyPage id={a} />
      ) : head === 'curriculum' ? (
        <Curriculum />
      ) : head === 'compare' ? (
        <Compare stage={Number(a)} />
      ) : head === 'atlas' ? (
        <Atlas key={b} focus={a === 'focus' ? b : undefined} />
      ) : head === 'quiz' ? (
        <Quiz key={a} initialScope={a || 'all'} />
      ) : head === 'evals' ? (
        <Evaluations />
      ) : head === 'settings' ? (
        <SettingsPage />
      ) : head === 'history' ? (
        <HistoryPage />
      ) : head === 'styles' ? (
        a === 'doc' ? <StudyDocPage key={b} file={b} /> : <StylesHome />
      ) : head === 'style' ? (
        <LessonPage key={a} id={a} />
      ) : head === 'courses' ? (
        <CoursesPage />
      ) : head === 'project' ? (
        <ProjectPage key={a} id={a} stage={b || 'intent'} />
      ) : (
        <Home />
      )}
      <Player parts={parts} />
    </>
  );
}

/** ⌘K 로 악기 빠르게 찾기 */
function Search() {
  const { catalog } = useStore();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);
  const needle = q.trim().toLowerCase();
  const hits = needle
    ? catalog.instruments.filter((i) => [i.nameKo, i.nameEn, i.id, ...i.aka].some((s) => s.toLowerCase().includes(needle))).slice(0, 8)
    : [];
  const go = (id: string) => {
    navigate(['i', id]);
    setQ('');
    setOpen(false);
    input.current?.blur();
  };
  return (
    <div className="search">
      <input
        ref={input}
        placeholder="악기 찾기 ⌘K"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        onKeyDown={(e) => {
          const first = hits[0];
          if (e.key === 'Enter' && first) go(first.id);
          if (e.key === 'Escape') e.currentTarget.blur();
        }}
      />
      {open && hits.length > 0 && (
        <ul className="search-hits">
          {hits.map((i) => (
            <li key={i.id}>
              <button onMouseDown={() => go(i.id)}>
                {i.nameKo} <span className="muted small">{i.nameEn}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
