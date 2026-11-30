import { execFile } from 'node:child_process';
import { createServer } from 'node:http';
import { join } from 'node:path';
import express from 'express';
import { ROOT, createApp, prepare } from './app';
import { LIB_ROOT } from './library';

const PORT = Number(process.env.PORT ?? 5199);
// 로컬에서는 이 기계 밖에서 접속하지 못하게 루프백에만 붙는다. 컨테이너는 HOST=0.0.0.0 으로 연다.
const HOST = process.env.HOST ?? '127.0.0.1';
const PROD = process.env.NODE_ENV === 'production';

await prepare();
const app = createApp();
const server = createServer(app);

if (PROD) {
  const dist = join(ROOT, 'dist');
  app.use(express.static(dist));
  app.use((_req, res) => res.sendFile(join(dist, 'index.html')));
} else {
  const { createServer: createVite } = await import('vite');
  const vite = await createVite({
    root: ROOT,
    appType: 'spa',
    server: { middlewareMode: true, hmr: { server } },
  });
  app.use(vite.middlewares);
}

function listen(port: number, attempts: number): void {
  server.once('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE' && attempts > 0) listen(port + 1, attempts - 1);
    else throw err;
  });
  server.listen(port, HOST, () => {
    const url = `http://localhost:${port}`;
    console.log(`\n  🎻 Instrument Lab  ${url}`);
    console.log(`     library  ${LIB_ROOT}`);
    console.log(`     mode     ${PROD ? 'production' : 'dev (vite)'}\n`);
    if (!PROD && process.env.NO_OPEN !== '1') execFile('open', [url], () => undefined);
  });
}

listen(PORT, 10);
