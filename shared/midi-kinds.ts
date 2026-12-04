import { z } from 'zod';

export const MidiKindSchema = z.enum(['single', 'melody', 'register', 'articulation', 'dynamics', 'pattern']);
export type MidiKind = z.infer<typeof MidiKindSchema>;

export const MIDI_KINDS: readonly { id: MidiKind; ko: string; desc: string }[] = [
  { id: 'single', ko: '단음', desc: '최저음 · sweet 가운데 · 최고음을 하나씩 길게 누른 뒤 짧게 한 번 치고, 음마다 충분히 쉰다(타악기는 한 번씩 친다). Suno 가 만들지 않는 음 하나의 어택·감쇠·잔향을 샘플 악기로 듣는다.' },
  { id: 'melody', ko: '표준 선율', desc: '8마디 연습 선율을 sweet spot에 맞춰 이조한 것. T1 음색 비교와 직접 연주용.' },
  { id: 'register', ko: '음역 스윕', desc: '최저음부터 최고음까지 장음계로 오르내린다. T2 음역 테스트용.' },
  { id: 'articulation', ko: '주법 템플릿', desc: '같은 음형을 legato·staccato·accent·긴 음으로 반복한다. Logic Articulation Set을 바꿔 가며 비교한다.' },
  { id: 'dynamics', ko: '강약 램프', desc: 'velocity를 pp에서 ff까지 올렸다 내리고, 긴 음에 CC1·CC11 스웰을 건다.' },
  { id: 'pattern', ko: '반주 패턴', desc: 'I–vi–IV–V 분산화음 8마디. T5 역할 테스트와 반주 음형 연습용.' },
];

/** 테스트 → 그 테스트에 맞는 기본 MIDI 템플릿 */
export const MIDI_FOR_TEST: Record<string, MidiKind> = {
  timbre: 'melody',
  register: 'register',
  articulation: 'articulation',
  dynamics: 'dynamics',
  role: 'pattern',
};
