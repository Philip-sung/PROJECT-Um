# Instrument Lab

Suno Pro와 Logic Pro로 악기를 하나씩 정복하는 학습 대시보드다. 모든 악기 페이지는 같은 템플릿을 쓰고, 채워지는 내용(정복하는 영역)만 악기마다 달라진다. Mac에서 로컬로 띄우거나, 클러스터에 올려 `https://mzmz.monster` 웹앱으로 쓴다.

## 00 시작하기

- 설치: `pnpm install` (Node 20.19 이상). 이미지 빌드가 `pnpm-lock.yaml` 로 설치하므로 의존성을 바꿀 때도 pnpm 을 쓴다.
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
  - 코드 랩: 코드 진행·BPM·패턴을 직접 정해 미리 듣고, MIDI·가이드 WAV·Suno 프롬프트를 한 진행에서 뽑는다. 음높이가 있는 악기에만 있다.
  - 심화 탐구: 그 악기의 표현력을 끝까지 끌어내는 프롬프트
  - Logic 패치: 이 악기에 쓸 Logic 패치, 설치 여부, Articulation Set, 느낌 메모, 패치별 bounce
  - 내 연주: MIDI controller로 직접 녹음한 것 모아 보기
  - 스터디: notes.md 편집, 자료 파일, 링크
- 커리큘럼: 발음 원리가 비슷한 악기 묶음. 비교 실험실에서 같은 테스트 결과를 나란히 듣는다.
- Logic 아틀라스: Logic 패치 전체를 듣고 느낌을 적고 플래시카드로 외운다.
- 블라인드 테스트: 모은 오디오를 무작위로 틀고 악기 이름을 맞힌다.
- 평가 기록: 모든 생성 기록과 점수. CSV로 내려받는다.
- 기록·복원: 모든 변경의 되돌리기·다시하기, 복원 지점, 초기화. 화면 맨 위의 ↶ ↷ 버튼과 Ctrl/⌘+Z로도 된다.

## 02 ▶ 학습 플레이어

화면 아래 가운데에 늘 떠 있는 플레이어다. 어디로 갈지 고를 필요 없이 ▶ 하나로 다음 영역으로 넘어간다.

- 버튼
  - ▶ 이어서: 지금 다른 화면에 있으면 현재 영역으로 이동한다.
  - ✓ 완료 · 다음: 현재 영역 화면에 있으면 초록색으로 바뀌고, 누르면 그 영역을 완료로 기록하고 다음 영역으로 넘어간다. 악기 영역이면 체크리스트가, Logic 패치 영역이면 "들어 봤음"이 함께 체크된다.
  - ⏮ / ⏭: 같은 경로의 앞 영역으로 돌아가거나, 완료 표시 없이 건너뛴다. 건너뛴 영역은 경로 끝에서 다시 돌아온다.
  - ☰: 학습 경로 목록과 지난 기록을 연다.
- 학습 경로는 여러 개이고, 체크해 둔 경로를 ▶ 가 돌아가며 순회한다.
  - 커리큘럼 순 악기 정복: 비교 단계 순서로 악기마다 개요 · Sounds · T1~T5 · 코드 랩 · Logic 패치 · 내 연주 · 스터디 · 블라인드를 진행하고, 단계가 끝나면 비교 실험실에 들른다. 기본으로 켜져 있다. 음높이가 없는 악기는 코드 랩을 건너뛴다.
  - Logic 패치 청취: 설치된 패치를 하나씩 듣고 느낌을 적는다. 기본으로 켜져 있다. 라이브러리를 더 받고 다시 스캔하면 경로가 길어진다.
  - 군별 정복(현악기 정복 등 10개): 필요할 때 켠다.
- 순회 규칙
  - 한 묶음(악기 하나, 또는 Logic 패치 8개)을 마치면 다음 경로로 차례가 넘어간다.
  - 경로마다 위치를 따로 기억하고, 같은 영역은 경로가 달라도 한 번만 하면 된다.
  - 이미 완료한 영역은 자동으로 건너뛴다.
