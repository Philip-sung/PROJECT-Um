import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  CurriculumStageSchema,
  FamilySchema,
  InstrumentFileSchema,
  TEST_IDS,
  type CurriculumStage,
  type Family,
  type Instrument,
  type LogicSnapshot,
} from '../shared/schema';
import { noteToMidi } from '../shared/notes';
import { MAX_STAGE_EXAMPLES, StyleLessonFileSchema, StyleUnitFileSchema, stageExamples, type StyleLesson, type StyleUnit } from '../shared/styles';

export interface Catalog {
  families: Family[];
  instruments: Instrument[];
  curriculum: CurriculumStage[];
  units: StyleUnit[];
  lessons: StyleLesson[];
}

async function readJson(file: string): Promise<unknown> {
  const raw: unknown = JSON.parse(await readFile(file, 'utf8'));
  return raw;
}

function formatZodError(file: string, err: z.ZodError): string {
  return err.issues.map((i) => `${file} › ${i.path.join('.')}: ${i.message}`).join('\n');
}

export async function loadCatalog(dir: string): Promise<Catalog> {
  const errors: string[] = [];
  const families = z.array(FamilySchema).safeParse(await readJson(join(dir, 'families.json')));
  if (!families.success) errors.push(formatZodError('families.json', families.error));
  const curriculum = z.array(CurriculumStageSchema).safeParse(await readJson(join(dir, 'curriculum.json')));
  if (!curriculum.success) errors.push(formatZodError('curriculum.json', curriculum.error));

  const instruments: Instrument[] = [];
  const files = (await readdir(join(dir, 'instruments'))).filter((f) => f.endsWith('.json')).sort();
  for (const f of files) {
    const parsed = InstrumentFileSchema.safeParse(await readJson(join(dir, 'instruments', f)));
    if (parsed.success) instruments.push(...parsed.data);
    else errors.push(formatZodError(`instruments/${f}`, parsed.error));
  }

  // 거장 양식: styles/units.json 이 단원, 나머지 styles/*.json 은 레슨 묶음이다. 레슨은 showcase 로 악기 단계의 예시가 된다
  const stylesDir = join(dir, 'styles');
  let units: StyleUnit[] = [];
  const lessons: StyleLesson[] = [];
  if (existsSync(stylesDir)) {
    const parsedUnits = StyleUnitFileSchema.safeParse(await readJson(join(stylesDir, 'units.json')));
    if (parsedUnits.success) units = parsedUnits.data;
    else errors.push(formatZodError('styles/units.json', parsedUnits.error));
    const lessonFiles = (await readdir(stylesDir)).filter((f) => f.endsWith('.json') && f !== 'units.json').sort();
    for (const f of lessonFiles) {
      const parsed = StyleLessonFileSchema.safeParse(await readJson(join(stylesDir, f)));
      if (parsed.success) lessons.push(...parsed.data);
      else errors.push(formatZodError(`styles/${f}`, parsed.error));
    }
  }

  if (errors.length > 0 || !families.success || !curriculum.success) {
    throw new Error(`카탈로그 스키마 오류\n${errors.join('\n')}`);
  }
  const familyOrder = new Map(families.data.map((f) => [f.id, f.order]));
  instruments.sort((a, b) => (familyOrder.get(a.family) ?? 99) - (familyOrder.get(b.family) ?? 99));
  const unitOrder = new Map(units.map((u) => [u.id, u.order]));
  lessons.sort((a, b) => (unitOrder.get(a.unit) ?? 999) - (unitOrder.get(b.unit) ?? 999) || a.order - b.order);
  return {
    families: [...families.data].sort((a, b) => a.order - b.order),
    instruments,
    curriculum: curriculum.data,
    units: [...units].sort((a, b) => a.order - b.order),
    lessons,
  };
}

export interface Issue {
  level: 'error' | 'warn';
  where: string;
  message: string;
}

