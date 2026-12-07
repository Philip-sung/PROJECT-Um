import { z } from 'zod';

/**
 * Suno 에서 결과를 만드는 길.
 * custom = Create 의 Advanced(옛 이름 Custom), oneshot · loop = Create 의 Sounds,
 * cover = 오디오 업로드 → Cover, studio = Suno Studio, simple-midi = Create 의 Simple 에 MIDI 업로드.
 * id 의 custom 은 이미 쌓인 기록과 맞추려고 옛 이름을 그대로 둔다.
 */
export const SunoModeSchema = z.enum(['custom', 'oneshot', 'loop', 'cover', 'studio', 'simple-midi']);
export type SunoMode = z.infer<typeof SunoModeSchema>;

export interface SunoModeInfo {
  id: SunoMode;
  /** 화면에 보이는 이름 */
  label: string;
  /** 이 길이 맞는 학습 */
  bestFor: string;
  /** 한 번 생성으로 나오는 것과 길이 */
  output: string;
  /** 크레딧. 공식 문서에 없는 값은 비공식이라고 적는다 */
  cost: string;
  /** pc = 데스크톱 웹(Studio 는 화면 폭 768px 이상) */
  where: 'any' | 'pc';
  /** PC 웹 기준 순서 */
  steps: string[];
  /** 휴대폰 앱에서 되는 경우의 순서. 없으면 PC 에서 한다 */
  mobile?: string[];
}

/**
 * docs/study/07_Suno_운용_가이드.md 의 기준일에 help.suno.com · suno.com/blog · release notes · 요금표로 확인한 내용.
 * 공식 문서에 없는 수치(일반 곡 길이, Sounds 크레딧)는 비공식 관측, Sounds 길이는 사용자 실측이라고 밝혀 둔다.
 */