- 기록: 누를 때마다 시각·동작·영역이 `library/journey.json` 에 쌓이고, 대시보드의 "지금 할 영역"과 ☰ 의 "지난 기록"에서 볼 수 있다.
- 다른 악기 페이지를 보고 있으면 플레이어 위에 "지금 보는 ○○부터 이어가기"가 떠서, 그 악기로 위치를 옮길 수 있다.

## 03 한 악기를 정복하는 순서

▶ 플레이어가 아래 순서대로 데려가 준다. 각 영역에서 할 일은 다음과 같다.

- Sounds: One Shot으로 최저음·중간·최고음 단음을 듣는다.
- T1~T5: 탭마다 Style과 Exclude를 복사해 Suno Custom Mode에서 생성한다.
  - 좋은 결과만 내려받아 탭의 "Suno 결과" 칸에 끌어다 놓는다.
  - 내려받지 않은 결과도 Suno URL과 점수를 "생성 기록"에 남긴다.
  - 합격 기준은 총점 20점 이상, 악기 순도 4점 이상이다.
- MIDI: 탭의 MIDI를 받아 Suno Simple Mode에 올리거나 Logic 트랙에 놓고 같은 음형으로 비교한다.
- Logic 패치: 같은 MIDI로 패치를 바꿔 가며 듣고 bounce를 올리고 느낌을 한 줄로 적는다.
- 내 연주: 같은 음형을 MIDI controller로 직접 쳐서 녹음하고 "내 녹음" 칸에 올린다.
- 코드 랩: 진행을 정해 Suno에 세 갈래로 보내고, 결과마다 코드 유지 점수를 남긴다.
- 스터디: 노트 템플릿을 자기 말로 채운다.
- 블라인드 테스트: 정답률 80%(5문제 이상)를 넘기면 체크리스트를 완료한다.

## 04 코드 랩

코드 진행과 BPM을 정확히 지켜야 하는 실험을 위한 탭이다. 한 진행(Score)에서 미리듣기, MIDI, 가이드 WAV, Suno 프롬프트를 모두 만들기 때문에 산출물끼리 코드나 템포가 어긋날 수 없다.

- 진행 설정
  - 조: 바꾸면 차트의 코드가 함께 이조된다. ♭ / ♯ 로 반음씩 옮긴다.
  - BPM · 박자: 4/4, 3/4, 6/8을 고른다.
  - 보이스 리딩: 켜면 앞 화음에서 가장 적게 움직이는 자리바꿈을 고른다. 꺼도 같은 코드는 항상 같은 음이 된다.
- 코드 차트
  - 문법: 마디는 `|`, 한 마디에 코드 둘은 공백, `.` 앞 코드 연장, `%` 앞 코드 다시 치기, `NC` 쉼. 예: `Fm | Db | Ab . . Eb/G`
  - 지원 코드: 장·단3화음, 5, 7, maj7, m7, mMaj7, dim, dim7, m7b5, aug, sus2, sus4, 7sus4, 6, m6, add9, madd9, 9, maj9, m9, 슬래시 코드. 표에 없는 기호는 빨간색 오류로 표시되고 산출물에 들어가지 않는다.
  - 팔레트: 지금 조의 다이아토닉 코드를 누르면 선택한 섹션에 새 마디로 붙는다. Shift+클릭은 같은 마디에 붙인다.
  - 진행 프리셋: 팝, 50년대, 캐논, ii–V–I, 시네마틱(i–VI–III–VII), 안달루시아, 단조 발라드, 12마디 블루스.
  - 마디 칸: 코드 이름, 화성 기능(로마 숫자), 첫 파트가 실제로 내는 음을 보여 준다. 마디를 누르면 거기부터 듣는다. 스페이스로 재생·정지한다.
- 편성
  - 파트는 넷까지 둔다. 파트마다 악기, 패턴, 옥타브, 세기, 음소거를 정한다.
  - 패턴: 블록 화음, 스트럼, 리듬 컴핑, 분산화음, 베이스 라인, 가이드 선율. 화음을 한 번에 낼 수 없는 악기에는 앞의 세 패턴이 나오지 않는다.
  - 음역: 모든 음은 그 악기의 음역 안에 들어간다. 옥타브를 끝까지 밀어도 음역 밖 음은 옥타브를 접어 넣는다.
  - 독주와 편성: 파트가 하나면 악기 순도를 지키도록 Exclude가 합주·반주를 막는다. 파트가 여럿이면 들어간 악기와 장르에 이미 쓴 말(예: cinematic orchestral의 orchestra)을 Exclude에서 빼고, 뺀 항목을 화면에 보여 준다.
