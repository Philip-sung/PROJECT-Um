# Instrument Lab

Suno Pro와 Logic Pro로 악기를 하나씩 정복하는 로컬 학습 대시보드다. 모든 악기 페이지는 같은 템플릿을 쓰고, 채워지는 내용(정복하는 영역)만 악기마다 달라진다.

## 00 시작하기

- 설치: `npm install` (Node 20.19 이상)
- 실행: `npm start`
  - 브라우저가 `http://localhost:5199` 로 자동으로 열린다. 포트가 쓰이고 있으면 다음 번호로 넘어간다.
  - 자동으로 열리지 않게 하려면 `NO_OPEN=1 npm start` 로 실행한다.
- 빌드된 정적 파일로 실행: `npm run start:prod`

## 01 화면 구성

- 대시보드: 군별 진행도, 이어서 할 악기, 이번 달 생성·다운로드 예산을 한눈에 본다.
- 군 페이지: 같은 군 악기들의 음역 스펙트럼과 악기 카드.
- 악기 페이지: 아래 탭이 모든 악기에 똑같이 들어 있다.
  - 개요: 발음 원리, 음역 건반, 음색, 귀로 확인할 포인트, 헷갈리는 악기와 구분법, 참고 감상
  - Sounds: Suno Sounds의 One Shot·Loop 프롬프트
  - T1 음색 ~ T5 역할: 테스트별 Suno 프롬프트(Style·Exclude), 테스트용 MIDI, Suno 결과와 내 녹음 비교, 25점 평가 기록
  - 심화 탐구: 그 악기의 표현력을 끝까지 끌어내는 프롬프트
  - Logic 패치: 이 악기에 쓸 Logic 패치, 설치 여부, Articulation Set, 느낌 메모, 패치별 bounce
  - 내 연주: MIDI controller로 직접 녹음한 것 모아 보기
  - 스터디: notes.md 편집, 자료 파일, 링크
- 커리큘럼: 발음 원리가 비슷한 악기 묶음. 비교 실험실에서 같은 테스트 결과를 나란히 듣는다.
- Logic 아틀라스: Logic 패치 전체를 듣고 느낌을 적고 플래시카드로 외운다.
- 블라인드 테스트: 모은 오디오를 무작위로 틀고 악기 이름을 맞힌다.
- 평가 기록: 모든 생성 기록과 점수. CSV로 내려받는다.

## 02 한 악기를 정복하는 순서

- Sounds: One Shot으로 최저음·중간·최고음 단음을 듣는다.
- T1~T5: 탭마다 Style과 Exclude를 복사해 Suno Custom Mode에서 생성한다.
  - 좋은 결과만 내려받아 탭의 "Suno 결과" 칸에 끌어다 놓는다.
  - 내려받지 않은 결과도 Suno URL과 점수를 "생성 기록"에 남긴다.
  - 합격 기준은 총점 20점 이상, 악기 순도 4점 이상이다.
- MIDI: 탭의 MIDI를 받아 Suno Simple Mode에 올리거나 Logic 트랙에 놓고 같은 음형으로 비교한다.
- Logic 패치: 같은 MIDI로 패치를 바꿔 가며 듣고 bounce를 올리고 느낌을 한 줄로 적는다.
- 내 연주: 같은 음형을 MIDI controller로 직접 쳐서 녹음하고 "내 녹음" 칸에 올린다.
- 스터디: 노트 템플릿을 자기 말로 채운다.
- 블라인드 테스트: 정답률 80%(5문제 이상)를 넘기면 체크리스트를 완료한다.

## 03 폴더 구조

- `library/<군>/<악기>/`: 대시보드가 처음 쓸 때 자동으로 만든다. Finder에서 직접 파일을 넣어도 된다.
  - `00-sounds/`: Suno Sounds 결과
  - `01-timbre/` ~ `05-musical-role/`: 테스트별 폴더, 그 안에 `suno/` 와 `mine/`
  - `06-explore/`: 심화 탐구 결과
  - `07-logic-bounces/`: Logic bounce. 파일명이 패치 이름으로 시작하면 해당 패치 카드에 자동으로 붙는다.
  - `08-my-recordings/`: 자유 녹음
  - `09-study/`: PDF·이미지 등 자료
  - `notes.md`: 스터디 노트
  - `lab.json`: 체크리스트, 생성 기록, 평가 점수, 링크
- `library/evaluations.csv`: 전체 평가 기록. 평가를 저장할 때마다 다시 쓴다.
- `library/logic-notes.json`: Logic 패치별 느낌 메모·청취 여부·별점
- `library/.trash/`: 대시보드에서 지운 파일. 직접 비운다.
- 오디오·PDF·MIDI는 `.gitignore`로 git에서 빠진다. 기록용 JSON·노트만 추적된다.

## 04 카탈로그 고치기

- 위치: `catalog/instruments/<군>.json`. 군 정의는 `catalog/families.json`, 비교 단계는 `catalog/curriculum.json`.
- 형식: `shared/schema.ts` 의 `InstrumentSchema` (Zod)
- 검증: `npm run validate`
  - 스키마 오류뿐 아니라 음이름과 MIDI 번호 불일치, 존재하지 않는 Logic 패치 경로, 끊어진 악기 참조까지 잡는다.
- 서버가 켜져 있으면 JSON 저장 후 브라우저를 새로고침하면 반영된다.

## 05 Logic 패치 스캔

- `catalog/logic-patches.json` 은 Logic 앱 번들(`Contents/Resources/Patches/Instrument`)에서 읽은 패치 목록이다.
- 설치 여부는 실행 중에 매번 다시 판정한다. 패치가 요구하는 샘플 파일이 `/Library/Application Support/Logic` 아래에 있으면 설치된 것으로 본다.
- Sound Library Manager로 라이브러리를 더 받았거나 Logic을 업데이트했으면 설정 화면의 "다시 스캔" 또는 `npm run scan:logic` 을 실행한다.
- Logic 앱 위치가 다르면 `LOGIC_APP="/Applications/Logic Pro.app" npm run scan:logic` 처럼 지정한다.

## 06 명령어

- `npm start`: 개발 모드 서버(Vite) 실행
- `npm run start:prod`: 빌드 후 정적 파일로 실행
- `npm run validate`: 카탈로그 검증
- `npm run scan:logic`: Logic 패치 스냅샷 갱신
- `npm run typecheck`: TypeScript 검사
- `npm run smoke`: 임시 폴더에서 API 전체 흐름 점검 (실제 library는 건드리지 않는다)
- 환경 변수:
  - `PORT`: 기본 5199
  - `LIBRARY_DIR`: 라이브러리 위치 변경
  - `NO_OPEN=1`: 브라우저 자동 열기 끄기

## 07 Suno Pro 운용 메모

- Studio는 Premier 전용이므로 쓰지 않는다. Pro의 생성, Sounds, MIDI 업로드, Stem Separation과 Logic Pro를 결합한다.
- Pro의 월 다운로드 한도는 20회이므로, 모든 결과를 내려받지 말고 우수 결과만 내려받는다.
- MIDI는 생성 결과를 유도할 뿐, 음표와 주법을 완전히 고정하지는 않는다.
- Suno는 확률적 생성 모델이라 완벽한 단일 악기 분리를 보장할 수 없다. 악기 순도 평가가 그 검증 장치다.
