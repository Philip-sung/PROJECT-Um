import type { LibFile, SlotId } from './schema';

/** slot id ↔ 디스크 폴더 이름. 번호 접두사로 Finder에서도 학습 순서대로 정렬된다. */
export const SLOT_DIRS: Record<SlotId, string> = {
  sounds: '00-sounds',
  timbre: '01-timbre',
  register: '02-register',
  articulation: '03-articulation',
  dynamics: '04-dynamics',
  role: '05-musical-role',
  explore: '06-explore',
  logic: '07-logic-bounces',
  mine: '08-my-recordings',
  study: '09-study',
  chords: '10-chord-lab',
};

/** suno/ 와 mine/ 하위 폴더를 갖는 테스트 slot */
export const TEST_SLOTS: ReadonlySet<string> = new Set(['timbre', 'register', 'articulation', 'dynamics', 'role', 'chords']);

const AUDIO = new Set(['.mp3', '.wav', '.m4a', '.aif', '.aiff', '.flac', '.ogg', '.caf', '.aac']);
const IMAGE = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.heic']);
const TEXT = new Set(['.md', '.txt', '.json', '.csv']);

export function classifyKind(name: string): LibFile['kind'] {
  const dot = name.lastIndexOf('.');
  const ext = dot >= 0 ? name.slice(dot).toLowerCase() : '';
  if (AUDIO.has(ext)) return 'audio';
  if (ext === '.mid' || ext === '.midi') return 'midi';
  if (ext === '.pdf') return 'pdf';
  if (IMAGE.has(ext)) return 'image';
  if (TEXT.has(ext)) return 'text';
  return 'other';
}
