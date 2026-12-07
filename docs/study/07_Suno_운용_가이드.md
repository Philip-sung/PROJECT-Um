# Suno 운용 가이드

## 00 이 문서의 쓰임

- 대상: Suno Premier 와 Suno Studio 로 악기를 음색 · 음역 · 주법 · 강약 · 역할 순서로 공부하는 사람.
- 기준일: 2026-12-03 에 help.suno.com, suno.com/blog, suno.com/release-notes, suno.com/pricing 을 확인한 내용이다.
- 구분: 공식 문서에 있는 내용과, 공식 문서에 없어 사용자 측정이나 제3자 기사에서 가져온 내용을 나눠 적는다. 비공식 내용에는 "비공식"이라고 붙인다. 이 앱의 사용자가 Suno 를 직접 써서 확인한 내용에는 "사용자 실측"과 확인한 날짜를 붙이고, 제3자 관측과 어긋나면 사용자 실측을 따른다.
- 쓰임: 앱의 모든 프롬프트 카드에 붙은 모드 표시(Create · Advanced, Sounds · One Shot 등)와 순서 안내가 이 문서의 내용을 따른다. 코드에서는 `shared/suno.ts` 가 같은 내용을 담는다.

## 01 결론: Suno 는 무엇에 강하고 무엇에 약한가

- 강한 것: 양식, 편성, 분위기, 구조를 갖춘 완성된 곡을 만드는 일이다. 시대와 형식과 짜임새를 묘사하면 그 양식의 관습을 꽤 그럴듯하게 재현한다.
- 약한 것: 음 하나의 높이와 길이를 정확히 놓는 일, 코드 진행을 글자만으로 지키는 일이다.
- 다루지 않는 것: Suno 가 만드는 가장 작은 단위는 약 15초 이상의 단일 악기 선율로 보인다. 음 하나의 어택·감쇠·음높이처럼 그보다 작은 유닛 단위의 소리는 다루지 않고, Sounds 의 One Shot 도 단음 하나를 내지 않고 약 15초짜리 짧은 트랙을 만든다(사용자 실측, 2026-12-04).
- 앱의 결정: 그래서 학습의 중심을 "소리와 악기의 속성을 깊이 쓴 거장의 양식을 재현하게 하고, 그 결과를 음악사의 레퍼런스와 나란히 듣는 것"으로 옮겼다.
  - 음 하나의 속성: Suno 가 아니라 Logic 의 샘플 악기로 듣는다. 악기 페이지 Logic 패치 탭의 단음 MIDI 를 쓴다.
  - 악기 소리의 첫인상과 음역별 음색: Sounds 의 One Shot 으로 약 15초 독주를 만든다.
  - 정확한 음과 화성: 글자가 아니라 MIDI 를 Studio 에 올려 그 음을 연주하는 스템을 만든다.
  - 양식과 악기의 쓰임: Create 의 Advanced 로 완성된 소품을 만든다.

## 02 Create 화면의 세 모드

현재 Create 화면 맨 위에는 Simple, Advanced, Sounds 가 있다. 옛 도움말과 휴대폰 앱에 남아 있는 Custom 은 지금의 Advanced 와 같은 모드다. 같은 자리에서 Speech(베타)도 고를 수 있지만 이 앱에서는 쓰지 않는다.

### 02.00 Advanced

- 칸: Instrumental 스위치, Lyrics, Styles, Advanced Options, Title 이 있다. 옛 도움말은 Styles 칸을 "Style of Music" 이라고 부른다.
- Advanced Options: Exclude, Vocal Gender, Weirdness, Style Influence, Audio Influence(오디오를 올렸을 때만), Variety(v6), Max Mode, Duration 이 들어 있다. 공식 문서의 설명은 다음과 같다.
  - Weirdness: Safe 에서 Chaos 까지 움직이고 50% 가 "보통"의 결과다.
  - Style Influence: Style 입력에 얼마나 가깝게 머물지를 Loose 에서 Strong 까지 정한다.
  - Variety: Style 문장을 고쳐 써서 다양성을 만든다. 0 으로 두면 Style 태그를 그대로 통제한다.
  - Max Mode: 크레딧을 더 쓰고, 2분이 넘는 곡, 원곡에 가까운 커버, 스타일 전환, 일관된 보컬에 권장된다.
  - Duration: 2026-07-20 에 웹에 추가된 슬라이더로 곡 길이를 고른다.
