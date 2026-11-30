import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { buildScorePrompt } from '../../../shared/prompts';
import { PPQ } from '../../../shared/smf';
import {
  KEY_TONICS,
  KeyTonicSchema,
  MeterSchema,
  ModeSchema,
  PATTERNS,
  PRESETS,
  PatternIdSchema,
  SECTION_TAGS,
  SUPPORTED_SUFFIXES,
  ScoreSchema,
  SectionTagSchema,
  compile,
  defaultPattern,
  defaultScore,
  diatonicChords,
  displayChord,
  isPitched,
  newId,
  noteName,
  parseChart,
  patternsFor,
  prefersFlats,
  presetChart,
  romanOf,
  scoreMidi,
  scoreSummary,
  ticksToSeconds,
  tonicFromPc,
  tonicPc,
  transposeChart,
  type Compiled,
  type Part,
  type Score,
  type Section as ScoreSection,
} from '../../../shared/score';
import type { LibFile, SunoRoute } from '../../../shared/schema';
import { FileList, GenerationForm, GenerationLog, ROUTE_LABEL, UploadZone } from '../../components/lab';
import { CopyBox, Empty, Section, Segmented } from '../../components/ui';
import { api } from '../../lib/api';
import { useStore } from '../../lib/store';
import { Previewer, downloadBlob, renderWav, toPlayNotes, voiceFor } from '../../lib/synth';
import { draftGeneration, scoreDrafts as drafts } from '../../lib/drafts';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';

const GENRES = ['cinematic orchestral', 'classical chamber', 'acoustic folk', 'jazz ballad', 'lo-fi hip hop', 'ambient', 'bossa nova', 'k-pop ballad'];
const MOODS = ['melancholic', 'warm', 'uplifting', 'dreamy', 'tense', 'calm', 'nostalgic', 'epic'];

type Route = Exclude<SunoRoute, ''>;
const ROUTE_OPTIONS: readonly { id: Route; label: string; title: string }[] = [
  { id: 'midi', label: 'MIDI → Simple', title: '음표와 타이밍을 MIDI로 고정한다 (Pro·Premier, Simple Mode)' },
  { id: 'cover', label: '가이드 WAV → Cover', title: '렌더링한 음원의 선율을 지키며 스타일을 바꾼다' },
  { id: 'custom', label: '텍스트 → Custom', title: 'Style·Lyrics 태그만으로 코드를 요청한다 (비교 기준)' },
];

function initialScore(insId: string, saved: unknown, fallback: () => Score): Score {
  const draft = drafts.get(insId);
  if (draft) return draft;
  const parsed = ScoreSchema.safeParse(saved);
  return parsed.success ? parsed.data : fallback();
}

