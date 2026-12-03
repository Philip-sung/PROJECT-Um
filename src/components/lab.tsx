import { useRef, useState } from 'react';
import { fileUrl } from '../../shared/api';
import { MIDI_KINDS } from '../../shared/midi-kinds';
import { SLOT_DIRS, TEST_SLOTS } from '../../shared/slots';
import { SlotIdSchema, SunoRouteSchema, type Generation, type GenerationInput, type Instrument, type LibFile, type Scores, type SlotId, type SunoRoute } from '../../shared/schema';
import { api } from '../lib/api';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { cx, fmtDate, fmtSize } from '../lib/util';
import { Empty } from './ui';

// ── 업로드 ──────────────────────────────────────────────────

export function UploadZone({
  ins,
  slot,
  source,
  prefix,
  onDone,
  compact,
  label,
}: {
  ins: Instrument;
  slot: SlotId;
  source: 'suno' | 'mine';
  prefix?: string;
  onDone: () => void;
  compact?: boolean;
  label?: string;
}) {
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const send = async (files: File[]) => {
    if (files.length === 0) return;
    setBusy(true);
    setMsg('');
    try {
      const r = await api.upload(ins.id, slot, source, files, prefix);
      setMsg(`${r.saved.length}개 저장됨`);
      onDone();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : '업로드 실패');
    } finally {
      setBusy(false);
    }
  };
  const folder = `${ins.family}/${ins.id}/${SLOT_DIRS[slot]}${TEST_SLOTS.has(slot) ? `/${source}` : ''}`;
  return (
    <div
      className={cx('dropzone', over && 'over', compact && 'compact')}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        void send([...e.dataTransfer.files]);
      }}
      onClick={() => input.current?.click()}
      role="button"
      tabIndex={0}
    >
      <input ref={input} type="file" multiple hidden onChange={(e) => void send([...(e.currentTarget.files ?? [])])} />
      <strong>{busy ? '올리는 중…' : (label ?? '파일을 끌어다 놓거나 클릭')}</strong>
      {!compact && <span className="muted small">library/{folder}/</span>}
      {msg && <span className="small accent">{msg}</span>}
    </div>
  );
}

// ── 파일 목록 ───────────────────────────────────────────────

const SLOT_LABEL: Record<SlotId, string> = {
  sounds: 'Sounds',
  timbre: 'T1 음색',
  register: 'T2 음역',
  articulation: 'T3 주법',
  dynamics: 'T4 강약',
  role: 'T5 역할',
  explore: '심화',
  logic: 'Logic',
  mine: '내 녹음',
  study: '스터디',
  chords: '코드 랩',
};

export function FileList({
  ins,
  files,
  onChange,
  onEvaluate,
  showSlot,
  empty,
}: {
  ins: Instrument;
  files: LibFile[];
  onChange: () => void;
  onEvaluate?: (f: LibFile) => void;
  showSlot?: boolean;
  empty?: string;
}) {
  const [moving, setMoving] = useState<string | null>(null);
  const finder = useStore().overview?.capabilities.finder === true;
  if (files.length === 0) return <Empty>{empty ?? '아직 파일이 없습니다.'}</Empty>;
  return (
    <ul className="files">
      {files.map((f) => {
        const url = fileUrl(ins.family, ins.id, f.rel);
        return (
          <li key={f.rel} className={cx('file', `src-${f.source}`)}>
            <div className="file-head">
              <span className={cx('badge', `src-${f.source}`)}>{f.source === 'suno' ? 'Suno' : f.source === 'mine' ? '내 녹음' : SLOT_LABEL[f.slot]}</span>
              {showSlot && f.source !== 'other' && <span className="badge ghost">{SLOT_LABEL[f.slot]}</span>}
              <a className="file-name" href={url} target="_blank" rel="noreferrer" title={f.rel}>
                {f.name}
              </a>
              <span className="muted small">
                {fmtDate(f.mtime)} · {fmtSize(f.size)}
              </span>
              <span className="file-actions">
                {onEvaluate && f.kind === 'audio' && (
                  <button className="btn small" onClick={() => onEvaluate(f)}>
                    평가
                  </button>
                )}
                <button className="btn small ghost" onClick={() => setMoving(moving === f.rel ? null : f.rel)} title="다른 테스트/출처로 옮기기">
                  이동
                </button>
                {finder && (
                  <button className="btn small ghost" onClick={() => void api.open(ins.id, f.rel)} title="Finder에서 보기">
                    Finder
                  </button>
                )}
                <button
                  className="btn small ghost danger"
                  onClick={async () => {
                    if (!window.confirm(`${f.name} 을(를) library/.trash 로 옮길까요?`)) return;
                    await api.trashFile(ins.id, f.rel);
                    onChange();
                  }}
                >
                  삭제
                </button>
              </span>
            </div>
            {f.kind === 'audio' && <audio controls preload="none" src={url} />}
            {f.kind === 'image' && <img className="thumb" src={url} alt={f.name} loading="lazy" />}
            {moving === f.rel && (
              <MoveForm
                file={f}
                onMove={async (slot, source) => {
                  await api.moveFile(ins.id, f.rel, slot, source);
                  setMoving(null);
                  onChange();
                }}
              />
            )}
          </li>
        );
      })}
    </ul>
  );
}

