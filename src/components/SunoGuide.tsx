import { LYRICS_TAG_NOTE, STUDY_SETTINGS, SUNO_MODES, type SunoMode } from '../../shared/suno';
import { useWorkEnv } from '../lib/env';

export const SAVE_STEP = '결과를 듣고 "결과 저장"에 남긴다. 좋은 결과만 파일로 받아 함께 올리고(Premier 월 60곡, Studio 안에서 받는 파일은 한도에 세지 않는다), 받지 않은 결과는 Suno 링크만 넣어도 된다.';

/** 모드 이름표. 어디서 하는지, 한 번에 무엇이 나오는지를 함께 보인다 */
export function ModeBadge({ mode }: { mode: SunoMode }) {
  const m = SUNO_MODES[mode];
  return (
    <span className="badge mode-badge" title={m.output}>
      {m.label}
      {m.where === 'pc' ? ' · PC' : ''}
    </span>
  );
}

/** 한 모드의 순서·산출물·비용. 화면 맨 위의 PC / 모바일 선택에 따라 순서가 바뀐다 */
export function SunoModeGuide({ mode, lyrics, compact }: { mode: SunoMode; lyrics?: boolean; compact?: boolean }) {
  const [env] = useWorkEnv();
  const m = SUNO_MODES[mode];
  const mobile = env === 'mobile';
  const steps = mobile && m.mobile ? m.mobile : m.steps;
  return (
    <div className="suno-guide">
      <p className="small">
        <ModeBadge mode={mode} /> {m.bestFor}
      </p>
      {mobile && !m.mobile && <p className="callout warn">이 길은 휴대폰 앱에서 할 수 없다. PC 웹(Studio 는 화면 폭 768px 이상)에서 한다.</p>}
      <ol className="steps">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
        {lyrics && mode === 'custom' && <li>Lyrics 원문이 있는 프롬프트는 Instrumental 을 끄고 Lyrics 칸에 붙여 넣는다. {LYRICS_TAG_NOTE}</li>}
        {!compact && <li>{SAVE_STEP}</li>}
      </ol>
      <p className="muted small">
        산출물: {m.output} 비용: {m.cost}
      </p>
      {mode === 'custom' && !compact && <StudySettings />}
    </div>
  );
}

/**
 * 프롬프트 바로 아래에 두는 Suno 순서. 붙여 넣을 원문이 바로 위에 있으므로 모드 설명·비용은 빼고 순서만 보인다.
 * 화면 맨 위의 PC / 모바일 선택에 따라 순서가 바뀐다.
 */
export function ModeSteps({ mode }: { mode: SunoMode }) {
  const [env] = useWorkEnv();
  const m = SUNO_MODES[mode];
  const mobile = env === 'mobile';
  const steps = mobile && m.mobile ? m.mobile : m.steps;
  return (
    <div className="mode-steps">
      <p className="small">
        <strong>Suno 에서 하는 순서</strong> <ModeBadge mode={mode} />
      </p>
      {mobile && !m.mobile && <p className="callout warn small">이 모드는 휴대폰 앱에서 할 수 없다. PC 웹에서 한다.</p>}
      <ol className="steps small">
        {steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
    </div>
  );
}

/** open 이면 접지 않고 목록만 보인다. 단계 화면의 만들기 준비 페이지처럼 이 설정을 읽는 것이 그 자리의 할 일일 때 쓴다 */
export function StudySettings({ open = false }: { open?: boolean }) {
  const list = (
    <ul className="compact-list">
      {STUDY_SETTINGS.map((s) => (
        <li key={s.name}>
          <strong>{s.name}</strong>: {s.value} <span className="muted small">{s.why}</span>
        </li>
      ))}
    </ul>
  );
  if (open) return list;
  return (
    <details className="study-settings">
      <summary className="small">양식 재현용 권장 설정 (Advanced Options)</summary>
      {list}
    </details>
  );
}
