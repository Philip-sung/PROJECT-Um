import { useState } from 'react';
import { midiToLogicNote, midiToNote } from '../../../shared/notes';
import { buildSoundsPrompt } from '../../../shared/prompts';
import { CopyBox, Section } from '../../components/ui';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { api } from '../../lib/api';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';
import { PromptControls, SunoSteps } from './PromptControls';

export function SoundsTab({ ins, data, refresh, prompt, setPrompt }: TabProps) {
  const center = Math.round((ins.range.sweetLowMidi + ins.range.sweetHighMidi) / 2);
  const [note, setNote] = useState(center);
  const [evaluating, setEvaluating] = useState<{ file?: string; style: string } | null>(null);
  const oneShot = buildSoundsPrompt(ins, 'oneShot', { bpm: prompt.bpm, midi: note });
  const loop = buildSoundsPrompt(ins, 'loop', { bpm: prompt.bpm, midi: note });
  const files = data.files.filter((f) => f.slot === 'sounds');
  const notes: number[] = [];
  for (let m = ins.range.lowMidi; m <= ins.range.highMidi; m++) notes.push(m);
  const done = data.lab.checklist.sounds === true;

  return (
    <div className="stack">
      <Section title="Sounds — 소리 자체 학습" sub="음악 없이 단음 하나의 어택·지속·감쇠·잔향만 듣는다. 모든 테스트의 출발점이다.">
        <SunoSteps mode="sounds" />
      </Section>

      <Section title="One Shot" sub="단음의 어택과 잔향을 탐구한다. 음높이를 바꿔 가며 같은 프롬프트로 여러 번 들어 본다.">
        {ins.midi.kind === 'pitched' && (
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
        <CopyBox label="One Shot 프롬프트" text={oneShot} rows={3} />
        <button className="btn small" onClick={() => setEvaluating({ style: oneShot })}>
          ＋ One Shot 결과 저장
        </button>
      </Section>

      <Section title="Loop" sub="반복 음형으로 악기의 리듬감과 연속 음의 질감을 듣는다.">
        <PromptControls value={prompt} onChange={setPrompt} confusable={false} />
        <CopyBox label="Loop 프롬프트" text={loop} rows={3} />
        <button className="btn small" onClick={() => setEvaluating({ style: loop })}>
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
        <FileList ins={ins} files={files} onChange={refresh} onEvaluate={(f) => setEvaluating({ file: f.rel, style: oneShot })} />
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
