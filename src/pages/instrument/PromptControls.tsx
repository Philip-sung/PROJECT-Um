import { SAVE_STEP, SunoModeGuide } from '../../components/SunoGuide';
import { useWorkEnv } from '../../lib/env';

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

/** 지금 안내가 어느 환경 기준인지 보여 준다. 환경은 화면 맨 위에서 바꾼다. */
export function EnvNote() {
  const [env] = useWorkEnv();
  return (
    <span className="badge ghost env-note" title="화면 맨 위의 PC / 모바일 에서 바꾼다">
      {env === 'mobile' ? '모바일 · Suno 앱 기준' : 'PC · Suno 웹 기준'}
    </span>
  );
}

export function SunoSteps({ mode }: { mode: 'custom' | 'sounds' | 'midi' }) {
  const [env] = useWorkEnv();
  const mobile = env === 'mobile';
  return (
    <div className="suno-steps">
      <EnvNote />
      {mode === 'sounds' ? (
        <>
          {mobile && (
            <p className="callout warn">
              Sounds 는 공식 안내가 웹 Create 화면 기준이고 앱에서 된다는 안내는 없다. PC 에서 하거나, 앱에서는 Custom 의 Styles 칸에 같은 문장을 넣어 짧은 연주로 대신 듣는다. 앱에서는 곡의 공유 → 링크 복사로 링크를 얻는다.
            </p>
          )}
          <div className="grid-2">
            <SunoModeGuide mode="oneshot" compact />
            <SunoModeGuide mode="loop" compact />
          </div>
          <p className="small">{SAVE_STEP}</p>
        </>
      ) : mode === 'midi' ? (
        <>
          <SunoModeGuide mode="studio" compact />
          <details>
            <summary className="small">Studio 없이 빠르게: Simple + MIDI</summary>
            <SunoModeGuide mode="simple-midi" compact />
          </details>
          <p className="small">같은 MIDI 를 Logic 트랙에 끌어다 놓으면 Logic 패치와 같은 음형으로 A/B 비교할 수 있다. {SAVE_STEP}</p>
        </>
      ) : (
        <SunoModeGuide mode="custom" />
      )}
    </div>
  );
}
