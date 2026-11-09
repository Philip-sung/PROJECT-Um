const PC: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** "C4" → 60, "Bb2" → 46, "F#5" → 78. 과학적 표기(C4 = 가온 C = MIDI 60). */
export function noteToMidi(note: string): number | null {
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note.trim());
  if (!m) return null;
  const [, letter = '', accidental = '', octave = '0'] = m;
  const base = PC[letter];
  if (base === undefined) return null;
  const shift = accidental === '#' ? 1 : accidental === 'b' ? -1 : 0;
  return (Number(octave) + 1) * 12 + base + shift;
}

export function midiToNote(midi: number): string {
  const name = NAMES[((midi % 12) + 12) % 12] ?? 'C';
  return `${name}${Math.floor(midi / 12) - 1}`;
}

/** Logic Pro는 가온 C를 C3로 표기한다(과학적 표기보다 한 옥타브 낮은 숫자). */
export function midiToLogicNote(midi: number): string {
  const name = NAMES[((midi % 12) + 12) % 12] ?? 'C';
  return `${name}${Math.floor(midi / 12) - 2}`;
}

export function isBlackKey(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}
