import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import {
  CurriculumStageSchema,
  FamilySchema,
  InstrumentFileSchema,
  type CurriculumStage,
  type Family,
  type Instrument,
  type LogicSnapshot,
} from '../shared/schema';
import { noteToMidi } from '../shared/notes';

export interface Catalog {
  families: Family[];
  instruments: Instrument[];
  curriculum: CurriculumStage[];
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
  if (errors.length > 0 || !families.success || !curriculum.success) {
    throw new Error(`카탈로그 스키마 오류\n${errors.join('\n')}`);
  }
  const familyOrder = new Map(families.data.map((f) => [f.id, f.order]));
  instruments.sort((a, b) => (familyOrder.get(a.family) ?? 99) - (familyOrder.get(b.family) ?? 99));
  return { families: [...families.data].sort((a, b) => a.order - b.order), instruments, curriculum: curriculum.data };
}

export interface Issue {
  level: 'error' | 'warn';
  where: string;
  message: string;
}

/** 스키마로 잡을 수 없는 의미 검증: 참조 무결성, 음이름↔MIDI 번호 일치, Logic 패치 경로 존재. */
export function checkCatalog(cat: Catalog, logic: LogicSnapshot | null): Issue[] {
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
    for (const e of ins.suno.explore) {
      if (e.style.length > 1000) err(w, `explore "${e.title}" style 1000자 초과`);
    }
    if (ins.references.length === 0) warn(w, 'references 비어 있음');
  }

  for (const s of cat.curriculum) {
    for (const id of s.instruments) if (!ids.has(id)) warn(`curriculum ${s.stage}`, `악기 "${id}" 아직 없음`);
  }
  return issues;
}
