import { join, resolve } from 'node:path';

/** library.ts 와 history.ts 가 서로를 부르지 않고도 같은 루트를 쓰도록 따로 둔다. */
export const LIB_ROOT = resolve(process.env.LIBRARY_DIR ?? join(import.meta.dirname, '..', 'library'));