- 미리듣기 · 내보내기
  - 미리듣기: 피아노 롤과 재생 위치를 보며 듣는다. 재생 중에 차트·BPM·편성을 바꾸면 지금 마디부터 바로 다시 들린다.
  - .mid: 파트마다 트랙이 나뉘고, 섹션 마커와 코드 이름 텍스트가 들어 있다. Logic에서 패치를 골라 bounce하면 실제 음색의 가이드가 된다.
  - 가이드 .wav: 브라우저에서 바로 렌더링한다. 오실레이터 소리라 음색이 아니라 코드·리듬·선율을 전달하는 용도다.
- Suno로 보내기 (세 갈래)
  - MIDI → Simple Mode: .mid를 Simple Mode의 + 메뉴로 올리고 곡 설명을 붙여 넣는다. 음표와 타이밍을 가장 강하게 고정한다. Custom Mode가 아직 MIDI를 받지 않아 Exclude·Lyrics는 쓸 수 없다.
  - 가이드 WAV → Cover: WAV(또는 Logic bounce)를 Upload Audio로 올려 Cover하고 Style·Lyrics·Exclude를 붙여 넣는다. Cover는 선율 유지가 공식 기능이고 코드 유지는 보장되지 않으므로 가이드 선율 파트를 넣어 두면 유리하다.
  - 텍스트 → Custom: Style과 Lyrics의 코드 태그(`[Intro] [Fm - Db - Ab - Eb]`)만으로 요청한다. 다른 두 갈래와 비교하는 기준선이다.
  - Style 순서: 장르 → 분위기 → 악기·역할 → BPM → 조. 앞쪽 태그일수록 강하게 반영된다.
- 평가
  - 25점 평가에 더해 "코드 유지"를 1~5점으로 따로 남긴다. 합격 판정(25점 기준)에는 들어가지 않는다.
  - 생성 기록 위에 갈래별 코드 유지 평균이 쌓인다. 어느 갈래가 진행을 가장 잘 지키는지 이 숫자로 판단한다.
  - 진행은 악기별 `lab.json`의 `score`에 자동 저장된다. 코드 랩 결과는 여러 악기가 섞일 수 있어 블라인드 테스트 문제에는 쓰지 않는다.

## 05 기록 · 되돌리기 · 복원

데이터를 바꾸는 모든 일이 변경 기록에 쌓인다. 기본 방향은 앞으로 나아가는 것이지만, 잘못 누른 것, 데이터를 정리하다 망친 것, 시스템을 업데이트하다 생긴 문제를 언제든 되돌릴 수 있다.

- 기록되는 것
  - 기록: 체크리스트, 생성 기록·점수, 링크, 스터디 노트, 코드 랩 진행, Logic 패치 메모·"들어 봤음", 블라인드 테스트 답, 설정.
  - ▶ 플레이어: 완료·건너뜀·완료 취소는 변경 하나씩이다. 이어서·이동·경로 전환 같은 위치 이동은 3분 안이면 하나로 합쳐진다.
  - 파일: 올리기·옮기기·삭제. 되돌리면 올린 파일은 잠시 비켜 두었다가 다시하기 때 제자리로 돌아오고, 지운 파일은 .trash 에서 돌아온다.
