import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

/** 레슨이 인용하는 근거 문서. 이미지에는 docs/study 만 들어간다. */
export const STUDY_DOCS_DIR = join(import.meta.dirname, '..', 'docs', 'study');

interface Heading {
  level: number;
  title: string;
  line: number;
}

// 제목 줄의 번호는 위치 표시일 뿐이라 떼고 제목만 키로 쓴다: "### 03.02 바흐의 푸가와 평균율"
const HEADING = /^(#{1,4}) (?:\d{2}(?:\.\d{2}){0,2} )?(.+?)\s*$/;

function headings(text: string): Heading[] {
  const out: Heading[] = [];
  let fenced = false;
  text.split('\n').forEach((raw, line) => {
    if (raw.startsWith('```')) fenced = !fenced;
    if (fenced) return;
    const m = HEADING.exec(raw);
    if (m?.[1] && m[2]) out.push({ level: m[1].length, title: m[2], line });
  });
  return out;
}

export async function listStudyDocs(dir = STUDY_DOCS_DIR): Promise<string[]> {
  if (!existsSync(dir)) return [];
  return (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
}

/** 파일마다 절 제목 집합. 카탈로그 검증이 레슨의 인용을 확인하는 데 쓴다. */
export async function loadDocIndex(dir = STUDY_DOCS_DIR): Promise<Map<string, Set<string>>> {
  const index = new Map<string, Set<string>>();
  for (const f of await listStudyDocs(dir)) {
    const text = await readFile(join(dir, f), 'utf8');
    index.set(f, new Set(headings(text).map((h) => h.title)));
  }
  return index;
}

/** 파일 이름과 문서 제목(첫 `# ` 줄) */
export async function listStudyDocTitles(dir = STUDY_DOCS_DIR): Promise<{ file: string; title: string }[]> {
  const out: { file: string; title: string }[] = [];
  for (const f of await listStudyDocs(dir)) {
    const text = await readFile(join(dir, f), 'utf8');
    const title = headings(text).find((h) => h.level === 1)?.title ?? f.replace(/\.md$/, '');
    out.push({ file: f, title });
  }
  return out;
}

export async function readDoc(file: string, dir = STUDY_DOCS_DIR): Promise<string | null> {
  // 목록에 있는 이름만 받아 경로 밖으로 나가는 요청을 막는다
  if (!(await listStudyDocs(dir)).includes(file)) return null;
  return readFile(join(dir, file), 'utf8');
}

/** 절 하나의 Markdown. 다음에 오는 같은 깊이 이상의 제목 앞까지 자른다. */
export async function readDocSection(file: string, section: string, dir = STUDY_DOCS_DIR): Promise<string | null> {
  const files = await listStudyDocs(dir);
  // 목록에 있는 이름만 받아 경로 밖으로 나가는 요청을 막는다
  if (!files.includes(file)) return null;
  const text = await readFile(join(dir, file), 'utf8');
  const lines = text.split('\n');
  const hs = headings(text);
  const at = hs.findIndex((h) => h.title === section);
  const start = hs[at];
  if (!start) return null;
  const next = hs.slice(at + 1).find((h) => h.level <= start.level);
  return lines.slice(start.line, next ? next.line : lines.length).join('\n').trim();
}
