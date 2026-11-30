/** Standard MIDI File 인코더. 서버(테스트 템플릿)와 브라우저(코드 랩)가 같은 바이트를 만든다. */

export const PPQ = 480;

interface Ev {
  tick: number;
  /** 0 = meta/marker, 1 = note off, 2 = cc, 3 = note on — 같은 tick에서의 정렬 순서 */
  order: number;
  bytes: number[];
}

export class Track {
  events: Ev[] = [];
  constructor(
    private channel: number,
    readonly name = '',
  ) {}

  note(tick: number, pitch: number, durTicks: number, velocity: number): void {
    const p = Math.max(0, Math.min(127, Math.round(pitch)));
    const v = Math.max(1, Math.min(127, Math.round(velocity)));
    const at = Math.max(0, Math.round(tick));
    this.events.push({ tick: at, order: 3, bytes: [0x90 | this.channel, p, v] });
    this.events.push({ tick: at + Math.max(1, Math.round(durTicks)), order: 1, bytes: [0x80 | this.channel, p, 0] });
  }

  cc(tick: number, controller: number, value: number): void {
    this.events.push({ tick: Math.round(tick), order: 2, bytes: [0xb0 | this.channel, controller, Math.max(0, Math.min(127, Math.round(value)))] });
  }

  meta(tick: number, type: number, data: number[]): void {
    this.events.push({ tick: Math.round(tick), order: 0, bytes: [0xff, type, ...vlq(data.length), ...data] });
  }

  marker(tick: number, text: string): void {
    this.meta(tick, 0x06, [...new TextEncoder().encode(text)]);
  }

  text(tick: number, text: string): void {
    this.meta(tick, 0x01, [...new TextEncoder().encode(text)]);
  }
}

function vlq(n: number): number[] {
  let v = Math.max(0, Math.floor(n));
  const bytes = [v & 0x7f];
  v >>= 7;
  while (v > 0) {
    bytes.unshift((v & 0x7f) | 0x80);
    v >>= 7;
  }
  return bytes;
}

function u32(n: number): number[] {
  return [(n >>> 24) & 0xff, (n >>> 16) & 0xff, (n >>> 8) & 0xff, n & 0xff];
}

function chunk(track: Track): number[] {
  const sorted = [...track.events].sort((a, b) => a.tick - b.tick || a.order - b.order);
  const body: number[] = [];
  let last = 0;
  for (const e of sorted) {
    body.push(...vlq(e.tick - last), ...e.bytes);
    last = e.tick;
  }
  body.push(0x00, 0xff, 0x2f, 0x00);
  return [0x4d, 0x54, 0x72, 0x6b, ...u32(body.length), ...body];
}

function conductor(track: Track, name: string, bpm: number, meter: readonly [number, number]): void {
  const usPerQuarter = Math.round(60_000_000 / bpm);
  track.meta(0, 0x03, [...new TextEncoder().encode(name)]);
  track.meta(0, 0x51, [(usPerQuarter >> 16) & 0xff, (usPerQuarter >> 8) & 0xff, usPerQuarter & 0xff]);
  track.meta(0, 0x58, [meter[0], Math.round(Math.log2(meter[1])), 24, 8]);
}

/**
 * 트랙이 하나면 format 0, 둘 이상이면 format 1(첫 트랙 = 템포·박자·마커를 담는 conductor)로 쓴다.
 * format 0 경로는 테스트 템플릿 MIDI의 기존 바이트를 그대로 유지해야 한다.
 */
export function encodeSmf(tracks: Track[], opts: { name: string; bpm: number; meter?: readonly [number, number]; markers?: Track }): Uint8Array {
  const meter = opts.meter ?? [4, 4];
  const header = (format: number, n: number) => [0x4d, 0x54, 0x68, 0x64, ...u32(6), 0x00, format, 0x00, n, (PPQ >> 8) & 0xff, PPQ & 0xff];
  const only = tracks[0];
  if (tracks.length === 1 && only && !opts.markers) {
    conductor(only, opts.name, opts.bpm, meter);
    return new Uint8Array([...header(0, 1), ...chunk(only)]);
  }
  const head = opts.markers ?? new Track(0);
  conductor(head, opts.name, opts.bpm, meter);
  const named = tracks.map((t) => {
    if (t.name) t.meta(0, 0x03, [...new TextEncoder().encode(t.name)]);
    return t;
  });
  const all = [head, ...named];
  return new Uint8Array([...header(1, all.length), ...all.flatMap(chunk)]);
}