- 되돌리기 · 다시하기
  - 버튼: 화면 맨 위의 ↶ ↷. 마우스를 올리면 무엇이 되돌려지는지 보인다.
  - 단축키: 입력칸 밖에서 Ctrl/⌘+Z 는 되돌리기, Ctrl/⌘+Shift+Z 또는 Ctrl+Y 는 다시하기. 입력칸 안에서는 브라우저의 글자 되돌리기가 그대로 동작한다.
  - 여러 칸: 기록·복원 화면의 변경 목록에서 "여기로 되돌리기"를 누르면 그 변경 직후 상태로 한 번에 간다. "처음 상태로"는 기록이 시작되기 전으로 간다.
  - 합치기: 코드 랩 자동 저장, 노트 타이핑, 생성 기록 점수 수정처럼 잇달아 일어나는 같은 종류의 변경은 3분 안이면 하나로 합쳐진다.
  - 갈래: 되돌린 뒤 새 변경을 하면 다시하기 갈래는 사라진다. 그때 비켜 두었던 업로드 파일은 지우지 않고 .trash 로 보낸다.
  - 보관: 최근 300개까지 남는다.
  - 막힐 때: Finder 등 대시보드 밖에서 그 파일을 고쳤으면, 덮어쓰지 않도록 되돌리기를 거절하고 어떤 파일인지 알려 준다.
- 완료 취소
  - 체크리스트: 체크를 풀면 ▶ 플레이어도 그 영역을 다시 할 일로 본다. 체크리스트가 완료 여부의 원천이다.
  - ▶ 플레이어: 완료한 영역에 있으면 "완료 취소"가 보인다. ☰ 의 지난 기록에서도 완료 항목마다 "완료 취소"를 누를 수 있다. 개요·비교 실험실처럼 체크 항목이 없는 영역도 이렇게 푼다.
- 복원 지점
  - 내용: 기록 파일(체크리스트·생성 기록·노트·코드 랩·▶ 플레이어·Logic 메모·설정)의 통째 사본이다. 오디오·자료 파일은 들어 있지 않다.
  - 자동: 새 버전의 서버가 처음 뜰 때 "서버 기동" 복원 지점이 하나 생긴다. 업데이트한 코드가 기록을 잘못 다루면 이 지점으로 돌아간다.
  - 직접: 큰 정리를 하기 전에 "지금 상태 저장"으로 이름을 붙여 남긴다. 최근 30개까지 남는다.
  - 복원도 변경 하나라서, 복원한 뒤 마음이 바뀌면 되돌리기로 복원 전으로 간다.
- 초기화 (모두 되돌릴 수 있다)
  - 학습 진행만: 체크리스트, ▶ 플레이어의 위치와 지난 기록, Logic "들어 봤음"을 비운다.
  - 악기 하나: 그 악기의 체크리스트·생성 기록·링크·코드 랩·노트를 비운다.
  - 모든 기록: 설정을 뺀 모든 기록을 비운다.
  - 파일: 오디오·자료 파일은 어떤 초기화로도 지워지지 않는다.
- 시스템 업데이트 안전장치: 새 버전이 옛 기록 파일을 읽지 못하면 기본값으로 대신 읽기 전에 원본을 `.history/quarantine/` 에 떼어 둔다.

## 06 폴더 구조

- `library/<군>/<악기>/`: 대시보드가 처음 쓸 때 자동으로 만든다. Finder에서 직접 파일을 넣어도 된다.
  - `00-sounds/`: Suno Sounds 결과
  - `01-timbre/` ~ `05-musical-role/`: 테스트별 폴더, 그 안에 `suno/` 와 `mine/`
  - `06-explore/`: 심화 탐구 결과
  - `07-logic-bounces/`: Logic bounce. 파일명이 패치 이름으로 시작하면 해당 패치 카드에 자동으로 붙는다.
  - `08-my-recordings/`: 자유 녹음
  - `09-study/`: PDF·이미지 등 자료
  - `10-chord-lab/`: 코드 랩 결과. 안에 `suno/` 와 `mine/`
  - `notes.md`: 스터디 노트
  - `lab.json`: 체크리스트, 생성 기록, 평가 점수, 링크, 코드 랩 진행(`score`)
- `library/evaluations.csv`: 전체 평가 기록. 평가를 저장할 때마다 다시 쓴다.
- `library/logic-notes.json`: Logic 패치별 느낌 메모·청취 여부·별점
- `library/journey.json`: ▶ 플레이어의 경로별 위치와 지난 기록
- `library/.trash/`: 대시보드에서 지운 파일. 직접 비운다. 비우면 그 삭제는 더 되돌릴 수 없다.
- `library/.history/`: 변경 기록(`journal.json`, `changes/`), 복원 지점(`snapshots/`), 되돌리며 비켜 둔 업로드(`parked/`), 읽지 못한 옛 기록(`quarantine/`). 직접 고치지 않는다.
- 오디오·PDF·MIDI는 `.gitignore`로 git에서 빠진다. 기록용 JSON·노트만 추적된다.