/** 스키마로 잡을 수 없는 의미 검증: 참조 무결성, 음이름↔MIDI 번호 일치, Logic 패치 경로 존재. */
export function checkCatalog(cat: Catalog, logic: LogicSnapshot | null, docs?: Map<string, Set<string>>): Issue[] {
  const issues: Issue[] = [];
  const err = (where: string, message: string) => issues.push({ level: 'error', where, message });
  const warn = (where: string, message: string) => issues.push({ level: 'warn', where, message });

  const familyIds = new Set(cat.families.map((f) => f.id));
  const ids = new Set<string>();
  for (const ins of cat.instruments) {
    if (ids.has(ins.id)) err(ins.id, '중복 id');
    ids.add(ins.id);
  }
  const patches = new Map((logic?.patches ?? []).map((p) => [p.path, p]));

  for (const ins of cat.instruments) {
    const w = ins.id;
    if (!familyIds.has(ins.family)) err(w, `알 수 없는 family "${ins.family}"`);
    const r = ins.range;
    const lo = noteToMidi(r.low);
    const hi = noteToMidi(r.high);
    if (lo === null) err(w, `range.low "${r.low}" 음이름 형식 오류 (예: C4, Bb2, F#5)`);
    else if (lo !== r.lowMidi) err(w, `range.low ${r.low}=${lo} 인데 lowMidi=${r.lowMidi}`);
    if (hi === null) err(w, `range.high "${r.high}" 음이름 형식 오류`);
    else if (hi !== r.highMidi) err(w, `range.high ${r.high}=${hi} 인데 highMidi=${r.highMidi}`);
    if (r.lowMidi >= r.highMidi && ins.midi.kind === 'pitched') err(w, 'lowMidi >= highMidi');
    if (r.sweetLowMidi < r.lowMidi || r.sweetHighMidi > r.highMidi || r.sweetLowMidi > r.sweetHighMidi) {
      err(w, `sweet spot ${r.sweetLowMidi}–${r.sweetHighMidi} 이 음역 ${r.lowMidi}–${r.highMidi} 밖`);
    }
    const sweetParts = r.sweetSpot.split(/[–-]/).map((s) => noteToMidi(s));
    if (sweetParts.length === 2 && (sweetParts[0] !== r.sweetLowMidi || sweetParts[1] !== r.sweetHighMidi)) {
      err(w, `sweetSpot "${r.sweetSpot}" 와 sweetLowMidi/sweetHighMidi(${r.sweetLowMidi}/${r.sweetHighMidi}) 불일치`);
    }

    for (const c of ins.confusedWith) if (!ids.has(c.id) && !cat.instruments.some((x) => x.id === c.id)) {
      err(w, `confusedWith "${c.id}" 존재하지 않는 악기`);
    }
    const seen = new Set<string>();
    for (const a of [...ins.articulations, ...ins.dynamics.techniques, ...ins.roles]) {
      if (seen.has(a.id)) err(w, `항목 id 중복 "${a.id}"`);
      seen.add(a.id);
    }

    const listed = ins.logic.patches.map((p) => patches.get(p.path));
    ins.logic.patches.forEach((p, i) => {
      if (logic && !listed[i]) err(w, `Logic 패치 경로 없음 "${p.path}"`);
    });
    const articNames = new Set(listed.flatMap((p) => p?.articulations ?? []));
    for (const a of [...ins.articulations, ...ins.dynamics.techniques]) {
      if (a.logic && logic && !articNames.has(a.logic)) {
        warn(w, `articulation "${a.id}" 의 logic="${a.logic}" 이 연결된 패치의 Articulation Set에 없음`);
      }
    }
    for (const e of ins.suno.examples) {
      if (e.style.length > 1000) err(w, `examples "${e.title}" style 1000자 초과`);
    }
  }

  for (const s of cat.curriculum) {
    for (const id of s.instruments) if (!ids.has(id)) warn(`curriculum ${s.stage}`, `악기 "${id}" 아직 없음`);
  }

  // ── 거장 양식 ──
  const unitIds = new Set<string>();
  for (const u of cat.units) {
    if (unitIds.has(u.id)) err(`unit ${u.id}`, '중복 단원 id');
    unitIds.add(u.id);
  }
  const lessonIds = new Set<string>();
  for (const l of cat.lessons) {
    if (lessonIds.has(l.id)) err(`lesson ${l.id}`, '중복 레슨 id');
    lessonIds.add(l.id);
  }
  for (const l of cat.lessons) {
    const w = `lesson ${l.id}`;
    if (!unitIds.has(l.unit)) err(w, `알 수 없는 단원 "${l.unit}"`);
    for (const id of l.instruments) if (!ids.has(id)) err(w, `instruments 의 "${id}" 존재하지 않는 악기`);
    const placed = new Set<string>();
    for (const s of l.showcase) {
      if (!ids.has(s.instrument)) err(w, `showcase 의 "${s.instrument}" 존재하지 않는 악기`);
      if (placed.has(s.instrument)) err(w, `showcase 에서 "${s.instrument}" 가 두 단계 이상에 있음 (악기 하나에 한 단계만 둔다)`);
      placed.add(s.instrument);
      for (const i of s.listen) if (i >= l.listen.length) err(w, `showcase "${s.instrument}" 의 listen ${i} 이 범위 밖 (레퍼런스 ${l.listen.length}개)`);
    }
    if (l.contact && !lessonIds.has(l.contact)) err(w, `contact "${l.contact}" 존재하지 않는 레슨`);
    const promptIds = new Set<string>();
    for (const p of l.prompts) {
      if (promptIds.has(p.id)) err(w, `프롬프트 id 중복 "${p.id}"`);
      promptIds.add(p.id);
      if (p.instrument && !ids.has(p.instrument)) err(w, `프롬프트 "${p.id}" 의 instrument "${p.instrument}" 존재하지 않는 악기`);
      if (!p.instrumental && p.lyrics.trim().length === 0) warn(w, `프롬프트 "${p.id}" 는 성악인데 Lyrics 가 비어 있음`);
    }
    if (docs) {
      for (const d of l.docs) {
        const sections = docs.get(d.file);
        if (!sections) err(w, `근거 문서 "${d.file}" 없음`);
        else if (!sections.has(d.section)) err(w, `근거 문서 "${d.file}" 에 절 "${d.section}" 없음`);
      }
    }
  }

  // ── 단계 예시: 한 단계에 몇 개만, 한 악기 안에서 같은 연주는 한 번만 ──
  for (const ins of cat.instruments) {
    const heard = new Map<string, string>();
    for (const test of TEST_IDS) {
      const examples = stageExamples(ins, test, cat.lessons);
      const w = `${ins.id} · ${test}`;
      if (examples.length > MAX_STAGE_EXAMPLES) err(w, `예시 ${examples.length}개 (최대 ${MAX_STAGE_EXAMPLES})`);
      if (examples.length === 0) warn(w, '예시 없음. 기준 프롬프트만 보인다');
      for (const e of examples) {
        for (const r of e.listen) {
          const k = recordingKey(r.title, r.by);
          const before = heard.get(k);
          if (before) err(w, `연주 "${r.title}" 가 ${before} 에도 있음`);
          else heard.set(k, `${test} 의 "${e.title}"`);
        }
      }
    }
  }
  return issues;
}

/** 악장·번호 표기가 달라도 같은 작곡가의 같은 작품이면 같은 키. 예: "Partita No. 2, BWV 1004" 와 "Partita No. 2 — Ciaccona" */
function recordingKey(title: string, by: string): string {
  const work = (title.split(/\s[—–-]\s|,|\(|:/)[0] ?? title).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const who = (by.split('(')[0] ?? by).trim().split(/\s+/).pop()?.toLowerCase() ?? '';
  return `${work}|${who}`;
}
