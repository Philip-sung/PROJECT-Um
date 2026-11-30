import { useEffect, useState } from 'react';
import { SUNO_PLANS, SunoPlanSchema, type Settings } from '../../shared/schema';
import { Section, Segmented } from '../components/ui';
import { api } from '../lib/api';
import { ENV_LABEL, useWorkEnv } from '../lib/env';
import { useStore } from '../lib/store';

export function SettingsPage() {
  const { settings, setSettings, overview, logic, loadLogic, refreshOverview } = useStore();
  const [s, setS] = useState<Settings>(settings);
  const [msg, setMsg] = useState('');
  const [scanning, setScanning] = useState(false);
  const [env, setEnv] = useWorkEnv();
  useEffect(() => setS(settings), [settings]);
  useEffect(() => {
    void loadLogic().catch(() => undefined);
  }, [loadLogic]);

  const num = (k: 'defaultBpm' | 'monthlyGenerationBudget' | 'monthlyDownloadBudget', v: string) => {
    const n = Number(v);
    if (Number.isFinite(n) && n > 0) setS({ ...s, [k]: Math.round(n) });
  };

  return (
    <div className="page narrow">
      <header className="fam-hero">
        <h1>설정</h1>
      </header>
      <Section title="작업 환경" sub="이 기기에서 무엇으로 작업하는지. 기기마다 따로 기억한다(휴대폰은 모바일, Windows·Mac 은 PC). 화면 맨 위에서도 바꿀 수 있다.">
        <Segmented value={env} options={[{ id: 'pc', label: 'PC (Suno 웹 · Studio · Logic)' }, { id: 'mobile', label: '모바일 (Suno 앱)' }]} onChange={setEnv} />
        <ul className="plain small">
          <li>모바일: Suno 안내가 안드로이드·iOS 앱 메뉴(하단 Create · 오른쪽 위 Custom)를 기준으로 바뀐다. Sounds · MIDI 업로드 · Studio · Logic 처럼 PC 에서만 되는 단계는 "PC 에서" 표시가 붙고, ▶ 로 넘겨 두면 경로 끝에서 다시 돌아온다.</li>
          <li>PC: Suno 웹(Create · Studio)과 Logic Pro 를 쓰는 안내가 나온다. 코드 랩은 MIDI → Studio 갈래로 시작한다.</li>
          <li>지금 이 기기: {ENV_LABEL[env]}</li>
        </ul>
      </Section>

      <Section title="Suno 요금제" sub="다운로드 한도와 쓸 수 있는 기능(Studio · Get MIDI)이 요금제에 따라 달라진다.">
        <Segmented
          value={s.sunoPlan}
          options={SunoPlanSchema.options.map((id) => ({ id, label: SUNO_PLANS[id].label }))}
          onChange={(v) => {
            const plan = SunoPlanSchema.safeParse(v);
            if (plan.success) setS({ ...s, sunoPlan: plan.data, monthlyDownloadBudget: SUNO_PLANS[plan.data].downloads });
          }}
        />
        <p className="muted small">
          {SUNO_PLANS[s.sunoPlan].label}: 월 {SUNO_PLANS[s.sunoPlan].credits.toLocaleString()} 크레딧 · 다운로드 월 {SUNO_PLANS[s.sunoPlan].downloads}곡 · 업로드 최대 {SUNO_PLANS[s.sunoPlan].uploadMinutes}
          {SUNO_PLANS[s.sunoPlan].studio ? ' · Studio 사용(PC·태블릿, Studio 안에서 받는 파일은 다운로드 한도에 세지 않음) · 스템의 Get MIDI 10크레딧' : ''}. 바꾸면 다운로드 한도가 맞춰지고, 아래 저장을 눌러야 남는다.
        </p>
      </Section>

      <Section title="실험 기본값" sub="모든 악기 페이지의 프롬프트 생성기와 월간 예산 표시에 쓰인다.">
        <div className="grid-2">
          <label>
            기본 BPM
            <input type="number" value={s.defaultBpm} onChange={(e) => num('defaultBpm', e.target.value)} />
          </label>
          <label>
            Suno 모델 표기 (생성 기록 기본값)
            <input value={s.sunoModel} onChange={(e) => setS({ ...s, sunoModel: e.target.value })} />
          </label>
          <label>
            월간 생성 작업 예산
            <input type="number" value={s.monthlyGenerationBudget} onChange={(e) => num('monthlyGenerationBudget', e.target.value)} />
          </label>
          <label>
            월간 다운로드 한도
            <input type="number" value={s.monthlyDownloadBudget} onChange={(e) => num('monthlyDownloadBudget', e.target.value)} />
          </label>
        </div>
        <label className="inline">
          <input type="checkbox" checked={s.dry} onChange={(e) => setS({ ...s, dry: e.target.checked })} /> 건조한 녹음 · 반주 없는 독주를 기본으로
        </label>
        <div className="row gap">
          <button
            className="btn primary"
            onClick={async () => {
              const saved = await api.saveSettings(s);
              setSettings(saved);
              refreshOverview();
              setMsg('저장됨');
            }}
          >
            저장
          </button>
          <span className="muted small">{msg}</span>
        </div>
        <p className="muted small">
          설계안의 초기 운영안: 월 4종 × 테스트 5종 × 최대 2회 = 생성 작업 40회. 한 번의 생성에서 여러 후보가 반환되고 모드마다 크레딧이 달라서, 작업 횟수를 크레딧 소모량과 같다고 보면 안 된다. Pro의 Auto Split은 50크레딧, Split from Mix는 대상·보완 트랙에 각각 10크레딧이 든다. 독주가 처음부터 잘 나왔다면 Stem 추출은 생략한다.
        </p>
      </Section>

      <Section title="Logic Pro" sub="패치 목록은 Logic 앱 번들에서 읽은 스냅샷(catalog/logic-patches.json)이다. Sound Library Manager로 라이브러리를 더 받으면 다시 스캔한다.">
        {logic && (
          <p className="small">
            {logic.found ? logic.logicApp : 'Logic Pro 앱을 찾지 못함'} · 버전 {logic.logicVersion} · 스캔 {logic.scannedAt.slice(0, 19).replace('T', ' ')} · 설치 {logic.patches.filter((p) => p.installed).length}/
            {logic.patches.length}
          </p>
        )}
        {overview && !overview.capabilities.logicScan && (
          <p className="muted small">이 서버에는 Logic Pro가 없어서 다시 스캔할 수 없다. Mac에서 npm run scan:logic 으로 스냅샷을 갱신하고 배포하면 설치 여부도 함께 반영된다.</p>
        )}
        <button
          className="btn"
          disabled={scanning || overview?.capabilities.logicScan !== true}
          onClick={async () => {
            setScanning(true);
            try {
              const r = await api.rescanLogic();
              await loadLogic(true);
              setMsg(`패치 ${r.patches}개 다시 스캔함`);
            } catch (e) {
              setMsg(e instanceof Error ? e.message : '스캔 실패');
            } finally {
              setScanning(false);
            }
          }}
        >
          {scanning ? '스캔 중…' : 'Logic 패치 다시 스캔'}
        </button>
      </Section>

      <Section title="라이브러리 폴더" sub="다운로드한 Suno 결과, 내 녹음, 스터디 자료가 저장되는 곳.">
        <p className="small mono">{overview?.libraryDir}</p>
        {overview?.capabilities.finder && (
          <button className="btn" onClick={() => void api.open()}>
            Finder에서 열기
          </button>
        )}
      </Section>

      {overview?.capabilities.auth && (
        <Section title="로그인" sub="이 기기의 세션은 90일 동안 유지된다. 비밀번호를 바꾸면 모든 기기의 세션이 끊긴다.">
          <button
            className="btn"
            onClick={async () => {
              await api.logout();
              window.location.assign('/login');
            }}
          >
            로그아웃
          </button>
        </Section>
      )}
    </div>
  );
}