function MoveForm({ file, onMove }: { file: LibFile; onMove: (slot: SlotId, source: 'suno' | 'mine') => void }) {
  const [slot, setSlot] = useState<SlotId>(file.slot);
  const [source, setSource] = useState<'suno' | 'mine'>(file.source === 'mine' ? 'mine' : 'suno');
  const slots = Object.keys(SLOT_LABEL).filter((s): s is SlotId => s in SLOT_LABEL);
  return (
    <div className="move-form">
      <select value={slot} onChange={(e) => setSlot(slots.find((s) => s === e.target.value) ?? slot)}>
        {slots.map((s) => (
          <option key={s} value={s}>
            {SLOT_LABEL[s]}
          </option>
        ))}
      </select>
      {TEST_SLOTS.has(slot) && (
        <select value={source} onChange={(e) => setSource(e.target.value === 'mine' ? 'mine' : 'suno')}>
          <option value="suno">Suno 결과</option>
          <option value="mine">내 녹음</option>
        </select>
      )}
      <button className="btn small" onClick={() => onMove(slot, source)}>
        옮기기
      </button>
    </div>
  );
}

// ── 평가 (설계안 6장의 25점 평가표) ─────────────────────────

export const RUBRIC: readonly { key: keyof Scores; label: string; q: string }[] = [
  { key: 'purity', label: '악기 순도', q: '다른 악기나 보컬이 들리지 않는가?' },
  { key: 'timbre', label: '음색 타당성', q: '실제 악기와 유사한가?' },
  { key: 'technique', label: '주법 정확도', q: '지정한 연주 기법이 구현됐는가?' },
  { key: 'natural', label: '자연스러움', q: '아티팩트나 부자연스러운 음이 없는가?' },
  { key: 'learning', label: '학습 활용도', q: '음색이나 특징을 이해하는 데 도움이 되는가?' },
];

export const EMPTY_SCORES: Scores = { purity: 0, timbre: 0, technique: 0, natural: 0, learning: 0 };

export function total(s: Scores): number {
  return s.purity + s.timbre + s.technique + s.natural + s.learning;
}
export function passes(s: Scores): boolean {
  return total(s) >= 20 && s.purity >= 4;
}

const ROUTES = SunoRouteSchema.options;

export const ROUTE_LABEL: Record<SunoRoute, string> = {
  '': '기록 안 함',
  midi: 'MIDI → Simple Mode',
  cover: '가이드 WAV → Cover',
  custom: '텍스트만 → Advanced(옛 Custom)',
  studio: 'MIDI → Studio',
};

