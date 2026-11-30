import { useWorkEnv } from '../lib/env';
import { cx } from '../lib/util';

/** 화면 맨 위의 PC / 모바일 전환. Suno 안내와 PC 전용 단계 표시가 여기에 따른다. */
export function EnvToggle() {
  const [env, setEnv] = useWorkEnv();
  return (
    <div className="env-toggle segmented" role="tablist" aria-label="작업 환경">
      <button role="tab" aria-selected={env === 'pc'} className={cx(env === 'pc' && 'on')} onClick={() => setEnv('pc')} title="Suno 웹 · Studio · Logic Pro 로 작업">
        PC
      </button>
      <button role="tab" aria-selected={env === 'mobile'} className={cx(env === 'mobile' && 'on')} onClick={() => setEnv('mobile')} title="휴대폰 Suno 앱으로 작업">
        모바일
      </button>
    </div>
  );
}