- Styles 칸의 마술봉: Style Augmentation(My Taste)이 문장을 늘린다. 기본으로 켜져 있으므로 양식 재현에서는 쓰지 않는다.
- 모델: Create 오른쪽 위에서 v6, v6-wild, v6-mini 를 고른다. v6 와 v6-wild 는 Pro·Premier 용이고 v6-mini 는 모두가 쓴다. 고른 모델은 바꿀 때까지 유지된다.
- 글자 수: 공식 문서에는 없다. 출시일에 입력칸의 제한을 읽은 비공식 측정은 Styles 1,000자, Lyrics 5,000자, Exclude 1,000자다. 앱은 Styles 를 1,000자 안으로 만든다.

### 02.01 Simple 과 MIDI

- Simple: 곡을 자유롭게 묘사하는 한 칸이다. 곡, 재생목록, 오디오, 이미지, 영상을 함께 넣으면 Suno 가 작업 방식을 스스로 고른다.
- MIDI 업로드: 데스크톱 웹의 Simple 모드에서 .mid 와 .midi 를 받는다. Pro·Premier 용이고, 출시 때 v6-wild 로 동작했다. 공식 블로그는 "MIDI 파일의 음과 코드 진행을 그대로 쓰라"는 문장을 예시로 든다.
- 한계: Simple 에는 Exclude 칸이 없다. 공식 문서는 Simple 만 설명할 뿐 Advanced 가 MIDI 를 받지 않는다고 못 박지는 않는다.

### 02.02 Sounds: One Shot 과 Loop

- 정의: 효과음, 악기 샘플, 환경음을 만드는 실험적(베타) 기능이다. 출시 안내는 기타 리프, 베이스라인, 신스 릭 같은 원샷과 루프를 예로 들고 Studio 세션에서도 쓸 수 있다고 한다. v6 위에서 돌고 Pro 나 Premier 가 필요하다.
- 칸: Type(공식 설명으로 One Shot 은 짧은 소리 하나지만 실제 결과는 약 15초 트랙이다. Loop 는 끊김 없이 반복되는 클립), BPM(특히 음악적인 루프에 유용), Key(예: C major, A minor)가 있다. 길이 칸이나 마디 수 칸, 개수 칸은 없고 한 번에 샘플 2개가 나온다.
- 길이: 공식 수치는 없다. 공식 팁은 "너무 짧거나 길면 '5 second long sound of…' 처럼 길이를 적으라"는 것이다.
  - 사용자 실측(2026-12-04): One Shot 은 단음이나 한 번의 타격을 내지 않고 약 15초짜리 짧은 트랙을 만든다. 앱의 One Shot 원문은 그래서 "15 second long" 독주로 요청한다.
  - 비공식 관측: 원샷은 2초 안팎을 겨냥하고, 8초를 요청하면 7~13초가 나왔다는 제3자 보고가 있다. 사용자 실측과 어긋나므로 따르지 않는다.
- 공식 작성 팁: 구체적이고 짧게 쓰고, whoosh · rumble · crash 같은 흔한 소리 낱말을 쓰며, 원하는 소리가 안 나오면 묘사를 바꿔 다시 만든다. 효과음은 One Shot, 음악적인 요소나 배경은 Loop 를 쓴다.
- 비용과 휴대폰: 공식 표기가 없다. 출시 때 샘플 생성당 2 크레딧, 데스크톱 전용으로 알려졌다(비공식).

## 03 Cover 와 오디오 업로드

- 업로드 길이: Free 는 8분, Pro·Premier·Platinum 은 30분까지 올린다. 옛 도움말의 60초나 8분 표기는 지난 값이다.
- Cover: 올린 곡의 선율을 지키며 스타일을 바꾸는 공식 기능이고, 가사가 따라온다. 곡의 More Actions(…) 에서 Create, Cover Song 을 고른다. 코드 유지는 보장되지 않는다.
- Audio Influence: 오디오를 올렸을 때만 나타나는 슬라이더다. 공식 문서는 그 존재만 밝히고, 비공식 설명은 업로드한 오디오가 결과를 얼마나 끌어당기는지 정한다고 한다.
- 검사: 업로드와 가사는 Audible Magic, Musixmatch 등으로 검사된다. 저작권이 끝난 곡이라도 그 녹음에 저작권이 남아 있으면 막힐 수 있다. 그래서 앱은 레퍼런스 음원을 올리는 대신, 코드 랩의 가이드 WAV 나 Logic bounce 를 올린다.

## 04 Suno Studio

