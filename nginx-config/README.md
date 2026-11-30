# nginx-config — 서빙 VM 호스트 nginx 설정 (mzmz.monster)

## 00 무엇을, 어디에

- 파일: `um-proxy.conf` 를 VM 의 `/etc/nginx/conf.d/um-proxy.conf` 로 복사한다. 기존 `tsavar-proxy.conf`, `obtopus-proxy.conf`, `mRaum-proxy.conf` 와 같은 디렉터리, 같은 `<서비스>-proxy.conf` 명명 규칙이다.
- 도메인: 프로젝트 이름은 Um 이지만 남는 도메인 `mzmz.monster` 하나로 서빙한다. 앱이 하나라 호스트도 하나다.

## 01 왜 필요한가

- 두 겹 nginx: 정문인 호스트 nginx 가 TLS 를 풀고(certbot 인증서), Host 헤더를 보고 `127.0.0.1:32527`(ingress-nginx NodePort)로 넘긴다. 안쪽 ingress-nginx 가 다시 Host 로 `um-service` 를 고른다.
- 안쪽 Host 라우팅의 정본: PROJECT-ClusterInfra 의 `ingress/UmIngressResource.yaml` 이다.
- `X-Forwarded-Proto $scheme`: 생략 금지다. 앱이 "원래 HTTPS 로 왔다"를 알아야 로그인 쿠키에 Secure 를 붙인다.
- 본문 크기: 정문의 `client_max_body_size`, Ingress 의 `proxy-body-size`, 앱의 multer 상한이 모두 256m 이다. 한쪽만 바꾸면 다른 쪽에서 413 으로 잘린다.

## 02 절차 (순서 중요 — VM 에서 할 일)

1. 선행 조건 확인
   - DNS: A 레코드 `mzmz.monster` 가 VM IP(`158.247.222.158`, tsavar · obtopus 와 같은 VM)를 가리키고 전파가 끝났는지 `dig mzmz.monster +short` 로 본다. certbot 의 HTTP-01 챌린지가 이걸 요구한다.
   - 클러스터 쪽 선적용: 이 리포 README 의 클러스터 배포 절차(이미지 · 노드 디렉터리 · 시크릿 · `k8s/` · Ingress)가 먼저 끝나 있어야 502 대신 앱이 응답한다.
2. 파일 배치: `um-proxy.conf` 를 `/etc/nginx/conf.d/` 에 복사한다.
3. 문법 검사 후 반영: `sudo nginx -t && sudo systemctl reload nginx`
4. 인증서 발급: `sudo certbot --nginx -d mzmz.monster`. certbot 이 이 파일에 443 ssl 블록과 HTTP→HTTPS 리다이렉트를 넣는다(`# managed by Certbot` 주석이 붙는 것이 정상).
5. 밖에서 검증: 외부 기기에서 `curl -sI https://mzmz.monster/login` 이 200, `curl -s https://mzmz.monster/api/health` 가 `{"ok":true,...}` 를 주면 전 경로(호스트 nginx → ingress → Service → Pod) 연결 완료다.

## 03 참고

- www: `www.mzmz.monster` 도 쓰려면 DNS A 레코드를 더하고, 이 파일의 `server_name` 과 Ingress 의 rules 에 같은 호스트를 더한 뒤 certbot 에 `-d www.mzmz.monster` 를 함께 준다.
- 이미 서빙 중인 VM 에서 이 파일을 고칠 때: 통째로 교체하지 말고 certbot 이 넣은 ssl 블록을 살린 채 필요한 줄만 고친다.
- reload 전 검사: 항상 `sudo nginx -t` 를 먼저 돌린다. 문법 오류 상태로 reload 하면 같은 VM 의 다른 서비스(tsavar · obtopus · mRaum 등)까지 영향을 받는다.
