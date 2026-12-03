# Um (Instrument Lab) — 단일 이미지 (PROJECT-Tsavar 선례)
#
# Express 한 프로세스가 API, 라이브러리 파일(/files), 빌드된 SPA(dist)를 함께 서빙한다.
# 그래서 클러스터에는 Deployment · Service 가 각 하나만 올라가고, SPA 는 상대 경로 /api 만 부른다.
#
# corepack 대신 npm 전역 설치로 pnpm 을 고정한다 — corepack 레지스트리 키 이슈와 무관하게 결정적이다.

FROM node:20-bookworm-slim AS base
RUN npm install -g pnpm@10.20.0
WORKDIR /app
# 매니페스트만 먼저 복사해 소스가 바뀌어도 install 층을 캐시에서 재사용한다.
COPY package.json pnpm-lock.yaml ./

# ── Stage 1: SPA 빌드 (devDeps 필요 — vite, react) ───────────────────────
FROM base AS builder
RUN pnpm install --frozen-lockfile
COPY index.html vite.config.ts tsconfig.json ./
# public/ 의 매니페스트·서비스 워커·아이콘은 vite 가 dist 루트로 그대로 복사한다
COPY public ./public
COPY src ./src
COPY shared ./shared
RUN pnpm exec vite build

# ── Stage 2: 런타임 (prod 의존만) ────────────────────────────────────────
FROM base AS runtime
ARG COMMIT_STAMP=unknown
ENV UM_COMMIT_STAMP=$COMMIT_STAMP
RUN pnpm install --frozen-lockfile --prod

# 서버는 빌드 없이 tsx 로 TypeScript 를 바로 실행한다 (로컬 npm start 와 같은 코드 경로).
COPY server ./server
COPY shared ./shared
COPY catalog ./catalog
# 양식 스터디 레슨이 화면에서 근거 문서의 절을 펼쳐 보인다
COPY docs/study ./docs/study
COPY --from=builder /app/dist ./dist

ENV NODE_ENV=production
ENV PORT=5199
# 컨테이너 밖(Service)에서 들어오려면 모든 인터페이스에 붙어야 한다. 로컬 기본값은 127.0.0.1 이다.
ENV HOST=0.0.0.0
ENV NO_OPEN=1
# 악기별 기록(lab.json·notes.md)·업로드 오디오·journey.json 의 루트. k8s 에서 PVC 를 여기 마운트한다.
ENV LIBRARY_DIR=/data
RUN mkdir -p /data

# root 로 돈다. /data 는 hostPath 기반 PV 인데 kubelet 이 hostPath 볼륨의 소유권을 관리하지 않아
# 비root 사용자로는 쓰기가 막힌다 (cluster-db · tsavar 도 같은 이유로 root 로 돈다).

EXPOSE 5199

HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 \
  CMD node -e "require('http').get('http://127.0.0.1:5199/api/health', r => process.exit(r.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))"

CMD ["node", "--import", "tsx", "server/index.ts"]