export function ChordLabTab({ ins, data, refresh, prompt, setPrompt }: TabProps) {
  const { catalog } = useStore();
  // store.instrument는 개요가 새로 고쳐질 때마다 새로 만들어지므로, 재생이 끊기지 않게 카탈로그에만 묶인 조회를 쓴다
  const instrument = useMemo(() => {
    const byId = new Map(catalog.instruments.map((i) => [i.id, i]));
    return (id: string) => byId.get(id);
  }, [catalog]);
  const [score, setScoreState] = useState<Score>(() => initialScore(ins.id, data.lab.score, () => defaultScore(ins, prompt.bpm)));
  const [saveState, setSaveState] = useState<'saved' | 'pending' | 'error'>('saved');
  const [focus, setFocus] = useState<string>(score.sections[0]?.id ?? '');
  const [sevenths, setSevenths] = useState(false);
  const [route, setRoute] = useState<Route>('midi');
  const [loop, setLoop] = useState(true);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(-1);
  const [rendering, setRendering] = useState(false);
  const [evaluating, setEvaluating] = useState<null | { file?: string }>(null);
  const player = useRef(new Previewer());
  const playhead = useRef<HTMLDivElement>(null);

  const dirty = useRef(false);
  const generation = useRef(draftGeneration());
  const setScore = useCallback(
    (next: Score) => {
      drafts.set(ins.id, next);
      dirty.current = true;
      setScoreState(next);
      setSaveState('pending');
    },
    [ins.id],
  );

  // 편집이 멈추면 저장한다. 탭을 떠날 때 남은 편집도 저장한다
  const latest = useRef(score);
  latest.current = score;
  useEffect(() => {
    if (saveState !== 'pending') return;
    const t = setTimeout(() => {
      if (draftGeneration() !== generation.current) return;
      const sent = latest.current;
      api
        .saveScore(ins.id, sent)
        .then(() => {
          if (latest.current === sent) dirty.current = false;
          setSaveState('saved');
        })
        .catch(() => setSaveState('error'));
    }, 700);
    return () => clearTimeout(t);
  }, [score, saveState, ins.id]);
  useEffect(() => {
    const p = player.current;
    return () => {
      p.stop();
      if (dirty.current && draftGeneration() === generation.current) void api.saveScore(ins.id, latest.current).catch(() => undefined);
    };
  }, [ins.id]);

  const flats = prefersFlats(score.key.tonic, score.key.mode);
  // 장르·분위기를 타이핑할 때마다 재생이 처음부터 다시 걸리지 않도록 음에 영향을 주는 필드에만 반응한다
  const { key, bpm, meter, sections, parts, voiceLeading } = score;
  const compiled = useMemo(
    () => compile({ key, bpm, meter, sections, parts, voiceLeading, genre: '', mood: '' }, instrument),
    [key, bpm, meter, sections, parts, voiceLeading, instrument],
  );
  const built = useMemo(() => buildScorePrompt(score, catalog.instruments, prompt.excludeConfusable), [score, catalog.instruments, prompt.excludeConfusable]);
  const voices = useMemo(() => score.parts.map((p) => voiceFor(instrument(p.instrument))), [score.parts, instrument]);
  const totalSec = ticksToSeconds(compiled.totalTicks, score.bpm);
  const fileStem = `${ins.id}-${score.key.tonic}${score.key.mode === 'minor' ? 'm' : ''}-${score.bpm}bpm`;

  const play = useCallback(
    (fromTick: number) => {
      const notes = toPlayNotes(compiled.notes, score.bpm);
      player.current.start(notes, voices, {
        from: ticksToSeconds(fromTick, score.bpm),
        total: totalSec,
        loop,
        onEnd: () => {
          setPlaying(false);
          setCurrent(-1);
        },
      });
      setPlaying(true);
    },
    [compiled, score.bpm, voices, totalSec, loop],
  );
  const stop = useCallback(() => {
    player.current.stop();
    setPlaying(false);
    setCurrent(-1);
  }, []);

  // 재생 중에 차트·BPM·편성을 바꾸면 지금 마디부터 바로 다시 들려준다
  const replayRef = useRef(play);
  useEffect(() => {
    if (replayRef.current === play) return;
    replayRef.current = play;
    const pos = player.current.position();
    if (pos === null) return;
    const tick = (pos * score.bpm * PPQ) / 60;
    const bar = [...compiled.bars].reverse().find((b) => b.tick <= tick + 1);
    play(bar?.tick ?? 0);
  }, [play, compiled, score.bpm]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0;
    const step = () => {
      const pos = player.current.position();
      if (pos !== null && compiled.totalTicks > 0) {
        const tick = (pos * score.bpm * PPQ) / 60;
        if (playhead.current) playhead.current.style.left = `${Math.min(100, (tick / compiled.totalTicks) * 100)}%`;
        const idx = compiled.slots.findIndex((s) => tick >= s.start && tick < s.start + s.dur);
        setCurrent((prev) => (prev === idx ? prev : idx));
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, compiled, score.bpm]);

  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target;
      if (e.code !== 'Space' || (el instanceof HTMLElement && el.closest('input, textarea, select, button'))) return;
      e.preventDefault();
      if (player.current.playing) stop();
      else play(0);
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [play, stop]);

  if (!isPitched(ins)) {
    return (
      <Section title="코드 랩">
        <Empty>음높이가 없는 악기라 코드 진행을 연주할 수 없다. 리듬 테스트는 T1~T5와 MIDI 템플릿에서 한다.</Empty>
      </Section>
    );
  }

  const updateSection = (id: string, patch: Partial<ScoreSection>) =>
    setScore({ ...score, sections: score.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  const updatePart = (id: string, patch: Partial<Part>) => setScore({ ...score, parts: score.parts.map((p) => (p.id === id ? { ...p, ...patch } : p)) });

  const transpose = (semis: number) => {
    const tonic = tonicFromPc(tonicPc(score.key.tonic) + semis);
    const nextFlats = prefersFlats(tonic, score.key.mode);
    setScore({ ...score, key: { ...score.key, tonic }, sections: score.sections.map((s) => ({ ...s, chart: transposeChart(s.chart, semis, nextFlats) })) });
  };

  const insert = (symbol: string, sameBar: boolean) => {
    const target = score.sections.find((s) => s.id === focus) ?? score.sections[0];
    if (!target) return;
    const base = target.chart.trimEnd();
    const chart = base.length === 0 || base.endsWith('|') ? `${base} ${symbol}`.trim() : sameBar ? `${base} ${symbol}` : `${base} | ${symbol}`;
    updateSection(target.id, { chart });
  };

  const gens = data.lab.generations.filter((g) => g.test === 'chords');
  const files = data.files.filter((f) => f.slot === 'chords');
  const suno = files.filter((f) => f.source === 'suno');
  const mine = files.filter((f) => f.source === 'mine');
  const done = data.lab.checklist.chords === true;
  const hasMelody = score.parts.some((p) => p.pattern === 'melody' && !p.muted);
  const includesSelf = score.parts.some((p) => p.instrument === ins.id && !p.muted);

  const downloadMidi = () => {
    const bytes = scoreMidi(score, compiled, instrument);
    downloadBlob(new Blob([bytes.slice()], { type: 'audio/midi' }), `${fileStem}.mid`);
  };
  const downloadWav = async () => {
    setRendering(true);
    try {
      const blob = await renderWav(toPlayNotes(compiled.notes, score.bpm), voices, totalSec);
      downloadBlob(blob, `${fileStem}-guide.wav`);
    } finally {
      setRendering(false);
    }
  };

  return (
    <div className="stack chordlab">
      <Section
        title="진행 설정"
        sub="여기서 정한 조·BPM·코드가 미리듣기, MIDI, 가이드 WAV, Suno 프롬프트에 똑같이 들어간다."
        actions={<span className={cx('badge', saveState === 'error' ? 'fail' : saveState === 'pending' ? 'ghost' : 'pass')}>{saveState === 'error' ? '저장 실패' : saveState === 'pending' ? '저장 대기' : '저장됨'}</span>}
      >
        <div className="cl-controls">
          <div className="cl-field">
            <span className="cl-label">조 <span className="muted small">(바꾸면 코드도 함께 이조)</span></span>
            <div className="row gap">
              <button className="btn small" onClick={() => transpose(-1)} title="반음 내리기">
                ♭
              </button>
              <select
                value={score.key.tonic}
                onChange={(e) => {
                  const t = KeyTonicSchema.safeParse(e.target.value);
                  if (t.success) transpose(((tonicPc(t.data) - tonicPc(score.key.tonic) + 18) % 12) - 6);
                }}
              >
                {KEY_TONICS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
              <button className="btn small" onClick={() => transpose(1)} title="반음 올리기">
                ♯
              </button>
              <Segmented
                value={score.key.mode}
                options={[
                  { id: 'major', label: '장조' },
                  { id: 'minor', label: '단조' },
                ]}
                onChange={(v) => {
                  const m = ModeSchema.safeParse(v);
                  if (m.success) setScore({ ...score, key: { ...score.key, mode: m.data } });
                }}
              />
            </div>
          </div>
          <div className="cl-field">
            <span className="cl-label">BPM</span>
            <div className="row gap">
              <button className="btn small" onClick={() => setScore({ ...score, bpm: Math.max(40, score.bpm - 1) })}>
                −
              </button>
              <input
                className="bpm-input"
                type="number"
                min={40}
                max={220}
                value={score.bpm}
                onChange={(e) => {
                  const n = Number(e.target.value);
                  if (Number.isInteger(n) && n >= 40 && n <= 220) setScore({ ...score, bpm: n });
                }}
              />
              <button className="btn small" onClick={() => setScore({ ...score, bpm: Math.min(220, score.bpm + 1) })}>
                +
              </button>
            </div>
          </div>
          <div className="cl-field">
            <span className="cl-label">박자</span>
            <Segmented
              value={score.meter}
              options={MeterSchema.options.map((m) => ({ id: m, label: m }))}
              onChange={(v) => {
                const m = MeterSchema.safeParse(v);
                if (m.success) setScore({ ...score, meter: m.data });
              }}
            />
          </div>
          <label className="cl-field inline">
            <input type="checkbox" checked={score.voiceLeading} onChange={(e) => setScore({ ...score, voiceLeading: e.target.checked })} />
            보이스 리딩 <span className="muted small">앞 화음에서 가장 적게 움직이는 자리바꿈</span>
          </label>
        </div>
      </Section>

      <Section
        title="코드 차트"
        sub={
          <>
            마디는 <code>|</code>, 한 마디에 코드 둘은 공백, <code>.</code> 앞 코드 연장, <code>%</code> 앞 코드 다시 치기, <code>NC</code> 쉼. 마디를 누르면 거기부터 듣는다. 스페이스로 재생·정지.
          </>
        }
        actions={
          <>
            <button className={cx('btn small', playing ? 'ok' : 'primary')} onClick={() => (playing ? stop() : play(0))}>
              {playing ? '■ 정지' : '▶ 처음부터'}
            </button>
            <button className={cx('chip toggle', loop && 'on')} onClick={() => setLoop(!loop)} title="끝나면 처음부터 다시">
              반복
            </button>
          </>
        }
      >
        <div className="cl-palette">
          <span className="muted small">{score.key.tonic} {score.key.mode === 'major' ? '장조' : '단조'} 다이아토닉 — 클릭은 새 마디, Shift+클릭은 같은 마디</span>
          <div className="chips">
            {diatonicChords(score.key, sevenths).map((c) => (
              <button key={c.symbol + c.roman} className="chip toggle cl-chord-btn" onClick={(e) => insert(c.symbol, e.shiftKey)} title={c.roman}>
                <strong>{c.symbol}</strong>
                <span className="muted small">{c.roman}</span>
              </button>
            ))}
            <button className={cx('chip toggle', sevenths && 'on')} onClick={() => setSevenths(!sevenths)}>
              7th
            </button>
          </div>
          <label className="cl-preset">
            <span className="muted small">진행 프리셋 → 선택한 섹션</span>
            <select
              value=""
              onChange={(e) => {
                const p = PRESETS.find((x) => x.id === e.target.value);
                const target = score.sections.find((s) => s.id === focus) ?? score.sections[0];
                if (!p || !target) return;
                const next = { ...score, key: { ...score.key, mode: p.mode } };
                setScore({ ...next, sections: next.sections.map((s) => (s.id === target.id ? { ...s, chart: presetChart(p, score.key.tonic) } : s)) });
              }}
            >
              <option value="">고르기…</option>
              {PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.ko}
                </option>
              ))}
            </select>
          </label>
        </div>

        <ol className="cl-sections">
          {score.sections.map((sec, si) => (
            <SectionRow
              key={sec.id}
              section={sec}
              index={si}
              count={score.sections.length}
              focused={sec.id === focus}
              compiled={compiled}
              score={score}
              current={current}
              flats={flats}
              onFocus={() => setFocus(sec.id)}
              onChange={(patch) => updateSection(sec.id, patch)}
              onMove={(d) => {
                const arr = [...score.sections];
                const [it] = arr.splice(si, 1);
                if (!it) return;
                arr.splice(si + d, 0, it);
                setScore({ ...score, sections: arr });
              }}
              onRemove={() => setScore({ ...score, sections: score.sections.filter((s) => s.id !== sec.id) })}
              onPlayBar={(tick) => play(tick)}
            />
          ))}
        </ol>
        <div className="row gap">
          <button
            className="btn small"
            disabled={score.sections.length >= 16}
            onClick={() => {
              const last = score.sections[score.sections.length - 1];
              const sec: ScoreSection = { id: newId('s'), tag: 'Chorus', chart: last?.chart ?? '', repeat: 1 };
              setScore({ ...score, sections: [...score.sections, sec] });
              setFocus(sec.id);
            }}
          >
            + 섹션
          </button>
          <span className="muted small">지원 성질: 장3화음(접미사 없음) · {SUPPORTED_SUFFIXES.join(' · ')} · 슬래시 코드(C/E)</span>
        </div>
      </Section>

      <Section
        title="편성"
        sub={built.solo ? '독주 — 악기 순도를 지키도록 Exclude가 합주·반주를 막는다.' : `편성 ${score.parts.filter((p) => !p.muted).length}파트 — 들어간 악기는 Exclude에서 빼고, 합주를 막는 금지어도 걷어낸다.`}
      >
        {!includesSelf && <p className="callout warn">이 페이지의 악기({ins.nameKo})가 편성에 없다. 이 악기를 익히는 실험이면 파트로 넣는다.</p>}
        <ul className="cl-parts">
          {score.parts.map((p, pi) => (
            <PartRow
              key={p.id}
              part={p}
              index={pi}
              removable={score.parts.length > 1}
              onChange={(patch) => updatePart(p.id, patch)}
              onRemove={() => setScore({ ...score, parts: score.parts.filter((x) => x.id !== p.id) })}
            />
          ))}
        </ul>
        <button
          className="btn small"
          disabled={score.parts.length >= 4}
          onClick={() => setScore({ ...score, parts: [...score.parts, { id: newId('p'), instrument: ins.id, pattern: 'melody', octave: 0, velocity: 92, muted: false }] })}
        >
          + 파트
        </button>
      </Section>

      <Section
        title="미리듣기 · 내보내기"
        sub={`${compiled.bars.length}마디 · ${Math.floor(totalSec / 60)}:${String(Math.round(totalSec % 60)).padStart(2, '0')} · 음표 ${compiled.notes.length}개. 미리듣기와 가이드 WAV는 오실레이터 소리라 실제 음색이 아니다 — 코드·리듬·선율 확인용이다.`}
        actions={
          <>
            <button className="btn small" onClick={downloadMidi}>
              .mid 받기
            </button>
            <button className="btn small" onClick={() => void downloadWav()} disabled={rendering || compiled.notes.length === 0}>
              {rendering ? '렌더링 중…' : '가이드 .wav 받기'}
            </button>
          </>
        }
      >
        <PianoRoll compiled={compiled} current={current} playhead={playhead} playing={playing} onSeek={(tick) => play(tick)} />
        <div className="chips small">
          {score.parts.map((p, i) => (
            <span key={p.id} className="chip">
              <span className="cl-swatch" style={{ background: partColor(i) }} />
              {instrument(p.instrument)?.nameKo ?? p.instrument} · {PATTERNS.find((x) => x.id === p.pattern)?.ko}
              {p.muted ? ' (음소거)' : ''}
            </span>
          ))}
        </div>
        <p className="muted small">
          MIDI는 파트마다 트랙이 나뉘고, 섹션 마커와 코드 이름이 들어 있다. Logic에 끌어다 놓고 패치를 고른 뒤 bounce하면 실제 악기 음색의 가이드가 된다(파일명을 패치 이름으로 시작하면 Logic 패치 탭에도 붙는다).
        </p>
      </Section>

      <Section title="Suno로 보내기" sub="세 갈래 모두 같은 진행에서 만든다. 같은 진행을 갈래만 바꿔 생성하고 아래에서 코드 유지를 비교한다.">
        <Segmented value={route} options={ROUTE_OPTIONS} onChange={setRoute} />
        <div className="cl-style-inputs">
          <label>
            장르
            <input value={score.genre} placeholder="cinematic orchestral" onChange={(e) => setScore({ ...score, genre: e.target.value })} />
            <div className="chips small">
              {GENRES.map((g) => (
                <button key={g} className={cx('chip toggle', score.genre === g && 'on')} onClick={() => setScore({ ...score, genre: score.genre === g ? '' : g })}>
                  {g}
                </button>
              ))}
            </div>
          </label>
          <label>
            분위기
            <input value={score.mood} placeholder="melancholic" onChange={(e) => setScore({ ...score, mood: e.target.value })} />
            <div className="chips small">
              {MOODS.map((m) => (
                <button key={m} className={cx('chip toggle', score.mood === m && 'on')} onClick={() => setScore({ ...score, mood: score.mood === m ? '' : m })}>
                  {m}
                </button>
              ))}
            </div>
          </label>
        </div>
        {route === 'midi' && (
          <>
            <ol className="steps">
              <li>
                <button className="btn small" onClick={downloadMidi}>
                  .mid 받기
                </button>{' '}
                를 누른다.
              </li>
              <li>Suno Create의 Simple Mode에서 + 메뉴 → MIDI로 올리거나 파일을 끌어다 놓는다 (Pro·Premier).</li>
              <li>아래 설명을 붙여 넣고 생성한다. MIDI가 음표와 타이밍을, 설명이 음색과 연주 방식을 정한다.</li>
              <li>MIDI는 아직 Custom Mode에서 쓸 수 없어 Exclude·Lyrics를 함께 넣을 수 없다. 악기 순도는 설명 문장으로만 지킨다.</li>
            </ol>
            <CopyBox label="Song description (Simple Mode)" text={built.simple} rows={4} />
          </>
        )}
        {route === 'cover' && (
          <>
            {!hasMelody && <p className="callout">Cover는 선율을 지키는 것이 공식 기능이고 코드 유지는 보장되지 않는다. 편성에 가이드 선율 파트를 넣어 두면 코드를 붙잡는 닻이 된다.</p>}
            <ol className="steps">
              <li>
                <button className="btn small" onClick={() => void downloadWav()} disabled={rendering}>
                  {rendering ? '렌더링 중…' : '가이드 .wav 받기'}
                </button>{' '}
                를 누른다. 실제 음색을 원하면 같은 MIDI를 Logic에서 bounce한 파일을 써도 된다.
              </li>
              <li>Suno Create에서 Upload Audio로 올리고 Cover를 고른다 (Pro·Premier, 최대 8분).</li>
              <li>Custom 칸에 Style, Lyrics, Exclude를 붙여 넣는다. Audio Influence 같은 원음 반영 옵션은 높게 둔다.</li>
              <li>Suno 안에서 듣기만 하면 월 다운로드 한도를 쓰지 않는다. 좋은 결과만 내려받는다.</li>
            </ol>
            <CopyBox label="Style of Music" text={built.style} limit={1000} rows={3} />
            <CopyBox label="Lyrics (구조·코드 태그)" text={built.lyrics} rows={Math.min(10, built.lyrics.split('\n').length + 1)} />
            <CopyBox label="Exclude" text={built.exclude} rows={2} />
            <Dropped items={built.dropped} />
          </>
        )}
        {route === 'custom' && (
          <>
            <ol className="steps">
              <li>Suno Create → Custom Mode에서 Instrumental을 켠다.</li>
              <li>Style, Lyrics, Exclude를 붙여 넣고 생성한다.</li>
              <li>텍스트만으로는 코드 진행을 지킬 때도 있고 아닐 때도 있다. MIDI·Cover 결과와 비교하는 기준선으로 쓴다.</li>
            </ol>
            <CopyBox label="Style of Music" text={built.style} limit={1000} rows={3} />
            <CopyBox label="Lyrics (구조·코드 태그)" text={built.lyrics} rows={Math.min(10, built.lyrics.split('\n').length + 1)} />
            <CopyBox label="Exclude" text={built.exclude} rows={2} />
            <Dropped items={built.dropped} />
          </>
        )}
        <label className="inline small">
          <input type="checkbox" checked={prompt.excludeConfusable} onChange={(e) => setPrompt({ ...prompt, excludeConfusable: e.target.checked })} />
          헷갈리는 악기도 Exclude에 넣기
        </label>
        <p className="muted small">Suno가 코드·템포·편성을 정확히 지킨다는 보장은 없다. 결과는 반드시 귀로 검증하고 코드 유지 점수를 남긴다.</p>
      </Section>

      <Section title="결과물" sub="Suno 결과와 같은 진행을 직접 연주한 녹음을 나란히 둔다.">
        <div className="grid-2">
          <div>
            <h4>Suno 결과</h4>
            <UploadZone ins={ins} slot="chords" source="suno" onDone={refresh} label="Suno 다운로드 파일을 여기로" />
            <FileList ins={ins} files={suno} onChange={refresh} onEvaluate={(f: LibFile) => setEvaluating({ file: f.rel })} empty="다운로드한 결과가 없습니다." />
          </div>
          <div>
            <h4>내 연주</h4>
            <UploadZone ins={ins} slot="chords" source="mine" onDone={refresh} label="같은 진행을 직접 연주한 bounce를 여기로" />
            <FileList ins={ins} files={mine} onChange={refresh} empty="같은 진행을 MIDI controller로 직접 연주해 보세요." />
          </div>
        </div>
      </Section>

      <Section
        title="생성 기록 · 코드 유지 평가"
        sub={<RouteStats gens={gens} />}
        actions={
          !evaluating && (
            <button className="btn small primary" onClick={() => setEvaluating({})}>
              + 생성 기록 추가
            </button>
          )
        }
      >
        {evaluating && (
          <GenerationForm
            key={`${route}-${evaluating.file ?? ''}`}
            ins={ins}
            test="chords"
            style={route === 'midi' ? built.simple : built.style}
            exclude={route === 'midi' ? '' : built.exclude}
            files={files}
            initialFile={evaluating.file}
            chords={{ route, lyrics: route === 'midi' ? '' : built.lyrics, chart: scoreSummary(score) }}
            onSaved={() => {
              setEvaluating(null);
              refresh();
            }}
            onCancel={() => setEvaluating(null)}
          />
        )}
        <GenerationLog ins={ins} generations={gens} files={data.files} onChange={refresh} />
      </Section>

      <label className={cx('conquer', done && 'on')}>
        <input
          type="checkbox"
          checked={done}
          onChange={async (e) => {
            await api.setChecklist(ins.id, 'chords', e.target.checked);
            refresh();
          }}
        />
        <span>
          <strong>코드 랩 정복 완료</strong>
          <span className="muted small"> 정한 진행이 지켜진 결과를 얻고, 이 악기가 그 진행에서 어떤 역할을 하는지 귀로 설명할 수 있으면 체크한다.</span>
        </span>
      </label>
    </div>
  );
}