- 조건: Premier 와 Platinum 에서 쓰고, 화면 폭 768px 이상의 데스크톱·노트북·태블릿 전용이다. Chrome 을 권한다. Safari 에는 Web MIDI 가 없다.
- 트랙: 오디오 트랙과 MIDI 트랙을 쓴다. 생성마다 클립 2개가 Take Lanes 에 쌓인다.
- 글로 파트 만들기: Chat Bar 에 "후렴 아래에 어두운 신스 패드를 깔아 줘" 처럼 쓰면 프로젝트의 양식·조·템포에 맞는 파트가 생긴다.
- MIDI 로 파트 만들기: MIDI 클립을 새 오디오 생성의 프롬프트로 쓸 수 있고, 바깥에서 만든 MIDI 를 올릴 수 있다. 앱의 다섯 단계와 코드 랩이 만드는 .mid 가 이 길로 간다.
- 스템: 클립을 우클릭해 Split Stems 를 고른다.
  - Auto Split: 12개까지 50 크레딧.
  - Split from Mix: 스템당 10 크레딧.
  - Advanced Split: Premier 전용이고 약 100가지 악기 가운데 골라 스템당 10 크레딧.
- Get MIDI: Stems 패널에서 스템을 골라 10 크레딧에 MIDI 를 뽑는다.
- 시간과 조: Tempo, Time Signature, 클립별 Pitch, Stretch, Quantize 를 다룬다. Studio 1.2 에서는 박자표가 생성 모델에 전달되지 않는다고 했고, 2.0 에서 바뀌었다는 안내는 찾지 못했다.
- 내보내기: 곡 전체, 구간, 멀티트랙을 32-bit WAV 나 MP3 로 받는다. Premier 는 Studio 안에서 받는 파일이 월 다운로드 한도(60곡)에 세지 않는다.

## 05 산출물의 길이와 비용

- Create 한 번: 곡 2개가 나오고 10 크레딧이 든다. Max Mode 와 많은 이미지·영상 입력은 더 든다.
- 곡 길이: v6, v6-wild, v6-mini 모두 한 번에 최대 8분이다. Duration 슬라이더로 고를 수 있다.
  - 슬라이더를 두지 않았을 때: 공식 수치는 없다. 아이디어만으로 만든 곡은 보통 2~4분이고, v6 시험곡이 3분 8초와 3분 16초로 나왔다는 비공식 보고가 있다.
  - 학습용 권장: 1분 30초~2분 30초. 지시한 악기가 첫 마디에만 나오거나 2분을 넘기면 흐려진다는 v6 사용자 보고(비공식)가 있어 짧게 만들어 여러 번 비교한다.
- Sounds 한 번: 샘플 2개. 원샷은 약 15초짜리 트랙이 나온다(사용자 실측, 2026-12-04). 루프는 문장에 적은 마디 수를 따르려 한다(비공식).
- Extend · Replace Section · Add section: 공식 크레딧 표기가 없다. Replace Section 은 고른 구간을 2가지 버전으로 다시 만든다.
- 다운로드: Premier 는 월 60곡이고 남은 횟수는 이월되지 않는다. 듣기만 하면 한도를 쓰지 않으므로, 좋은 결과만 받고 나머지는 링크로 남긴다.

## 06 학습 목적별로 고르는 길

- 음 하나의 어택·감쇠·잔향: Suno 로는 얻을 수 없다. 악기 페이지 Logic 패치 탭의 단음 MIDI 를 샘플 악기로 재생해 듣는다.
- 악기 소리의 첫인상과 음역별 음색: Sounds 의 One Shot 으로 약 15초 독주를 만든다. 음 이름 대신 low · middle · high register 같은 음역 낱말로 요청하고, 음높이가 있으면 Key 칸을 원문에 적힌 조와 똑같이 맞춘다.
- 반복 음형, 리듬 주기, 오스티나토: Sounds 의 Loop. BPM 과 Key 는 칸에 넣고, 마디 수는 문장에 적는다.
- 양식과 악기의 쓰임(음색, 음역, 주법, 강약, 역할): Create 의 Advanced. 앱의 다섯 단계에서 거장 예시와 기준 프롬프트가 쓰는 기본 길이다.
- 정확한 음과 화성: 코드 랩이나 다섯 단계의 .mid 를 Studio 에 올려 MIDI 클립을 따르는 스템을 만든다. Studio 를 못 쓰는 자리에서는 Simple 에 MIDI 를 올린다.
- 정한 선율을 지키며 음색만 바꾸기: 가이드 WAV 나 Logic bounce 를 올려 Cover 한다.
- 한 곡 안의 구간만 고치기: Replace Section, 또는 v6 의 자연어 편집(예: 후렴만 다른 악기로)을 쓴다.

