# Um 배포 — 복사해서 붙여 넣는 절차 (mzmz.monster)

처음 클러스터에 올릴 때 VM(khrsh)에서 위에서부터 차례로 실행한다. 각 단계는 앞 단계가 끝났다는 것을 전제로 한다.

- 전제: PROJECT-Um 의 main 에 push 했고, GitHub Actions 의 "Build & Push Image to GHCR" 이 성공해 `ghcr.io/philip-sung/um-image:latest` 가 있다.
- 전제: `mzmz.monster` 의 A 레코드를 `158.247.222.158` 로 등록했다.
- 전제: PROJECT-ClusterInfra 의 `ingress/UmIngressResource.yaml` 이 remote main 에 올라가 있다.

## 00 DNS 전파 확인

```bash
dig mzmz.monster +short
```

- 기대값: `158.247.222.158`
- 아무것도 안 나올 때: 몇 분 기다렸다가 다시 본다. 전파가 안 된 상태로는 HTTPS 인증서 발급 단계가 실패한다.

## 01 리포 받기

```bash
cd ~ && git clone git@github.com:Philip-sung/PROJECT-Um.git    # 이미 있으면: cd ~/PROJECT-Um && git pull
cd ~/PROJECT-ClusterInfra && git pull
```

## 02 노드에 데이터 디렉터리 만들기

```bash
sudo mkdir -p /data/um
```

- 이유: PV 가 hostPath 로 이 디렉터리를 가리킨다. 없으면 PVC 가 붙지 않아 파드가 뜨지 않는다.

## 03 비밀번호 시크릿을 만들고 앱 올리기

```bash
cd ~/PROJECT-Um
cp .env.example .env.production
nano .env.production          # UM_PASSWORD=원하는비밀번호  (따옴표 없이)
pnpm kube:deploy:all
```

- 하는 일: 시크릿 `um-env` 생성, `k8s/` 적용(PV/PVC, Deployment, Service, 매일 재배포 CronJob), 파드 재시작.
- 설치 불필요: `kubectl` 만 부르는 스크립트라 VM 에서 `pnpm install` 을 하지 않아도 된다.
- 주의: `.env.production` 은 git 에 들어가지 않는다. 비밀번호를 잊으면 이 파일을 고쳐 다시 `pnpm kube:deploy:all` 한다.

## 04 파드 상태 확인

```bash
pnpm kube:status
```

- 정상: `um-pvc` 가 `Bound`, 파드가 `Running`(READY 1/1).
- 아닐 때: `pnpm kube:logs` 또는 `kubectl describe pod -l app=um-pod` 로 원인을 본다.
  - `Pending` 인 PVC: `/data/um` 이 있는지, PV 와 PVC 가 서로를 가리키는지(`claimRef` · `volumeName`) 본다.
  - `CreateContainerConfigError`: 시크릿 `um-env` 가 없다. 비밀번호 시크릿 단계를 다시 한다.
  - `ImagePullBackOff`: Actions 빌드가 성공했는지, pull secret `ghcr-cred-philip-sung` 이 있는지 본다.

## 05 Ingress 적용

```bash
cd ~/PROJECT-ClusterInfra && npm run ingress:apply:um
```

## 06 정문 nginx를 붙이기 전에 클러스터 안쪽 확인

```bash
curl -s -H "Host: mzmz.monster" http://127.0.0.1:32527/api/health
```

- 기대값: `{"ok":true,"commit":"..."}`
- 의미: Ingress, Service, 파드까지 연결됐다.
- 막힐 때: 정문 nginx 단계로 넘어가지 말고 파드 상태 확인과 Ingress 적용을 다시 본다.

## 07 정문 nginx 설정

```bash
sudo cp ~/PROJECT-Um/nginx-config/um-proxy.conf /etc/nginx/conf.d/
sudo nginx -t && sudo systemctl reload nginx
```

- 주의: `nginx -t` 가 통과한 뒤에만 reload 한다. 문법 오류 상태로 reload 하면 같은 VM 의 다른 서비스(tsavar · obtopus · mRaum 등)까지 영향을 받는다.
- 이미 certbot 이 고친 `um-proxy.conf` 가 VM 에 있을 때: 통째로 덮어쓰지 않는다. 덮어쓰면 certbot 이 넣은 443 ssl 블록이 사라진다.

## 08 HTTPS 인증서 발급

```bash
sudo certbot --nginx -d mzmz.monster
```

- 결과: certbot 이 `um-proxy.conf` 에 443 ssl 블록과 HTTP→HTTPS 리다이렉트를 넣는다(`# managed by Certbot` 주석이 붙는 것이 정상).

## 09 밖에서 확인

- 브라우저: `https://mzmz.monster` 를 열면 로그인 화면이 나오고, `.env.production` 에 적은 비밀번호로 들어가진다.
- 헬스: `curl -s https://mzmz.monster/api/health` 가 `{"ok":true,...}` 를 준다.

## 10 그다음 할 일 (선택)

### 10.00 기존 기록 옮기기

로컬 `library/`(체크리스트, 노트, 오디오)를 클러스터로 옮긴다. 각 줄에 적힌 기계에서 실행한다.

```bash
scp -r library linuxuser@158.247.222.158:/tmp/um-library            # 로컬에서 (PROJECT-Um 폴더 안)
sudo cp -r /tmp/um-library/. /data/um/ && kubectl rollout restart deployment um-deployment   # VM에서
```

### 10.01 Logic 설치 여부 반영

- 하는 일: Mac 에서 `pnpm scan:logic` 을 돌리고 `catalog/logic-patches.json` 을 커밋해 push 한다.
- 반영 시점: 이미지가 새로 빌드된 뒤 VM 에서 `kubectl rollout restart deployment um-deployment` 를 실행하거나, 새벽 재배포 CronJob 을 기다린다.
- 그 전까지: 클러스터는 Logic 라이브러리를 볼 수 없어서, 샘플이 필요한 Logic 패치가 모두 미설치로 보인다.

## 11 이후 배포 (코드를 고쳤을 때)

- 이미지: main 에 push 하면 Actions 가 새 `:latest` 를 만든다.
- 바로 반영: VM 의 `~/PROJECT-Um` 에서 `git pull && pnpm kube:deploy:all`. 매니페스트만 그대로면 `kubectl rollout restart deployment um-deployment` 로 충분하다.
- 기다려도 될 때: 매일 새벽 재배포 CronJob(`um-rollout`)이 그 시점의 `:latest` 를 받는다.
