// 설치형 앱(PWA)의 서비스 워커.
// 기록·오디오는 늘 서버의 최신 상태여야 하므로 아무것도 캐시하지 않는다. 화면 이동 요청만 받아서,
// 네트워크가 끊겼을 때 빈 화면 대신 오프라인 안내를 보여 준다. API·파일·업로드 요청은 건드리지 않는다.

self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

const OFFLINE = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Instrument Lab</title><style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070513;color:#eceef4;font-family:system-ui,sans-serif;padding:16px;text-align:center}
button{font:inherit;margin-top:12px;padding:10px 16px;border-radius:9px;border:0;background:#a99cf0;color:#070513;font-weight:600}</style></head>
<body><div><p>인터넷에 연결되어 있지 않다.</p><p style="opacity:.7">연결되면 다시 시도한다.</p><button onclick="location.reload()">다시 시도</button></div></body></html>`;

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return;
  event.respondWith(fetch(event.request).catch(() => new Response(OFFLINE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } })));
});
