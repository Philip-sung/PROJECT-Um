import type { Instrument } from '../../shared/schema';
import { isBlackKey, midiToLogicNote, midiToNote } from '../../shared/notes';
import { href } from '../lib/router';
import { useStore } from '../lib/store';
import { hueStyle } from '../lib/util';

const PIANO_LOW = 21; // A0
const PIANO_HIGH = 108; // C8

/** 피아노 건반 위에 한 악기의 음역과 sweet spot을 표시한다. */
export function RangeKeyboard({ ins, hue }: { ins: Instrument; hue: number }) {
  const lo = Math.min(PIANO_LOW, ins.range.lowMidi);
  const hi = Math.max(PIANO_HIGH, ins.range.highMidi);
  const whites: number[] = [];
  for (let m = lo; m <= hi; m++) if (!isBlackKey(m)) whites.push(m);
  const W = 14;
  const H = 64;
  const width = whites.length * W;
  const xOfWhite = new Map(whites.map((m, i) => [m, i * W]));
  const inRange = (m: number) => m >= ins.range.lowMidi && m <= ins.range.highMidi;
  const inSweet = (m: number) => m >= ins.range.sweetLowMidi && m <= ins.range.sweetHighMidi;
  const fill = (m: number, black: boolean) =>
    inSweet(m) ? 'var(--key-sweet)' : inRange(m) ? 'var(--key-range)' : black ? 'var(--key-black)' : 'var(--key-white)';
  const blacks: { m: number; x: number }[] = [];
  for (let m = lo; m <= hi; m++) {
    if (!isBlackKey(m)) continue;
    const left = xOfWhite.get(m - 1);
    if (left !== undefined) blacks.push({ m, x: left + W - 4.5 });
  }
  return (
    <figure className="keyboard" style={hueStyle(hue)}>
      <svg viewBox={`0 0 ${width} ${H + 16}`} role="img" aria-label={`${ins.nameKo} 음역 ${ins.range.low}–${ins.range.high}`}>
        {whites.map((m) => (
          <rect key={m} x={xOfWhite.get(m)} y={0} width={W - 1} height={H} rx={2} fill={fill(m, false)} stroke="var(--key-line)" strokeWidth={0.5}>
            <title>{`${midiToNote(m)} (Logic ${midiToLogicNote(m)})`}</title>
          </rect>
        ))}
        {blacks.map(({ m, x }) => (
          <rect key={m} x={x} y={0} width={9} height={H * 0.6} rx={1.5} fill={fill(m, true)} stroke="var(--key-line)" strokeWidth={0.5}>
            <title>{`${midiToNote(m)} (Logic ${midiToLogicNote(m)})`}</title>
          </rect>
        ))}
        {whites
          .filter((m) => m % 12 === 0)
          .map((m) => (
            <text key={`l${m}`} x={(xOfWhite.get(m) ?? 0) + 2} y={H + 12} className="kb-label">
              {midiToNote(m)}
            </text>
          ))}
      </svg>
      <figcaption>
        <span className="swatch range" /> 음역 {ins.range.low}–{ins.range.high}
        <span className="swatch sweet" /> sweet spot {ins.range.sweetSpot}
        <span className="muted">
          · Logic 표기 {midiToLogicNote(ins.range.lowMidi)}–{midiToLogicNote(ins.range.highMidi)} (Logic은 가온 C를 C3로 표기)
        </span>
      </figcaption>
    </figure>
  );
}

/** 여러 악기의 음역을 같은 축 위에 겹쳐 비교한다. */
export function RangeChart({ instruments }: { instruments: Instrument[] }) {
  const { family } = useStore();
  const pitched = instruments.filter((i) => i.midi.kind === 'pitched');
  if (pitched.length === 0) return null;
  const lo = Math.min(...pitched.map((i) => i.range.lowMidi)) - 2;
  const hi = Math.max(...pitched.map((i) => i.range.highMidi)) + 2;
  const span = hi - lo;
  const x = (m: number) => ((m - lo) / span) * 100;
  const cs: number[] = [];
  for (let m = Math.ceil(lo / 12) * 12; m <= hi; m += 12) cs.push(m);
  return (
    <div className="range-chart">
      <div className="rc-axis">
        {cs.map((m) => (
          <span key={m} style={{ left: `${x(m)}%` }}>
            {midiToNote(m)}
          </span>
        ))}
      </div>
      {pitched.map((ins) => (
        <a key={ins.id} className="rc-row" href={href('i', ins.id)} style={hueStyle(family(ins.family)?.hue ?? 260)}>
          <span className="rc-name">{ins.nameKo}</span>
          <span className="rc-track">
            {cs.map((m) => (
              <i key={m} className="rc-grid" style={{ left: `${x(m)}%` }} />
            ))}
            <span
              className="rc-bar"
              style={{ left: `${x(ins.range.lowMidi)}%`, width: `${x(ins.range.highMidi) - x(ins.range.lowMidi)}%` }}
              title={`${ins.range.low}–${ins.range.high}`}
            />
            <span
              className="rc-sweet"
              style={{ left: `${x(ins.range.sweetLowMidi)}%`, width: `${Math.max(0.6, x(ins.range.sweetHighMidi) - x(ins.range.sweetLowMidi))}%` }}
              title={`sweet spot ${ins.range.sweetSpot}`}
            />
          </span>
          <span className="rc-label">
            {ins.range.low}–{ins.range.high}
          </span>
        </a>
      ))}
    </div>
  );
}
