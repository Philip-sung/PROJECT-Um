import type { Instrument, PromptItem, TestId } from '../../shared/schema';
import { stageExamples, type StageExample, type StyleLesson } from '../../shared/styles';

// ─────────────────────────────────────────────────────────────
// 다섯 단계 화면을 n.1, n.2 … 의 페이지로 나눈다.
// 단계 화면과 ▶ 플레이어가 같은 페이지 목록을 써야, 플레이어가 마지막 페이지에서만 완료를 받는다.
// ─────────────────────────────────────────────────────────────

/** 악기 페이지의 탭 id 와 단계 */
export const STAGE_TABS: Readonly<Record<string, TestId>> = { t1: 'timbre', t2: 'register', t3: 'articulation', t4: 'dynamics', t5: 'role' };

/** 단계 이름. 페이지 제목과 위치 표시에 쓴다 */
export const STAGE_KO: Readonly<Record<TestId, string>> = { timbre: '음색', register: '음역', articulation: '주법', dynamics: '강약', role: '역할' };

/** 기준선 프롬프트를 한 페이지에 몇 개까지 두는가 */
const BASELINES_PER_PAGE = 4;

/** 양식 없이 속성만 떼어 요청하는 기준선 하나. 음색은 가운데 음역, 음역은 전체와 바깥(낮은·높은) 음역으로 나눠 두 단계가 겹치지 않게 한다 */
export type BaselineSpec = { kind: 'oneshot'; band: 'low' | 'mid' | 'high' } | { kind: 'sweep' } | { kind: 'item'; item: PromptItem } | { kind: 'loop' };

export function baselineSpecs(test: TestId, ins: Instrument): BaselineSpec[] {
  const pitched = ins.midi.kind === 'pitched';
  if (test === 'timbre') return [{ kind: 'oneshot', band: 'mid' }];
  if (test === 'register') return pitched ? [{ kind: 'sweep' }, { kind: 'oneshot', band: 'low' }, { kind: 'oneshot', band: 'high' }] : [{ kind: 'sweep' }];
  const items = test === 'articulation' ? ins.articulations : test === 'dynamics' ? ins.dynamics.techniques : ins.roles;
  const specs: BaselineSpec[] = items.map((item) => ({ kind: 'item', item }));
  return test === 'role' ? [...specs, { kind: 'loop' }] : specs;
}

/** title 은 제목만 읽어도 무엇을 하는 페이지인지 알게 짓고, does 는 그 페이지에서 할 일을 한 문장으로 적는다 */
export type StagePage = { title: string; does: string } & (
  | { kind: 'know' }
  | { kind: 'setup' }
  | { kind: 'example'; example: StageExample; index: number }
  | { kind: 'baseline'; specs: BaselineSpec[] }
  | { kind: 'midi' }
  | { kind: 'results' }
);

export function stagePages(ins: Instrument, test: TestId, lessons: readonly StyleLesson[]): StagePage[] {
  const examples = stageExamples(ins, test, lessons);
  const specs = baselineSpecs(test, ins);
  const chunks: BaselineSpec[][] = [];
  for (let i = 0; i < specs.length; i += BASELINES_PER_PAGE) chunks.push(specs.slice(i, i + BASELINES_PER_PAGE));
  const ko = STAGE_KO[test];
  return [
    { kind: 'know', title: `${ko} 알기`, does: `이 악기의 ${ko}을 읽고 귀로 확인할 점을 익힌다. 이 페이지에서는 아직 Suno 를 쓰지 않는다.` },
    { kind: 'setup', title: '만들기 준비', does: '이 단계의 모든 프롬프트에 들어갈 BPM 과 녹음 방식을 정하고, 이 단계에서 할 일의 순서를 본다.' },
    ...examples.map(
      (example, index): StagePage => ({
        kind: 'example',
        title: `예시 ${index + 1}: ${example.title}`,
        does:
          example.kind === 'listen'
            ? '실제 연주를 듣는다. 이 연주에는 프롬프트가 없어서, 뒤의 양식 없이 만들기 페이지에서 만든 결과와 비교한다.'
            : '실제 연주를 먼저 듣고, 아래 프롬프트로 Suno 에서 만든 결과를 같은 귀로 비교한다.',
        example,
        index,
      }),
    ),
    ...chunks.map(
      (c, i): StagePage => ({
        kind: 'baseline',
        title: chunks.length > 1 ? `양식 없이 만들기 (${i + 1}/${chunks.length})` : '양식 없이 만들기',
        does: `양식 없이 ${ko}만 떼어 요청하는 프롬프트로 만든다. 앞의 예시로 만든 결과와 비교하는 기준이 된다.`,
        specs: c,
      }),
    ),
    { kind: 'midi', title: 'MIDI 로 같은 음형 비교', does: '같은 MIDI 음형을 Suno Studio 와 Logic 에서 각각 연주시켜, 음은 같고 소리만 다른 두 결과를 비교한다.' },
    { kind: 'results', title: '결과 올리고 정복 체크', does: '받은 결과 파일을 올리고 기록과 점수를 확인한 뒤, 이 단계를 마쳤으면 정복을 체크한다.' },
  ];
}

/** 주소의 페이지 번호(1부터). 없거나 범위 밖이면 첫 페이지 */
export function pageIndex(sub: string | undefined, count: number): number {
  const n = Number(sub);
  return Number.isInteger(n) && n >= 1 && n <= count ? n - 1 : 0;
}