export function ChordHold({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  return (
    <div className="rubric-row chord-hold">
      <div>
        <strong>코드 유지</strong>
        <span className="muted small"> 정한 코드 진행이 결과에서 그대로 들리는가? (25점 합계와 따로 본다)</span>
      </div>
      <div className="rubric-scale">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} className={cx('score', value === n && 'on')} onClick={() => onChange(value === n ? 0 : n)}>
            {n}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Rubric({ scores, onChange }: { scores: Scores; onChange: (s: Scores) => void }) {
  const t = total(scores);
  const complete = RUBRIC.every((r) => scores[r.key] > 0);
  return (
    <div className="rubric">
      {RUBRIC.map((r) => (
        <div key={r.key} className="rubric-row">
          <div>
            <strong>{r.label}</strong>
            <span className="muted small"> {r.q}</span>
          </div>
          <div className="rubric-scale">
            {[1, 2, 3, 4, 5].map((n) => (
              <button key={n} className={cx('score', scores[r.key] === n && 'on')} onClick={() => onChange({ ...scores, [r.key]: n })}>
                {n}
              </button>
            ))}
          </div>
        </div>
      ))}
      <div className="rubric-total">
        <span className="big">{t}</span>
        <span className="muted">/25점</span>
        {complete ? (
          passes(scores) ? (
            <span className="badge pass">합격 · 학습용 채택</span>
          ) : scores.purity < 4 ? (
            <span className="badge fail">악기 순도 미달 · 독립 학습용 비채택</span>
          ) : (
            <span className="badge fail">20점 미만 · 재생성 권장</span>
          )
        ) : (
          <span className="muted small">평가 진행 중</span>
        )}
      </div>
      <p className="muted small">20점은 시스템 운영을 위한 임시 합격 기준이며, 실제 악기 정확성을 인증하는 점수는 아니다. 악기 순도가 4점 미만이면 다른 항목이 높아도 채택하지 않는다.</p>
    </div>
  );
}

export function GenerationForm({
  ins,
  test,
  style,
  exclude,
  files,
  initialFile,
  chords,
  lesson,
  lyrics,
  onSaved,
  onCancel,
}: {
  ins: Instrument;
  test: Generation['test'];
  style: string;
  exclude: string;
  files: LibFile[];
  initialFile?: string;
  /** 코드 랩에서 열면 Suno 경로·가사·진행 요약을 함께 기록한다 */
  chords?: { route: SunoRoute; lyrics: string; chart: string };
  /** 양식 스터디 레슨 id (레슨에서 만들었거나 T1~T5 에 그 레슨의 양식 틀을 씌웠을 때) */
  lesson?: string;
  /** 레슨 프롬프트의 Lyrics 처럼 코드 랩 밖에서도 함께 남길 가사 칸 */
  lyrics?: string;
  onSaved: () => void;
  onCancel: () => void;
}) {
  const { settings } = useStore();
  const [g, setG] = useState<GenerationInput>({
    test,
    sunoUrl: '',
    model: settings.sunoModel,
    style,
    exclude,
    midi: chords ? 'score' : '',
    file: initialFile ?? '',
    scores: EMPTY_SCORES,
    note: '',
    route: chords?.route ?? '',
    lyrics: chords?.lyrics ?? lyrics ?? '',
    chart: chords?.chart ?? '',
    chordHold: 0,
    lesson: lesson ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [newFile, setNewFile] = useState<File | null>(null);
  const [error, setError] = useState('');
  const audio = files.filter((f) => f.kind === 'audio');
  const slot = SlotIdSchema.safeParse(test);
  return (
    <div className="gen-form">
      <div className="grid-2">
        <label>
          Suno 링크
          <input value={g.sunoUrl} placeholder="https://suno.com/song/… (앱: 공유 → 링크 복사)" onChange={(e) => setG({ ...g, sunoUrl: e.target.value })} />
        </label>
        <label>
          결과 파일 (받은 경우)
          <input type="file" accept="audio/*" onChange={(e) => setNewFile(e.currentTarget.files?.[0] ?? null)} />
          {!newFile && audio.length > 0 && (
            <select value={g.file} onChange={(e) => setG({ ...g, file: e.target.value })}>
              <option value="">또는 이미 올린 파일 고르기</option>
              {audio.map((f) => (
                <option key={f.rel} value={f.rel}>
                  {f.name}
                </option>
              ))}
            </select>
          )}
        </label>
        <label>
          모델 버전
          <input value={g.model} onChange={(e) => setG({ ...g, model: e.target.value })} />
        </label>
        {chords ? (
          <label>
            Suno에 넣은 길
            <select value={g.route} onChange={(e) => setG({ ...g, route: ROUTES.find((r) => r === e.target.value) ?? '' })}>
              {ROUTES.filter((r) => r !== '').map((r) => (
                <option key={r} value={r}>
                  {ROUTE_LABEL[r]}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <label>
            사용한 MIDI
            <select value={g.midi} onChange={(e) => setG({ ...g, midi: e.target.value })}>
              <option value="">없음 (프롬프트만)</option>
              {MIDI_KINDS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.ko}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>
      <p className="muted small">링크와 파일 중 하나만 있어도 저장된다. 점수는 지금 매기지 않고 나중에 기록 목록의 "점수 수정"으로 매겨도 된다.</p>
      <Rubric scores={g.scores} onChange={(scores) => setG({ ...g, scores })} />
      {chords && <ChordHold value={g.chordHold} onChange={(chordHold) => setG({ ...g, chordHold })} />}
      <label>
        메모 — 들은 것, 실제 악기와 다른 점, 다음 시도에서 바꿀 것
        <textarea rows={3} value={g.note} onChange={(e) => setG({ ...g, note: e.target.value })} />
      </label>
      <details>
        <summary className="muted small">기록될 프롬프트 보기·수정</summary>
        <label>
          Style
          <textarea rows={4} value={g.style} onChange={(e) => setG({ ...g, style: e.target.value })} />
        </label>
        <label>
          Exclude
          <textarea rows={2} value={g.exclude} onChange={(e) => setG({ ...g, exclude: e.target.value })} />
        </label>
        {(chords || g.lyrics) && (
          <label>
            Lyrics
            <textarea rows={4} value={g.lyrics} onChange={(e) => setG({ ...g, lyrics: e.target.value })} />
          </label>
        )}
      </details>
      {error && <p className="callout warn">{error}</p>}
      <div className="row gap">
        <button
          className="btn primary"
          disabled={busy || (!g.sunoUrl.trim() && !g.file && !newFile)}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              let file = g.file;
              // 파일을 먼저 이 결과의 폴더(suno/)에 올리고, 저장된 경로를 기록에 잇는다
              if (newFile && slot.success) {
                const r = await api.upload(ins.id, slot.data, 'suno', [newFile]);
                file = r.saved[0] ?? '';
              }
              await api.addGeneration(ins.id, { ...g, file });
              onSaved();
            } catch (e) {
              setError(e instanceof Error ? e.message : '저장 실패');
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? '저장 중…' : '결과 저장'}
        </button>
        <button className="btn ghost" onClick={onCancel}>
          취소
        </button>
      </div>
    </div>
  );
}

function LessonBadge({ id }: { id: string }) {
  const { catalog } = useStore();
  const lesson = catalog.lessons.find((l) => l.id === id);
  return (
    <a className="badge ghost link" href={href('style', id)} title="이 결과를 만든 양식 레슨">
      양식 · {lesson?.title ?? id}
    </a>
  );
}

export function GenerationLog({
  ins,
  generations,
  files,
  onChange,
}: {
  ins: Instrument;
  generations: Generation[];
  files: LibFile[];
  onChange: () => void;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  if (generations.length === 0) return <Empty>아직 생성 기록이 없습니다. 생성 후 결과를 듣고 평가를 남기세요.</Empty>;
  const sorted = [...generations].sort((a, b) => total(b.scores) - total(a.scores) || b.createdAt.localeCompare(a.createdAt));
  return (
    <ul className="gens">
      {sorted.map((g) => {
        const t = total(g.scores);
        const file = files.find((f) => f.rel === g.file);
        return (
          <li key={g.id} className={cx('gen', passes(g.scores) && 'pass')}>
            <div className="gen-head">
              <span className={cx('score-pill', passes(g.scores) ? 'pass' : 'fail')}>{t}/25</span>
              <span className="small">{fmtDate(g.createdAt)}</span>
              {g.model && <span className="badge ghost">{g.model}</span>}
              {g.route ? (
                <span className="badge ghost">{ROUTE_LABEL[g.route]}</span>
              ) : (
                g.midi && <span className="badge ghost">MIDI · {MIDI_KINDS.find((m) => m.id === g.midi)?.ko ?? g.midi}</span>
              )}
              {g.chordHold > 0 && <span className={cx('badge', g.chordHold >= 4 ? 'pass' : 'warn')}>코드 유지 {g.chordHold}/5</span>}
              {g.lesson && <LessonBadge id={g.lesson} />}
              {g.sunoUrl && (
                <a href={g.sunoUrl} target="_blank" rel="noreferrer" className="small">
                  Suno에서 열기 ↗
                </a>
              )}
              <span className="gen-actions">
                <button className="btn small ghost" onClick={() => setEditing(editing === g.id ? null : g.id)}>
                  {editing === g.id ? '닫기' : '점수 수정'}
                </button>
                <button
                  className="btn small ghost danger"
                  onClick={async () => {
                    if (!window.confirm('이 생성 기록을 지울까요?')) return;
                    await api.deleteGeneration(ins.id, g.id);
                    onChange();
                  }}
                >
                  삭제
                </button>
              </span>
            </div>
            <div className="gen-scores small muted">
              {RUBRIC.map((r) => `${r.label} ${g.scores[r.key]}`).join(' · ')}
            </div>
            {g.chart && <p className="small muted gen-chart">{g.chart}</p>}
            {g.note && <p className="gen-note">{g.note}</p>}
            {file && <audio controls preload="none" src={fileUrl(ins.family, ins.id, file.rel)} />}
            {editing === g.id && (
              <>
                <Rubric
                  scores={g.scores}
                  onChange={async (scores) => {
                    await api.updateGeneration(ins.id, g.id, { scores });
                    onChange();
                  }}
                />
                {g.test === 'chords' && (
                  <ChordHold
                    value={g.chordHold}
                    onChange={async (chordHold) => {
                      await api.updateGeneration(ins.id, g.id, { chordHold });
                      onChange();
                    }}
                  />
                )}
              </>
            )}
            <details>
              <summary className="muted small">프롬프트</summary>
              <pre className="prompt-pre">{g.style}</pre>
              {g.exclude && <pre className="prompt-pre muted">Exclude: {g.exclude}</pre>}
              {g.lyrics && <pre className="prompt-pre muted">{g.lyrics}</pre>}
            </details>
          </li>
        );
      })}
    </ul>
  );
}