## 07 프롬프트 작성 원칙

### 07.00 이름 대신 양식 표지

- 공식 입장: Suno 는 특정 아티스트를 지목한 프롬프트를 받으면 이름을 지우고 음악적 묘사로 돌린다고 2026년 8월 공식 블로그에서 밝혔다.
- 비공식 정황: 소송 서류 보도에 따르면 Suno 는 2026년 1월까지 이름을 막았고 그 뒤로는 이름을 묘사로 바꿔 생성한다. Suno 의 공개 곡 목록에는 작곡가 이름이 들어간 Style 문장이 보이지만, 모델이 실제로 무엇을 받았는지는 알 수 없다.
- 앱의 원칙: 프롬프트에는 거장의 이름을 넣지 않고, 그 거장을 거장으로 만든 표지(시대, 형식, 짜임새, 화성, 리듬, 편성, 주법, 공간)를 묘사한다. 이름은 레퍼런스와 레슨 제목에만 둔다. 이렇게 하면 프롬프트를 읽는 것만으로 그 양식의 핵심을 복습하게 된다.

### 07.01 Styles 원문의 순서와 길이

- 순서: 공식 문서에는 태그 가중치에 대한 설명이 없다. 앱은 장르와 형식과 시대, 분위기, 편성과 역할, 주법과 화성과 짜임새, 공간과 녹음, 템포 순으로 쓴다. 가장 중요한 표지를 앞에 둔다.
- 편성: "Only one cello is playing" 처럼 연주하는 악기를 못 박는다. Suno 의 고전음악 안내는 하나의 분명한 목소리가 생각을 말하게 하라고 하고, 관현악 안내는 악기군을 한꺼번에 겹치지 말고 차례로 더하라고 한다.
- 템포: Suno 의 고전음악 안내는 메트로놈 숫자보다 물리적 성격을 묘사하라고 한다. 앱은 "slow and stately triple meter" 같은 묘사와 대략의 BPM 을 함께 쓴다. 비공식 측정은 글로 쓴 BPM 이 대략의 안내일 뿐 정확히 고정되지 않는다고 한다.
- 길이: 공식 권장 길이는 없다. 앱의 원문은 250~700자 안에서 핵심 표지 4~7묶음을 쓴다.

### 07.02 Exclude

- 공식 안내는 원하지 않는 악기를 Styles 가 아니라 Exclude 에 넣으라고 한다.
- 원칙: 요청한 악기를 Exclude 에 넣지 않는다. 연주곡이면 vocals, singing 을 넣고, 독주면 다른 악기를 막는다.
- 고전·전통 양식: Suno 가 극적인 음악에 전자 타악기와 신스 패드를 덧붙이는 경향(비공식 관찰)이 있어 synth pads, electronic drums, modern pop production 같은 항목을 넣는다.

### 07.03 Lyrics 칸의 구조 태그

- 공식 상태: 현재 도움말에는 대괄호 태그 목록이 없다. 웹 가사 편집기가 Verse, Outro 같은 구조 표시로 곡의 흐름을 알려 주는 기능을 공식으로 안내한다.
- 앱의 쓰임: 형식 자체가 배울 거리인 레슨(변주곡, 샤콘, 산조의 장단 순서, 라가의 단계, 볼레로의 악기 바꿈)에서만 쓴다. 첫 줄에 [Instrumental] 을 두고, 섹션마다 짧은 태그 한 줄을 쓴다.
- 순서: 가사 칸을 쓰려면 Instrumental 스위치를 끄고, [Instrumental] 태그와 Exclude 의 vocals 가 보컬을 막게 한다. 결과는 반드시 귀로 확인한다.

### 07.04 고전·세계 음악에서 Suno 가 흔히 하는 실수

