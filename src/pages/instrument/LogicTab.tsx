import { useEffect, useState } from 'react';
import { MIDI_KINDS } from '../../../shared/midi-kinds';
import type { LogicPatchView } from '../../../shared/api';
import { PatchNoteSchema, type LibFile, type PatchNote } from '../../../shared/schema';
import { CopyBox, Empty, Section, Stars } from '../../components/ui';
import { FileList, UploadZone } from '../../components/lab';
import { api, midiUrl } from '../../lib/api';
import { href } from '../../lib/router';
import { useStore } from '../../lib/store';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';

export function LogicTab({ ins, data, refresh, prompt }: TabProps) {
  const { logic, loadLogic, setLogic } = useStore();
  const [err, setErr] = useState('');
  useEffect(() => {
    loadLogic().catch((e: unknown) => setErr(e instanceof Error ? e.message : String(e)));
  }, [loadLogic]);

  const bounces = data.files.filter((f) => f.slot === 'logic');
  const patchName = (path: string) => logic?.patches.find((x) => x.path === path)?.name ?? path.split('/').pop() ?? path;
  const byPatch = assignBounces(bounces, ins.logic.patches.map((p) => ({ path: p.path, name: patchName(p.path) })));
  const linked = new Set([...byPatch.values()].flat().map((f) => f.rel));
  const used = new Set(ins.articulations.flatMap((a) => (a.logic ? [a.logic] : [])).concat(ins.dynamics.techniques.flatMap((a) => (a.logic ? [a.logic] : []))));
  const done = data.lab.checklist.logic === true;

  const saveNote = async (path: string, patch: Partial<PatchNote>) => {
    const saved = await api.savePatchNote(path, patch);
    if (logic) setLogic({ ...logic, notes: { ...logic.notes, [path]: saved } });
  };

  const listened = ins.logic.patches.filter((p) => logic?.notes[p.path]?.listened).length;

  return (
    <div className="stack">
      <Section title="어떤 패치를 쓸까" sub={`${listened}/${ins.logic.patches.length} 패치 청취 완료`}>
        <p>{ins.logic.tips}</p>
      </Section>

      <Section
        title="Logic 패치"
        sub="Library에서 패치를 불러와 아래 MIDI로 같은 음형을 들어 본다. 느낌을 한 줄로 적어 두면 Atlas 플래시카드로 외울 수 있다."
        actions={<a className="btn small ghost" href={href('atlas')}>Atlas 전체 보기</a>}
      >
        {err && <div className="error">{err}</div>}
        {ins.logic.patches.length === 0 && <Empty>이 악기에 대응하는 Logic 기본 패치가 없다. Suno와 실제 녹음으로 학습한다.</Empty>}
        <ul className="patches">
          {ins.logic.patches.map((p) => {
            const view: LogicPatchView | undefined = logic?.patches.find((x) => x.path === p.path);
            const note = logic?.notes[p.path] ?? PatchNoteSchema.parse({});
            const files = byPatch.get(p.path) ?? [];
            return (
              <li key={p.path} className={cx('patch', note.listened && 'listened')}>
                <PatchHeader path={p.path} view={view} note={note} onSave={(n) => void saveNote(p.path, n)} />
                <p className="small">{p.hint}</p>
                {view && view.articulations.length > 0 && (
                  <div className="chips small">
                    {view.articulations.map((a) => (
                      <span key={a} className={cx('chip', used.has(a) && 'hl')} title={used.has(a) ? '이 악기 주법 목록과 연결된 Articulation' : undefined}>
                        {a}
                      </span>
                    ))}
                  </div>
                )}
                <FeelInput value={note.feel} onSave={(feel) => void saveNote(p.path, { feel })} />
                <div className="patch-files">
                  <UploadZone ins={ins} slot="logic" source="suno" prefix={patchName(p.path)} onDone={refresh} compact label="이 패치 bounce 올리기" />
                  {files.length > 0 && <FileList ins={ins} files={files} onChange={refresh} />}
                </div>
              </li>
            );
          })}
        </ul>
      </Section>

      <Section title="비교용 MIDI" sub="같은 MIDI를 패치만 바꿔 가며 재생하면 음색 차이만 남는다. 음 하나의 어택·감쇠·잔향은 Suno 가 만들지 않으므로 단음 MIDI로 여기서 듣는다. Studio Strings·Studio Horns의 Sustain 셈여림은 Mod Wheel(CC1)로 조절된다.">
        <div className="midi-grid">
          {MIDI_KINDS.map((m) => (
            <a key={m.id} className="midi-card" href={midiUrl(ins.id, m.id, prompt.bpm)} download>
              <strong>{m.ko}</strong>
              <span className="muted small">{m.desc}</span>
            </a>
          ))}
        </div>
        <CopyBox label="Bounce 파일명 규칙" text={`${ins.logic.patches[0]?.path.split('/').pop() ?? 'Patch Name'} - melody.wav`} rows={1} />
        <p className="muted small">파일명이 패치 이름으로 시작하면 위 패치 카드에 자동으로 붙는다. 브라우저 재생을 위해 WAV·MP3·M4A로 bounce한다(AIFF는 Safari에서만 재생된다).</p>
      </Section>

      {bounces.some((f) => !linked.has(f.rel)) && (
        <Section title="패치에 연결되지 않은 bounce">
          <FileList ins={ins} files={bounces.filter((f) => !linked.has(f.rel))} onChange={refresh} />
        </Section>
      )}

      <label className={cx('conquer', done && 'on')}>
        <input
          type="checkbox"
          checked={done}
          onChange={async (e) => {
            await api.setChecklist(ins.id, 'logic', e.target.checked);
            refresh();
          }}
        />
        <span>
          <strong>Logic 패치 정복</strong>
          <span className="muted small"> 모든 패치를 같은 MIDI로 듣고, 단음 MIDI로 들은 음 하나의 어택과 잔향을 말로 설명할 수 있으며, 이름만 보고 소리를 떠올릴 수 있으면 체크한다.</span>
        </span>
      </label>
    </div>
  );
}