export const SUNO_MODES: Record<SunoMode, SunoModeInfo> = {
  custom: {
    id: 'custom',
    label: 'Create · Advanced',
    bestFor: '양식·악구·편성을 갖춘 완성된 곡. 다섯 단계의 거장 예시와 기준 프롬프트가 쓰는 기본 길이다.',
    output: '한 번에 2곡. 길이는 Duration 슬라이더로 정하고 최대 8분이다. 슬라이더를 두지 않으면 보통 2~4분이 나온다(비공식 관측).',
    cost: '2곡에 10 크레딧. Max Mode 를 켜면 더 든다.',
    where: 'any',
    steps: [
      'Create 화면 맨 위에서 Advanced 를 고른다(옛 도움말의 Custom 과 같은 모드). 오른쪽 위 모델은 v6, 낯선 해석을 원하면 v6-wild.',
      'Instrumental 을 켠다. Lyrics 칸에 구조 태그를 넣는 프롬프트라면 Instrumental 을 끄고 Lyrics 첫 줄의 [Instrumental] 태그로 보컬을 막는다.',
      'Styles 칸에 Style 원문을 붙여 넣는다. 마술봉(Style Augmentation · My Taste)은 쓰지 않는다. 우리가 쓴 양식 표지가 바뀌기 때문이다.',
      'Advanced Options 에서 Exclude 를 붙여 넣고, Variety 는 끈다(0). Variety 가 켜져 있으면 Style 문장이 매번 다시 쓰인다.',
      'Style Influence 는 Strong 쪽, Weirdness 는 50% 이하로 둔다. Duration 은 학습용으로 1분 30초~2분 30초가 알맞다.',
    ],
    mobile: [
      '하단 가운데 Create 를 누르고 오른쪽 위에서 Custom(웹의 Advanced)을 켠다.',
      'Instrumental 을 켜고 Styles 칸에 Style 을 붙여 넣는다.',
      'Advanced options 에 Exclude 칸이 보이면 Exclude 도 넣고 생성한다. 보이지 않으면 Style 문장의 지시만으로 생성하고 악기 순도 점수로 확인한다.',
    ],
  },
  oneshot: {
    id: 'oneshot',
    label: 'Sounds · One Shot',
    bestFor: '약 15초 독주로 듣는 악기 소리의 첫인상과 음역별 음색. 음 하나의 어택·감쇠·잔향은 여기서 얻을 수 없고 Logic 의 단음 MIDI 로 듣는다.',
    output: '한 번에 샘플 2개. 단음 하나가 아니라 약 15초짜리 짧은 트랙이 나온다(사용자 실측). 길이 칸이 없어서 문장에 "15 second long" 처럼 적는다.',
    cost: '공식 표기 없음. 출시 때 샘플 생성당 2 크레딧으로 알려졌다(비공식).',
    where: 'pc',
    steps: [
      'Create 화면 맨 위에서 Sounds 를 고른다(출시 때는 Custom 드롭다운 안에 있었다).',
      'Type 을 One Shot 으로 둔다. Key 칸은 음높이가 있는 악기면 원문에 적힌 조와 똑같이 맞춘다.',
      'One Shot 원문을 붙여 넣고 생성한다.',
    ],
  },
  loop: {
    id: 'loop',
    label: 'Sounds · Loop',
    bestFor: '정해진 BPM·조에서 끊김 없이 반복되는 음형. 리듬 패턴·오스티나토·그루브를 반복해서 들을 때 쓴다.',
    output: '한 번에 샘플 2개. 마디 수 칸이 없어서 문장에 "4-bar loop" 처럼 적는다.',
    cost: '공식 표기 없음. 출시 때 샘플 생성당 2 크레딧으로 알려졌다(비공식).',
    where: 'pc',
    steps: [
      'Create 화면 맨 위에서 Sounds 를 고르고 Type 을 Loop 로 둔다.',
      'BPM 칸과 Key 칸을 원문에 적힌 값과 똑같이 맞춘다. 문장보다 칸이 템포·조를 정확히 잡는다.',
      'Loop 원문을 붙여 넣고 생성한다. Studio 세션에 넣어 다른 파트와 함께 쓸 수도 있다.',
    ],
  },
  cover: {
    id: 'cover',
    label: 'Cover (오디오 업로드)',
    bestFor: '내가 정한 선율·진행(가이드 WAV, Logic bounce)을 지키며 음색과 양식만 바꿀 때.',
    output: '한 번에 2곡. Premier 는 최대 30분짜리 오디오를 올릴 수 있다. 선율 유지는 공식 기능이고 코드 유지는 보장되지 않는다.',
    cost: '일반 생성과 같은 단위로 든다. 원곡에 충실하게 하려면 Max Mode 를 권장하며 크레딧이 더 든다.',
    where: 'pc',
    steps: [
      'Create 의 Audio 영역으로 파일을 올리거나 곡의 More Actions(…) → Create → Cover Song 을 고른다.',
      'Styles · Lyrics · Exclude 를 붙여 넣는다. Audio Influence 슬라이더는 업로드할 때만 나타나며, 원음을 더 따르게 하려면 높인다.',
      '원곡에 가깝게 지키려면 Max Mode 를 켠다.',
    ],
  },
  studio: {
    id: 'studio',
    label: 'Suno Studio',
    bestFor: '음 하나하나를 지켜야 할 때. MIDI 클립을 프롬프트로 써서 그 음을 연주하는 악기 스템을 만든다.',
    output: '생성마다 클립 2개가 Take Lanes 에 쌓인다. Premier 는 Studio 안에서 받는 파일이 월 다운로드 한도에 세지 않는다.',
    cost: '스템 분리: Split from Mix · Advanced Split(Premier 전용, 약 100가지 악기) 스템당 10 크레딧, Auto Split 은 12개까지 50 크레딧. Get MIDI 10 크레딧. Studio 안의 생성 비용은 공식 표기 없음.',
    where: 'pc',
    steps: [
      'Chrome 으로 Studio 를 연다(Safari 는 Web MIDI 가 없다). 화면 폭 768px 이상의 PC·태블릿 전용이다.',
      '프로젝트의 Tempo · Time Signature 를 맞추고 .mid 를 MIDI 트랙에 올린다.',
      'MIDI 클립을 고르고 Chat Bar 에 채팅창 원문을 넣어 그 클립을 따르는 오디오 스템을 만든다.',
      '마음에 드는 테이크는 클립 우클릭 → Download, 전체는 Export 에서 WAV(32-bit)로 받는다.',
    ],
  },
  'simple-midi': {
    id: 'simple-midi',
    label: 'Create · Simple + MIDI',
    bestFor: 'Studio 없이 빠르게, MIDI 의 음과 타이밍에 음색만 입힐 때.',
    output: '한 번에 2곡. 데스크톱 웹의 Simple 모드에서 .mid/.midi 를 받는다(출시 때 v6-wild 로 동작).',
    cost: '2곡에 10 크레딧.',
    where: 'pc',
    steps: [
      '데스크톱 웹 Create 에서 Simple 을 고르고 + 메뉴 → MIDI 로 .mid 를 올리거나 끌어다 놓는다.',
      '곡 설명 원문을 붙여 넣는다. "올린 MIDI 의 음과 코드를 그대로 따르라"는 문장이 들어 있다.',
      'Simple 모드라 Exclude 를 쓸 수 없으므로, 악기 순도는 설명 문장으로만 지킨다.',
    ],
  },
};