function Dropped({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return <p className="muted small">편성·장르와 부딪혀 Exclude에서 뺀 항목: {items.join(', ')}</p>;
}

function partColor(i: number): string {
  return `oklch(74% 0.15 calc(var(--hue) + ${i * 85}))`;
}

function RouteStats({ gens }: { gens: { route: SunoRoute; chordHold: number }[] }) {
  const rows = ROUTE_OPTIONS.map((r) => {
    const rated = gens.filter((g) => g.route === r.id && g.chordHold > 0);
    const avg = rated.length > 0 ? rated.reduce((n, g) => n + g.chordHold, 0) / rated.length : null;
    return { r, n: rated.length, avg };
  }).filter((x) => x.n > 0);
  if (rows.length === 0) return <>결과마다 코드 유지 점수를 남기면 갈래별 평균이 여기에 쌓인다.</>;
  return (
    <>
      코드 유지 평균 —{' '}
      {rows.map((x, i) => (
        <span key={x.r.id}>
          {i > 0 && ' · '}
          {ROUTE_LABEL[x.r.id]} <strong>{x.avg?.toFixed(1)}</strong>/5 ({x.n}건)
        </span>
      ))}
    </>
  );
}

function SectionRow({
  section,
  index,
  count,
  focused,
  compiled,
  score,
  current,
  flats,
  onFocus,
  onChange,
  onMove,
  onRemove,
  onPlayBar,
}: {
  section: ScoreSection;
  index: number;
  count: number;
  focused: boolean;
  compiled: Compiled;
  score: Score;
  current: number;
  flats: boolean;
  onFocus: () => void;
  onChange: (patch: Partial<ScoreSection>) => void;
  onMove: (d: number) => void;
  onRemove: () => void;
  onPlayBar: (tick: number) => void;
}) {
  const tokens = parseChart(section.chart);
  const errors = tokens.flat().flatMap((t) => (t.kind === 'error' ? [t.message] : []));
  const currentSlot = compiled.slots[current];
  const firstBars = compiled.bars.filter((b) => b.section === index && b.pass === 0);
  return (
    <li className={cx('cl-section', focused && 'focused')} onClick={onFocus}>
      <div className="cl-section-head">
        <select
          value={section.tag}
          onChange={(e) => {
            const t = SectionTagSchema.safeParse(e.target.value);
            if (t.success) onChange({ tag: t.data });
          }}
        >
          {SECTION_TAGS.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <label className="inline small">
          ×
          <input
            className="cl-repeat"
            type="number"
            min={1}
            max={8}
            value={section.repeat}
            onChange={(e) => {
              const n = Number(e.target.value);
              if (Number.isInteger(n) && n >= 1 && n <= 8) onChange({ repeat: n });
            }}
          />
        </label>
        <input className="cl-chart" value={section.chart} spellCheck={false} onFocus={onFocus} onChange={(e) => onChange({ chart: e.target.value })} placeholder="Fm | Db | Ab | Eb" />
        <span className="cl-section-actions">
          <button className="btn small ghost" disabled={index === 0} onClick={() => onMove(-1)} title="위로">
            ↑
          </button>
          <button className="btn small ghost" disabled={index === count - 1} onClick={() => onMove(1)} title="아래로">
            ↓
          </button>
          <button className="btn small ghost danger" disabled={count <= 1} onClick={onRemove} title="섹션 지우기">
            ✕
          </button>
        </span>
      </div>
      {errors.length > 0 && <p className="small cl-error">{errors.join(' · ')}</p>}
      <div className="cl-bars">
        {tokens.map((bar, bi) => {
          const mark = firstBars[bi];
          const playingHere = currentSlot !== undefined && currentSlot.section === index && currentSlot.bar === bi;
          return (
            <button key={bi} className={cx('cl-bar', playingHere && 'on')} onClick={() => mark && onPlayBar(mark.tick)} title="이 마디부터 듣기">
              <span className="cl-bar-num">{bi + 1}</span>
              {bar.map((tok, ti) => {
                if (tok.kind === 'error') return <span key={ti} className="cl-tok err">{tok.text}</span>;
                if (tok.kind === 'hold') return <span key={ti} className="cl-tok hold">·</span>;
                if (tok.kind === 'rest') return <span key={ti} className="cl-tok hold">N.C.</span>;
                if (tok.kind === 'repeat') return <span key={ti} className="cl-tok hold">%</span>;
                const at = mark ? Math.round(mark.tick + (ti * compiled.meter.barTicks) / bar.length) : -1;
                const slotIdx = compiled.slots.findIndex((s) => s.start === at);
                const v = compiled.voicings[0]?.[slotIdx];
                const notes = v ? [...(v.bass !== null ? [v.bass] : []), ...v.upper].map((n) => noteName(n, flats)).join(' ') : '';
                return (
                  <span key={ti} className="cl-tok" title={notes}>
                    <strong>{displayChord(tok.chord, flats)}</strong>
                    <span className="cl-roman">{romanOf(tok.chord, score.key)}</span>
                    {notes && <span className="cl-voicing">{notes}</span>}
                  </span>
                );
              })}
            </button>
          );
        })}
      </div>
    </li>
  );
}

function PartRow({ part, index, removable, onChange, onRemove }: { part: Part; index: number; removable: boolean; onChange: (patch: Partial<Part>) => void; onRemove: () => void }) {
  const { catalog, instrument } = useStore();
  const ins = instrument(part.instrument);
  const allowed = ins ? patternsFor(ins) : PATTERNS;
  return (
    <li className={cx('cl-part', part.muted && 'muted-part')}>
      <span className="cl-swatch" style={{ background: partColor(index) }} />
      <select
        value={part.instrument}
        onChange={(e) => {
          const next = instrument(e.target.value);
          if (!next) return;
          const ok = patternsFor(next).some((p) => p.id === part.pattern);
          onChange({ instrument: next.id, pattern: ok ? part.pattern : defaultPattern(next) });
        }}
      >
        {catalog.families.map((f) => (
          <optgroup key={f.id} label={f.nameKo}>
            {catalog.instruments
              .filter((i) => i.family === f.id && isPitched(i))
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.nameKo}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
      <select
        value={part.pattern}
        onChange={(e) => {
          const p = PatternIdSchema.safeParse(e.target.value);
          if (p.success) onChange({ pattern: p.data });
        }}
        title={PATTERNS.find((p) => p.id === part.pattern)?.desc}
      >
        {allowed.map((p) => (
          <option key={p.id} value={p.id}>
            {p.ko}
          </option>
        ))}
      </select>
      <span className="row gap-s small">
        옥타브
        <button className="btn small ghost" disabled={part.octave <= -2} onClick={() => onChange({ octave: part.octave - 1 })}>
          −
        </button>
        <strong>{part.octave > 0 ? `+${part.octave}` : part.octave}</strong>
        <button className="btn small ghost" disabled={part.octave >= 2} onClick={() => onChange({ octave: part.octave + 1 })}>
          +
        </button>
      </span>
      <label className="row gap-s small" title="세기">
        세기
        <input type="range" min={20} max={127} value={part.velocity} onChange={(e) => onChange({ velocity: Number(e.target.value) })} />
      </label>
      <label className="inline small">
        <input type="checkbox" checked={part.muted} onChange={(e) => onChange({ muted: e.target.checked })} />
        음소거
      </label>
      {removable && (
        <button className="btn small ghost danger" onClick={onRemove}>
          ✕
        </button>
      )}
      <span className="muted small cl-part-desc">
        {ins ? `${ins.range.low}–${ins.range.high} · sweet ${ins.range.sweetSpot}` : ''} · {PATTERNS.find((p) => p.id === part.pattern)?.desc}
      </span>
    </li>
  );
}

function PianoRoll({
  compiled,
  current,
  playhead,
  playing,
  onSeek,
}: {
  compiled: Compiled;
  current: number;
  playhead: RefObject<HTMLDivElement | null>;
  playing: boolean;
  onSeek: (tick: number) => void;
}) {
  if (compiled.notes.length === 0) return <Empty>연주할 음이 없다. 차트에 코드를 적고 편성에 파트를 둔다.</Empty>;
  const lo = compiled.notes.reduce((m, n) => Math.min(m, n.midi), 127) - 2;
  const hi = compiled.notes.reduce((m, n) => Math.max(m, n.midi), 0) + 2;
  const W = Math.max(1, compiled.totalTicks / (PPQ / 16));
  const H = (hi - lo + 1) * 4;
  const x = (tick: number) => tick / (PPQ / 16);
  const y = (midi: number) => (hi - midi) * 4;
  const slot = compiled.slots[current];
  return (
    <div
      className="cl-roll"
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const tick = ((e.clientX - r.left) / r.width) * compiled.totalTicks;
        const bar = [...compiled.bars].reverse().find((b) => b.tick <= tick);
        onSeek(bar?.tick ?? 0);
      }}
      title="누른 마디부터 듣기"
    >
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label="피아노 롤">
        {[...Array(hi - lo + 1).keys()].map((k) => (
          <rect key={k} x={0} y={k * 4} width={W} height={4} className={[1, 3, 6, 8, 10].includes((hi - k) % 12) ? 'roll-black' : 'roll-white'} />
        ))}
        {slot && <rect x={x(slot.start)} y={0} width={x(slot.dur)} height={H} className="roll-current" />}
        {compiled.bars.map((b, i) => (
          <line key={i} x1={x(b.tick)} x2={x(b.tick)} y1={0} y2={H} className={b.bar === 0 && b.pass === 0 ? 'roll-section' : 'roll-bar'} vectorEffect="non-scaling-stroke" />
        ))}
        {compiled.notes.map((n, i) => (
          <rect key={i} x={x(n.tick)} y={y(n.midi) + 0.4} width={Math.max(1, x(n.dur))} height={3.2} rx={0.8} style={{ fill: partColor(n.part), opacity: 0.45 + (n.vel / 127) * 0.55 }} />
        ))}
      </svg>
      <div ref={playhead} className={cx('cl-playhead', playing && 'on')} />
    </div>
  );
}
