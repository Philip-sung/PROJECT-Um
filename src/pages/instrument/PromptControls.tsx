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

const SAVE_STEP = '결과를 듣고 아래 "결과 저장"에 남긴다. 좋은 결과만 파일로 받아 함께 올리고(Premier 월 60곡), 받지 않은 결과는 Suno 링크만 넣어도 된다.';

export function SunoSteps({ mode }: { mode: 'custom' | 'sounds' | 'midi' }) {
  const [env] = useWorkEnv();
  const mobile = env === 'mobile';
  return (
    <div className="suno-steps">
      <EnvNote />
      {mode === 'sounds' ? (
        mobile ? (
          <>
            <p className="callout warn">Sounds 는 Suno 앱에 없다. 공식 안내는 웹의 Create 화면 기준이다. 휴대폰 브라우저로 suno.com 을 데스크톱 사이트로 열거나, PC 에서 한다.</p>
            <ol className="steps">
              <li>앱만 쓸 때의 대체: 하단 가운데 Create → 오른쪽 위 Custom 을 켜고 Instrumental 을 켠다.</li>
              <li>아래 One Shot 또는 Loop 문장을 Styles 칸에 붙여 넣고 생성한다. 단음 하나 대신 짧은 연주가 나오지만 어택과 잔향은 들을 수 있다.</li>
              <li>{SAVE_STEP} 앱에서는 곡의 공유 → 링크 복사로 링크를 얻는다.</li>
            </ol>
          </>
        ) : (
          <ol className="steps">
            <li>Create 화면 위쪽의 Custom 드롭다운에서 Sounds 를 고른다.</li>
            <li>단음의 어택과 잔향은 One Shot, 반복 음형은 Loop 를 고른다. Loop 는 키와 BPM 을 함께 정한다.</li>
            <li>아래 프롬프트를 붙여 넣고 생성한다. Sounds 는 아직 실험적 기능이라 결과가 들쭉날쭉할 수 있다.</li>
            <li>{SAVE_STEP}</li>
          </ol>
        )
      ) : mode === 'midi' ? (
        mobile ? (
          <>
            <p className="callout warn">MIDI 업로드와 Suno Studio 는 PC(데스크톱 웹, Studio 는 화면 폭 768px 이상) 전용이다. 휴대폰이면 이 단계는 PC 에서 하거나 건너뛴다.</p>
            <ol className="steps">
              <li>같은 MIDI로 하는 Logic 패치 비교도 Mac 에서 한다. 아래 MIDI는 PC 에서 받는다.</li>
            </ol>
          </>
        ) : (
          <ol className="steps">
            <li>아래 MIDI를 내려받는다.</li>
            <li>
              Studio(Premier): 새 프로젝트에 MIDI를 올리고, 그 MIDI 클립을 바탕으로 채팅창에서 이 악기의 오디오 스템을 만든다. 음표를 가장 정확히 따르는 길이고, Studio 안에서 받는 파일은 월 다운로드 한도에 세지 않는다.
            </li>
            <li>Create(빠른 길): Simple 모드의 + 메뉴 → MIDI 로 올리고 같은 Style 을 넣는다. MIDI 가 음표와 타이밍을, 문장이 음색을 정한다.</li>
            <li>같은 MIDI를 Logic 트랙에 끌어다 놓으면 Logic 패치와 같은 음형으로 A/B 비교할 수 있다.</li>
          </ol>
        )
      ) : mobile ? (
        <ol className="steps">
          <li>하단 가운데 Create 를 누르고, 오른쪽 위 Custom 을 켠다.</li>
          <li>Instrumental 을 켠다. 가사 칸은 비워 둔다.</li>
          <li>Styles 칸에 Style 을 붙여 넣는다.</li>
          <li>Advanced options 를 열어 Exclude 칸에 Exclude 를 붙여 넣고 생성한다. 이 칸이 보이지 않으면 Style 문장의 독주 지시만으로 생성하고, 악기 순도 점수로 확인한다.</li>
          <li>{SAVE_STEP} 앱에서는 곡의 공유 → 링크 복사로 링크를 얻는다.</li>
        </ol>
      ) : (
        <ol className="steps">
          <li>Create → Custom 모드에서 Instrumental 을 켠다. 모델은 v6(Premier 기본 선택지) 를 쓴다.</li>
          <li>Style of Music 칸에 Style 을 붙여 넣는다.</li>
          <li>Advanced Options → Exclude 칸에 Exclude 를 붙여 넣고 생성한다.</li>
          <li>{SAVE_STEP}</li>
        </ol>
      )}
    </div>
  );
}
