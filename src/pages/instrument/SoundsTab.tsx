import { useState } from 'react';
import { midiToLogicNote, midiToNote } from '../../../shared/notes';
import { buildSoundsPrompt, LOOP_KEYS, type SoundsPrompt } from '../../../shared/prompts';
import { CopyBox, Section } from '../../components/ui';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { api } from '../../lib/api';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';
import { PromptControls, SunoSteps } from './PromptControls';

/** Sounds 화면에서 원문 말고 칸으로 넣는 값 */
function Fields({ p }: { p: SoundsPrompt }) {
  return (
    <p className="small sounds-fields">
      Sounds 칸: <span className="badge ghost">Type · {p.type}</span>
      {p.bpm !== undefined && <span className="badge ghost">BPM · {p.bpm}</span>}
      {p.key && <span className="badge ghost">Key · {p.key}</span>}
    </p>
  );
}

export function SoundsTab({ ins, data, refresh, prompt, setPrompt }: TabProps) {
  const center = Math.round((ins.range.sweetLowMidi + ins.range.sweetHighMidi) / 2);
  const [note, setNote] = useState(center);
  const [key, setKey] = useState<string>('C major');
  const [evaluating, setEvaluating] = useState<{ file?: string; style: string } | null>(null);
  const oneShot = buildSoundsPrompt(ins, 'oneShot', { bpm: prompt.bpm, midi: note, key });
  const loop = buildSoundsPrompt(ins, 'loop', { bpm: prompt.bpm, midi: note, key });
  const files = data.files.filter((f) => f.slot === 'sounds');
  const notes: number[] = [];
  for (let m = ins.range.lowMidi; m <= ins.range.highMidi; m++) notes.push(m);
  const done = data.lab.checklist.sounds === true;
  const pitched = ins.midi.kind === 'pitched';

  return (
    <div className="stack">
      <Section
        title="Sounds — 소리 자체 학습"
        sub="Suno 는 완성된 곡을 만드는 데 강하고 음 하나를 정확히 다루는 데는 약하다. 음 하나의 어택·지속·감쇠·잔향을 들을 때만은 곡이 아니라 Sounds 를 쓴다. 음악 속에서의 쓰임은 T1~T5 와 양식 스터디에서 배운다."
      >
        <SunoSteps mode="sounds" />
      </Section>

      <Section title="One Shot" sub="단음의 어택과 잔향을 탐구한다. 음높이를 바꿔 가며 같은 프롬프트로 여러 번 들어 본다.">
        {pitched && (
          <label className="inline">
            음높이
            <select value={note} onChange={(e) => setNote(Number(e.target.value))}>
              {notes.map((m) => (
                <option key={m} value={m}>
                  {midiToNote(m)} (Logic {midiToLogicNote(m)})
                  {m >= ins.range.sweetLowMidi && m <= ins.range.sweetHighMidi ? ' · sweet' : ''}
                </option>
              ))}
            </select>
            <button className="btn small ghost" onClick={() => setNote(ins.range.lowMidi)}>
              최저음
            </button>
            <button className="btn small ghost" onClick={() => setNote(center)}>
              sweet 가운데
            </button>
            <button className="btn small ghost" onClick={() => setNote(ins.range.highMidi)}>
              최고음
            </button>
          </label>
        )}
        <Fields p={oneShot} />
        <CopyBox label="One Shot 프롬프트" text={oneShot.text} rows={3} ko={oneShot.ko} />
        <button className="btn small" onClick={() => setEvaluating({ style: oneShot.text })}>
          ＋ One Shot 결과 저장
        </button>
      </Section>

      <Section title="Loop" sub="반복 음형으로 악기의 리듬감과 연속 음의 질감을 듣는다. BPM · Key 는 문장보다 Sounds 화면의 칸이 정확히 잡는다.">
        <PromptControls value={prompt} onChange={setPrompt} confusable={false} />
        {pitched && (
          <label className="inline">
            Key
            <select value={key} onChange={(e) => setKey(e.target.value)}>
              {LOOP_KEYS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </select>
          </label>
        )}
        <Fields p={loop} />
        <CopyBox label="Loop 프롬프트" text={loop.text} rows={3} ko={loop.ko} />
        <button className="btn small" onClick={() => setEvaluating({ style: loop.text })}>
          ＋ Loop 결과 저장
        </button>
      </Section>

      {evaluating && (
        <Section title="Sounds 결과 저장">
          <GenerationForm
            ins={ins}
            test="sounds"
            style={evaluating.style}
            exclude=""
            files={files}
            initialFile={evaluating.file}
            onSaved={() => {
              setEvaluating(null);
              refresh();
            }}
            onCancel={() => setEvaluating(null)}
          />
        </Section>
      )}

      <Section title="Sounds 파일">
        <UploadZone ins={ins} slot="sounds" source="suno" onDone={refresh} />
        <FileList ins={ins} files={files} onChange={refresh} onEvaluate={(f) => setEvaluating({ file: f.rel, style: oneShot.text })} />
      </Section>

      <Section title="Sounds 기록">
        <GenerationLog ins={ins} generations={data.lab.generations.filter((g) => g.test === 'sounds')} files={data.files} onChange={refresh} />
      </Section>

      <label className={cx('conquer', done && 'on')}>
        <input
          type="checkbox"
          checked={done}
          onChange={async (e) => {
            await api.setChecklist(ins.id, 'sounds', e.target.checked);
            refresh();
          }}
        />
        <span>
          <strong>Sounds 완료</strong>
          <span className="muted small"> 최저음·중간·최고음의 단음을 들어 보고 어택과 잔향을 말로 설명할 수 있으면 체크한다.</span>
        </span>
      </label>
    </div>
  );
}