- 신스 덧칠: 극적인 곡에 하이브리드 전자 타악기나 신스 패드를 붙인다(비공식). Exclude 로 막는다.
- 악기 사라짐: 지정한 악기가 첫 마디에만 나오고 사라진다는 v6 보고가 있다(비공식). 길이를 짧게 하고 "Only … is playing" 을 쓴다.
- 이국풍 상투구: 일반적인 "동양풍" 5음 음계와 징·피리 조합으로 흐른다. 세계 음악 레슨은 그 전통의 악기, 장단·탈라·이카 이름, 주법 이름을 정확히 적는다.
- 조율의 한계: 가믈란의 slendro·pelog 나 마캄의 중간 음정을 지정하는 방법은 공식 안내에 없다. 결과의 음정이 평균율로 눌렸는지 레퍼런스와 비교해 듣는다.
- Suno 의 장르 안내: 국악(굿거리 장단, 경기·남도 소리), 판소리(소리꾼, 고수, 추임새, 진양조·중모리·휘모리), 일본(고토·샤쿠하치·샤미센·타이코와 하나의 주선율), 인도(힌두스타니와 카르나틱을 먼저 고를 것), 아랍(탁심과 작곡된 합주의 구분, 10/8 의 samāʿī thaqīl), 가믈란(맞물리는 파트를 묘사할 것)에 대한 작성 요령을 suno.com 의 장르 페이지에 두고 있다.

## 08 양식 재현용 권장 설정

- Model: v6. 같은 프롬프트의 다른 해석을 들어 보고 싶을 때만 v6-wild.
- Variety: 끈다(0). 비공식 측정에서 Variety 를 Normal 로 두면 30번 모두 Style 문장이 고쳐 쓰였고, 끄면 54번 중 52번 원문이 유지됐다.
- Style Augmentation: 쓰지 않는다.
- Style Influence: Strong 쪽(약 70~80%).
- Weirdness: 30~50%. 50% 가 보통이다.
- Duration: 1분 30초~2분 30초.
- Max Mode: Cover 를 원곡에 가깝게 할 때와 긴 곡에서만 켠다.

## 09 확인하지 못한 것

- Styles · Lyrics · Exclude 의 공식 글자 수 제한.
- Duration 슬라이더의 범위와 기본값, 일반 곡과 연주곡의 공식 평균 길이.
- Max Mode, Extend, Add section, Replace Section, v6 Cover, Studio 안 생성, Studio 2.0 의 드래그 MIDI 변환의 정확한 크레딧.
- Sounds 의 크레딧과 휴대폰 앱 지원.
- One Shot 의 결과 길이가 문장에 적은 초 수에 따라 달라지는지. 15초보다 짧게 적었을 때 더 짧게 나오는지는 확인하지 못했다.
- One Shot 이 원문의 음역 낱말, "음 몇 개를 드문드문 놓고 사이를 비운다", "두세 번만 친다" 같은 지시를 얼마나 지키는지.
- Advanced 모드가 MIDI 를 막는지 여부, Custom 이 Advanced 로 이름이 바뀐 날짜.
- 태그 가중치, 공식 권장 프롬프트 길이, 공식 대괄호 태그 목록, 글로 쓴 BPM·조를 얼마나 지키는지.
- 저작권이 끝난 작곡가 이름에 대한 공식 입장.
- Studio 2.0 이 박자표를 생성 모델에 보내는지 여부.

## 10 출처

- 요금과 한도: https://suno.com/pricing , https://suno.com/blog/suno-updates-tos
- Create 와 모드: https://help.suno.com/en/articles/10625537 , https://help.suno.com/en/articles/3726721 , https://help.suno.com/en/articles/6141377 , https://help.suno.com/en/articles/13924481 , https://help.suno.com/en/articles/13924993
- Duration 슬라이더: https://suno.com/release-notes/duration-slider-on-web
- Sounds: https://suno.com/release-notes/make-loops-and-samples-from-scratch-with-sounds
- MIDI: https://help.suno.com/en/articles/14594177 , https://suno.com/blog/MIDI-in-create
- Cover: https://help.suno.com/en/articles/2872257 , https://suno.com/blog/covers
- Studio: https://help.suno.com/en/articles/13670529 , https://help.suno.com/en/articles/13670721 , https://suno.com/blog/studio-2 , https://help.suno.com/en/articles/13925185 , https://help.suno.com/en/articles/13925249
- 곡 길이: https://help.suno.com/en/articles/13924929
- 이름 정책: https://suno.com/blog/building-the-future-of-music-responsibly
- Suno 장르 안내: https://suno.com/music-library/genres/classical , https://suno.com/music-library/genres/orchestral , https://suno.com/music-library/genres/baroque-music , https://suno.com/music-library/genres/korean-folk-music , https://suno.com/music-library/genres/pansori , https://suno.com/music-library/collections/gamelan
- 비공식: https://hookgenius.app/learn/suno-v6-guide/ , https://hookgenius.app/learn/suno-character-limits/ , https://www.gearnews.com/suno-v6-problems-tech/ , https://wavecanvas.io/suno-prompts/classical
