import { useState } from 'react';
import { buildSoundsPrompt, LOOP_KEYS, registerBands, type SoundsPrompt, type SoundsRegister } from '../../../shared/prompts';
import { CopyBox, Section } from '../../components/ui';
import { FileList, GenerationForm, GenerationLog, UploadZone } from '../../components/lab';
import { api } from '../../lib/api';
import { href } from '../../lib/router';
import { cx } from '../../lib/util';
import type { TabProps } from './InstrumentPage';
import { PromptControls, SunoSteps } from './PromptControls';

const REGISTER_KO: Record<SoundsRegister, string> = { low: '낮은 음역', mid: '가운데 음역', high: '높은 음역' };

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

function KeySelect({ value, onChange }: { value: string; onChange: (k: string) => void }) {
  return (
    <label className="inline">
      Key
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {LOOP_KEYS.map((k) => (
          <option key={k} value={k}>
            {k}
          </option>
        ))}
      </select>
    </label>
  );
}

export function SoundsTab({ ins, data, refresh, prompt, setPrompt }: TabProps) {
  const [register, setRegister] = useState<SoundsRegister>('mid');
  const [oneShotKey, setOneShotKey] = useState<string>('C major');
  const [loopKey, setLoopKey] = useState<string>('C major');
  const [evaluating, setEvaluating] = useState<{ file?: string; style: string } | null>(null);
  const oneShot = buildSoundsPrompt(ins, 'oneShot', { bpm: prompt.bpm, register, key: oneShotKey });
  const loop = buildSoundsPrompt(ins, 'loop', { bpm: prompt.bpm, register, key: loopKey });
  const files = data.files.filter((f) => f.slot === 'sounds');
  const done = data.lab.checklist.sounds === true;
  const pitched = ins.midi.kind === 'pitched';

  return (
    <div className="stack">
      <Section
        title="Sounds — 소리 자체 학습"
        sub="Suno 가 만드는 가장 작은 단위는 약 15초짜리 독주 선율이고, Sounds 의 One Shot 도 단음 하나를 내지 않는다. 그래서 여기서는 짧은 독주로 악기 소리의 첫인상과 음역별 음색을 듣는다. 음악 속에서의 쓰임은 T1~T5 와 양식 스터디에서 배운다."
      >
        <p className="callout">
          음 하나의 어택·감쇠·잔향은 Suno 로 얻을 수 없다. <a href={href('i', ins.id, 'logic')}>Logic 패치</a> 탭의 단음 MIDI 를 샘플 악기로 재생해 듣는다.
        </p>
        <SunoSteps mode="sounds" />
      </Section>

      <Section title="One Shot" sub="약 15초 독주를 음역별로 만든다. 음이 드문드문 놓이도록 요청하지만, Suno 가 그 지시를 얼마나 지키는지는 아직 확인되지 않았다.">
        {pitched && (
          <>
            <label className="inline">
              음역
              <span className="segmented">
                {registerBands(ins).map((b) => (
                  <button key={b.id} type="button" className={b.id === register ? 'on' : ''} onClick={() => setRegister(b.id)} title={b.label}>
                    {REGISTER_KO[b.id]}
                  </button>
                ))}
              </span>
            </label>
            <KeySelect value={oneShotKey} onChange={setOneShotKey} />
          </>
        )}
        <Fields p={oneShot} />
        <CopyBox label="One Shot 프롬프트" text={oneShot.text} rows={3} ko={oneShot.ko} />
        <button className="btn small" onClick={() => setEvaluating({ style: oneShot.text })}>
          ＋ One Shot 결과 저장
        </button>
      </Section>

      <Section title="Loop" sub="반복 음형으로 악기의 리듬감과 연속 음의 질감을 듣는다. BPM · Key 는 문장보다 Sounds 화면의 칸이 정확히 잡는다.">
        <PromptControls value={prompt} onChange={setPrompt} confusable={false} />
        {pitched && <KeySelect value={loopKey} onChange={setLoopKey} />}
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
          <span className="muted small"> 낮은·가운데·높은 음역의 짧은 독주를 들어 보고 음역마다 음색이 어떻게 달라지는지 말로 설명할 수 있으면 체크한다.</span>
        </span>
      </label>
    </div>
  );
}