## 07 카탈로그 고치기

- 위치: `catalog/instruments/<군>.json`. 군 정의는 `catalog/families.json`, 비교 단계는 `catalog/curriculum.json`.
- 형식: `shared/schema.ts` 의 `InstrumentSchema` (Zod)
- 검증: `npm run validate`
  - 스키마 오류뿐 아니라 음이름과 MIDI 번호 불일치, 존재하지 않는 Logic 패치 경로, 끊어진 악기 참조까지 잡는다.
- 서버가 켜져 있으면 JSON 저장 후 브라우저를 새로고침하면 반영된다.

## 08 Logic 패치 스캔

- `catalog/logic-patches.json` 은 Logic 앱 번들(`Contents/Resources/Patches/Instrument`)에서 읽은 패치 목록이다.
- 설치 여부는 실행 중에 매번 다시 판정한다. 패치가 요구하는 샘플 파일이 `/Library/Application Support/Logic` 아래에 있으면 설치된 것으로 본다.
- Sound Library Manager로 라이브러리를 더 받았거나 Logic을 업데이트했으면 설정 화면의 "다시 스캔" 또는 `npm run scan:logic` 을 실행한다.
- Logic 앱 위치가 다르면 `LOGIC_APP="/Applications/Logic Pro.app" npm run scan:logic` 처럼 지정한다.

## 09 명령어

- `npm start`: 개발 모드 서버(Vite) 실행
- `npm run start:prod`: 빌드 후 정적 파일로 실행
- `npm run validate`: 카탈로그 검증
- `npm run scan:logic`: Logic 패치 스냅샷 갱신
- `npm run typecheck`: TypeScript 검사
- `npm run smoke`: 임시 폴더에서 API 전체 흐름과 코드 랩 엔진(모든 악기 × 패턴 × 박자의 음역·코드음)을 점검한다. 실제 library는 건드리지 않는다.
- `pnpm kube:deploy:all`: 시크릿 생성, `k8s/` 적용, 파드 재시작
- `pnpm kube:status` · `pnpm kube:logs`: 클러스터의 Deployment·Pod·Service·PVC·Ingress 상태와 로그
- 환경 변수:
  - `PORT`: 기본 5199
  - `HOST`: 기본 127.0.0.1. 컨테이너는 0.0.0.0
  - `LIBRARY_DIR`: 라이브러리 위치 변경
  - `NO_OPEN=1`: 브라우저 자동 열기 끄기
  - `UM_PASSWORD`: 로그인 비밀번호. 비어 있으면 로그인 없이 열리고, 운영 모드(`NODE_ENV=production`)에서는 비어 있으면 서버가 뜨지 않는다.

## 10 클러스터 배포 (mzmz.monster)

PROJECT-Tsavar 와 같은 단일 이미지 구조다. Express 한 프로세스가 API, 라이브러리 파일, 빌드된 SPA를 함께 서빙하고, 기록과 업로드 파일은 PVC(노드의 `/data/um`)에 산다. 프로젝트 이름은 Um 이지만 남는 도메인 `mzmz.monster` 로 올린다.

### 10.00 구성 요소

- 이미지: `Dockerfile` 이 SPA를 빌드하고 서버를 tsx 로 띄운다. main 에 push 하면 `.github/workflows/build-push.yml` 이 `ghcr.io/philip-sung/um-image:latest` 로 올린다.
- 매니페스트 (`k8s/`):
  - `storage.yaml`: PV `um-pv`(hostPath `/data/um`, Retain)와 PVC `um-pvc`. StorageClass 는 ClusterInfra 의 `cluster-storage`.
  - `deployment.yaml`: `um-deployment`. replicas 1, Recreate, `/api/health` 프로브, 시크릿 `um-env`.
  - `service.yaml`: `um-service`. 80 을 파드의 5199 로 넘긴다.
  - `rollout-cronjob.yaml`: 매일 한 번 파드를 다시 세워 그 시점의 `:latest` 를 받는 당겨오는 배포.
