import { createHmac, timingSafeEqual } from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';

/**
 * 1인용 학습 라이브러리라 계정 체계 대신 비밀번호 하나로 문을 잠근다.
 * 세션 쿠키 서명 키를 비밀번호에서 파생하므로, 비밀번호를 바꾸면 기존 세션이 모두 끊긴다.
 */

const COOKIE = 'um_session';
const TTL_MS = 1000 * 60 * 60 * 24 * 90;
// 설치형 앱(PWA)은 로그인 전에도 매니페스트·아이콘·서비스 워커를 읽을 수 있어야 설치 단추가 뜬다
const OPEN_PATHS = new Set(['/login', '/api/login', '/api/health', '/manifest.webmanifest', '/sw.js']);
const OPEN_PREFIXES = ['/icons/'];

export interface AuthOptions {
  password: string;
}

function digest(key: string, text: string): Buffer {
  return createHmac('sha256', key).update(text).digest();
}

function sameBytes(a: Buffer, b: Buffer): boolean {
  return a.length === b.length && timingSafeEqual(a, b);
}

function readCookie(req: Request, name: string): string | null {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === name) return decodeURIComponent(v.join('='));
  }
  return null;
}

/** 정문 nginx가 TLS를 풀고 X-Forwarded-Proto로 알려 준다. 이 표시가 있어야 Secure 쿠키를 붙일 수 있다. */
function viaHttps(req: Request): boolean {
  return req.secure || req.get('x-forwarded-proto') === 'https';
}

export function authGate(opts: AuthOptions): express.Router {
  const key = digest(opts.password, 'um-session-v1').toString('hex');
  const sign = (expires: number) => digest(key, String(expires)).toString('base64url');
  const valid = (token: string | null): boolean => {
    if (!token) return false;
    const [exp, sig] = token.split('.');
    const expires = Number(exp);
    if (!sig || !Number.isFinite(expires) || expires < Date.now()) return false;
    return sameBytes(Buffer.from(sig), Buffer.from(sign(expires)));
  };

  const router = express.Router();

  router.get('/login', (req, res) => {
    res.type('html').send(loginPage(req.query.e === '1'));
  });

  router.post('/api/login', express.urlencoded({ extended: false }), express.json(), async (req, res) => {
    const body: unknown = req.body;
    const given = typeof body === 'object' && body !== null && 'password' in body && typeof body.password === 'string' ? body.password : '';
    const wantsJson = req.is('application/json') === 'application/json';
    if (!sameBytes(digest(key, given), digest(key, opts.password))) {
      // 무차별 대입을 늦춘다. 혼자 쓰는 서비스라 정상 사용자가 겪을 일은 없다.
      await new Promise((r) => setTimeout(r, 1000));
      if (wantsJson) res.status(401).json({ error: '비밀번호가 맞지 않습니다' });
      else res.redirect(303, '/login?e=1');
      return;
    }
    const expires = Date.now() + TTL_MS;
    res.cookie(COOKIE, `${expires}.${sign(expires)}`, { httpOnly: true, sameSite: 'lax', secure: viaHttps(req), maxAge: TTL_MS, path: '/' });
    if (wantsJson) res.json({ ok: true });
    else res.redirect(303, '/');
  });

  router.post('/api/logout', (req, res) => {
    res.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: viaHttps(req) });
    res.json({ ok: true });
  });

  router.use((req: Request, res: Response, next: NextFunction) => {
    if (OPEN_PATHS.has(req.path) || OPEN_PREFIXES.some((p) => req.path.startsWith(p)) || valid(readCookie(req, COOKIE))) {
      next();
      return;
    }
    if (req.path.startsWith('/api/') || req.path.startsWith('/files/')) {
      res.status(401).json({ error: '로그인이 필요합니다' });
      return;
    }
    res.redirect(302, '/login');
  });

  return router;
}

function loginPage(failed: boolean): string {
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#070513">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="icon" type="image/png" sizes="48x48" href="/icons/favicon-48.png">
<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
<title>Instrument Lab</title>
<style>
  :root { color-scheme: light dark; --bg: #f6f7fb; --panel: #fff; --text: #22252f; --muted: #6b7080; --line: #dfe2ea; --accent: #6b5bd2; --bad: #c2412d; }
  @media (prefers-color-scheme: dark) { :root { --bg: #15171d; --panel: #1d2029; --text: #eceef4; --muted: #9ba0b0; --line: #2e323e; --accent: #a99cf0; --bad: #ef7a64; } }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: var(--bg); color: var(--text); font-family: Pretendard, -apple-system, 'Apple SD Gothic Neo', 'Noto Sans KR', system-ui, sans-serif; padding: 16px; box-sizing: border-box; }
  form { background: var(--panel); border: 1px solid var(--line); border-radius: 14px; padding: 28px; width: min(100%, 340px); display: flex; flex-direction: column; gap: 14px; }
  h1 { margin: 0; font-size: 1.15rem; }
  p { margin: 0; color: var(--muted); font-size: 0.85rem; }
  input { font: inherit; padding: 10px 12px; border-radius: 9px; border: 1px solid var(--line); background: var(--bg); color: var(--text); }
  button { font: inherit; font-weight: 600; padding: 10px; border-radius: 9px; border: 0; background: var(--accent); color: #fff; cursor: pointer; }
  .err { color: var(--bad); }
</style>
</head>
<body>
<form method="post" action="/api/login">
  <img src="/icons/icon-192.png" alt="" width="64" height="64" style="border-radius:16px">
  <h1>Instrument Lab</h1>
  <p>개인 학습 라이브러리입니다. 비밀번호를 입력하세요.</p>
  ${failed ? '<p class="err">비밀번호가 맞지 않습니다.</p>' : ''}
  <input type="password" name="password" autocomplete="current-password" autofocus required>
  <button type="submit">들어가기</button>
</form>
</body>
</html>`;
}