/** Advanced 에서 양식을 재현할 때의 권장값. 학습 목적은 새로움보다 양식 표지가 그대로 들리는 것이다 */
export const STUDY_SETTINGS: readonly { name: string; value: string; why: string }[] = [
  { name: 'Model', value: 'v6', why: '대표 모델. 같은 프롬프트로 다른 해석을 들어 보고 싶을 때만 v6-wild 를 쓴다.' },
  { name: 'Variety', value: '끔 (0)', why: '켜 두면 Suno 가 Style 문장을 매번 고쳐 쓴다. 비공식 측정에서 끈 경우 54번 중 52번 원문이 유지됐다.' },
  { name: 'Style Augmentation', value: '쓰지 않음', why: 'Styles 칸의 마술봉(My Taste)이 문장을 늘리면 양식 표지가 흐려진다.' },
  { name: 'Style Influence', value: 'Strong 쪽 (약 70~80%)', why: 'Style 입력에 얼마나 가깝게 머물지 정한다.' },
  { name: 'Weirdness', value: '30~50%', why: '50% 가 "보통"이다. 양식 재현이 목적이라 Safe 쪽에 둔다.' },
  { name: 'Duration', value: '1:30~2:30', why: '공식 최대는 8분. v6 에서 지시한 악기가 첫 마디에만 나오거나 2분을 넘기면 흐려진다는 보고가 있어(비공식) 학습용은 짧게 만든다.' },
  { name: 'Max Mode', value: 'Cover · 긴 곡에서만', why: '공식 안내는 2분 넘는 곡, 원곡에 가까운 커버, 스타일 전환에 권한다. 크레딧이 더 든다.' },
];

/**
 * 공식 도움말에 bracket 메타 태그 목록은 없다. 웹 가사 편집기가 Verse · Outro 같은 구조 표시를 공식 기능으로 안내하므로,
 * 레슨의 Lyrics 태그는 구조 표시와 짧은 악기 지시만 쓴다.
 */
export const LYRICS_TAG_NOTE =
  '공식 도움말에는 대괄호 태그 목록이 없다. 웹 가사 편집기가 구조 표시(Verse, Outro 등)를 공식 기능으로 안내하므로, 태그는 구조와 짧은 악기 지시로만 쓰고 결과를 귀로 확인한다.';

/** 작곡가 이름에 대한 공식 입장(2026-08 Suno 블로그): 이름은 지우고 묘사로 바꾼다 */
export const NAME_POLICY =
  'Suno 는 프롬프트의 특정 아티스트 이름을 지우고 음악적 묘사로 바꾼다(2026-08 공식 블로그). 그래서 프롬프트에는 이름 대신 시대·형식·짜임새·주법 같은 양식 표지를 쓰고, 거장의 이름은 레퍼런스에만 둔다.';