- Ingress: PROJECT-ClusterInfra 의 `ingress/UmIngressResource.yaml` 이 `mzmz.monster` 를 `um-service` 로 보낸다.
- 호스트 nginx: `nginx-config/um-proxy.conf` 와 그 README 가 VM 정문 설정과 인증서 발급 절차다.
- 시크릿: `.env.example` 을 `.env.production` 으로 복사해 `UM_PASSWORD` 를 채운다(git 에는 들어가지 않는다).

### 10.01 처음 올리는 순서

1. 이미지: 이 리포의 main 에 push 하고 Actions 의 빌드가 성공했는지 본다.
2. 노드 디렉터리: VM 에서 `sudo mkdir -p /data/um`. 없으면 PVC 가 붙지 않는다.
3. 시크릿과 앱: `.env.production` 을 만든 뒤 `pnpm kube:deploy:all`. `pnpm kube:status` 에서 `um-pvc` 가 `Bound`, 파드가 `Running` 이면 정상이다.
4. Ingress: PROJECT-ClusterInfra 에서 `npm run ingress:apply:um`.
5. 정문과 인증서: `nginx-config/README.md` 의 절차(DNS 확인, conf 배치, `sudo certbot --nginx -d mzmz.monster`)를 따른다.
6. 확인: `https://mzmz.monster/api/health` 가 `{"ok":true,...}` 를 주고, `https://mzmz.monster` 가 로그인 화면을 보이면 끝이다.

### 10.02 기존 기록 옮기기

- 로컬 `library/` 의 기록과 오디오를 클러스터로 옮기려면 파드에 복사한다: `kubectl cp library/. $(kubectl get pod -l app=um-pod -o jsonpath='{.items[0].metadata.name}'):/data/`
- 노드에 직접 넣어도 된다: VM 의 `/data/um/` 에 같은 구조로 복사한 뒤 `kubectl rollout restart deployment um-deployment`.

### 10.03 웹앱에서 달라지는 것

- 로그인: 첫 화면이 비밀번호 화면이다. 세션은 90일 유지되고, 설정 화면에서 로그아웃한다. 비밀번호를 바꾸면(`.env.production` 수정 후 `pnpm kube:deploy:all`) 모든 기기의 세션이 끊긴다.
- Finder: 클러스터에는 Finder가 없어서 "Finder에서 열기" 버튼이 사라진다.
- Logic 패치: 클러스터는 Logic 라이브러리를 볼 수 없어서 설치 여부를 스냅샷의 기록으로 판단한다. Mac에서 `pnpm scan:logic` 을 돌리면 패치마다 설치 여부가 `catalog/logic-patches.json` 에 기록되고, 그 파일을 커밋해 배포하면 반영된다. 이 기록이 없는 스냅샷이면 샘플이 필요한 패치는 모두 미설치로 보인다.
- 업로드 상한: 파일 하나에 256MiB. 정문 nginx, Ingress, 앱이 같은 값을 쓴다.
- 백업: 클러스터의 mongodump CronJob 은 MongoDB만 받아 가므로 `/data/um` 은 백업 대상이 아니다. 노드의 디렉터리를 따로 백업한다.

## 11 Suno Pro 운용 메모

- Studio는 Premier 전용이므로 쓰지 않는다. Pro의 생성, Sounds, MIDI 업로드, Cover, Stem Separation과 Logic Pro를 결합한다.
- MIDI 업로드는 2026-11-04부터 Create의 Simple Mode(v6-wild)에서 된다. Custom Mode는 아직 MIDI를 받지 않는다.
- Cover는 Pro·Premier에서 업로드 음원(최대 8분)의 선율을 지키며 스타일을 바꾼다. 코드 유지는 보장되지 않으므로 코드 랩의 코드 유지 점수로 검증한다.
- Pro의 월 다운로드 한도는 20회이므로, 모든 결과를 내려받지 말고 우수 결과만 내려받는다.
- MIDI는 생성 결과를 유도할 뿐, 음표와 주법을 완전히 고정하지는 않는다.
- Suno는 확률적 생성 모델이라 완벽한 단일 악기 분리를 보장할 수 없다. 악기 순도 평가가 그 검증 장치다.
