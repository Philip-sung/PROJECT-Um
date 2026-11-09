export interface PromptState {
  bpm: number;
  dry: boolean;
  excludeConfusable: boolean;
}

const BPMS = [60, 80, 100, 120];

export function PromptControls({ value, onChange, confusable = true }: { value: PromptState; onChange: (p: PromptState) => void; confusable?: boolean }) {
  return (
    <div className="prompt-controls">
      <label className="inline">
        BPM
        <span className="segmented">
          {BPMS.map((b) => (
            <button key={b} type="button" className={b === value.bpm ? 'on' : ''} onClick={() => onChange({ ...value, bpm: b })}>
              {b}
            </button>
          ))}
        </span>
        <input
          type="number"
          min={40}
          max={200}
          className="bpm-input"
          value={value.bpm}
          onChange={(e) => {
            const n = Number(e.target.value);
            if (n >= 40 && n <= 200) onChange({ ...value, bpm: n });
          }}
        />
      </label>
      <label className="inline">
        <input type="checkbox" checked={value.dry} onChange={(e) => onChange({ ...value, dry: e.target.checked })} />
        건조한 녹음 · 반주 없는 독주 우선
      </label>
      {confusable && (
        <label className="inline" title="헷갈리는 악기(예: 비올라의 violin·cello)를 Exclude에 넣어 Suno가 다른 악기로 새는 것을 막는다">
          <input type="checkbox" checked={value.excludeConfusable} onChange={(e) => onChange({ ...value, excludeConfusable: e.target.checked })} />
          헷갈리는 악기도 Exclude
        </label>
      )}
    </div>
  );
}

export function SunoSteps({ mode }: { mode: 'custom' | 'sounds' | 'midi' }) {
  if (mode === 'sounds') {
    return (
      <ol className="steps">
        <li>Suno에서 Create → Sounds 로 들어간다.</li>
        <li>단음의 어택과 잔향은 One Shot, 반복 음형은 Loop를 고른다.</li>
        <li>아래 프롬프트를 붙여 넣고 생성한다. Sounds는 아직 실험적 기능이라 결과가 들쭉날쭉할 수 있다.</li>
      </ol>
    );
  }
  if (mode === 'midi') {
    return (
      <ol className="steps">
        <li>아래 MIDI를 내려받는다.</li>
        <li>Suno Create의 Simple Mode에 MIDI를 업로드하고 같은 Style을 넣는다. MIDI는 생성 결과를 유도할 뿐 음표와 주법을 완전히 고정하지는 않는다.</li>
        <li>같은 MIDI를 Logic 트랙에 끌어다 놓으면 Logic 패치와 같은 음형으로 A/B 비교할 수 있다.</li>
      </ol>
    );
  }
  return (
    <ol className="steps">
      <li>Suno Create → Custom Mode 에서 Instrumental 을 켠다.</li>
      <li>Style of Music 칸에 Style을 붙여 넣는다.</li>
      <li>Advanced Options → Exclude 칸에 Exclude를 붙여 넣고 생성한다.</li>
      <li>결과를 듣고 아래에서 평가를 남긴다. 좋은 결과만 다운로드해 이 테스트에 올린다(월 다운로드 한도 주의).</li>
    </ol>
  );
}