/** 각 bounce 파일을 "파일명이 패치 이름으로 시작하는" 패치 중 이름이 가장 긴 것에 붙인다.
 *  (예: "Grand Piano and Pad - x.wav"는 "Grand Piano"가 아니라 "Grand Piano and Pad"에 붙는다) */
function assignBounces(files: LibFile[], patches: { path: string; name: string }[]): Map<string, LibFile[]> {
  const out = new Map<string, LibFile[]>();
  for (const f of files) {
    const lower = f.name.toLowerCase();
    let best: { path: string; len: number } | null = null;
    for (const p of patches) {
      const n = p.name.toLowerCase();
      const boundary = !/[a-z0-9가-힣]/.test(lower.charAt(n.length));
      if (lower.startsWith(n) && boundary && (!best || n.length > best.len)) best = { path: p.path, len: n.length };
    }
    if (best) out.set(best.path, [...(out.get(best.path) ?? []), f]);
  }
  return out;
}

export function PatchHeader({ path, view, note, onSave }: { path: string; view: LogicPatchView | undefined; note: PatchNote; onSave: (n: Partial<PatchNote>) => void }) {
  const parts = path.split('/');
  return (
    <div className="patch-head">
      <label className="inline" title="들어 봤음">
        <input type="checkbox" checked={note.listened} onChange={(e) => onSave({ listened: e.target.checked })} />
      </label>
      <strong className="patch-name">{view?.name ?? parts[parts.length - 1]}</strong>
      <span className="muted small">{parts.slice(0, -1).join(' › ')}</span>
      {view ? (
        view.installed ? (
          <span className="badge ok">설치됨</span>
        ) : (
          <span className="badge warn" title="Logic Pro › Sound Library › Sound Library Manager에서 내려받는다">
            미설치
          </span>
        )
      ) : (
        <span className="badge ghost">스캔 정보 없음</span>
      )}
      <Stars value={note.rating} onChange={(rating) => onSave({ rating })} />
    </div>
  );
}

export function FeelInput({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  useEffect(() => setV(value), [value]);
  return (
    <input
      className="feel"
      placeholder="이 패치의 느낌을 한 줄로 (예: 건조하고 가까움, 활 소음 많음, 영화 오스티나토에 딱)"
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => v !== value && onSave(v)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}
