import { useState, type ReactNode } from 'react';
import { copyText, cx, pct } from '../lib/util';
import { STATUS_LABEL, type Status } from '../lib/store';

/**
 * 복사해 붙여 넣는 영어 원문 상자. ko 를 주면 원문 위에 "이 프롬프트가 무엇을 표현하고 요구하는지"를 한국어로 보인다.
 * 복사되는 것은 언제나 text(영어 원문)뿐이다.
 */
export function CopyBox({ label, text, limit, rows = 4, ko }: { label: string; text: string; limit?: number; rows?: number; ko?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const over = limit !== undefined && text.length > limit;
  return (
    <div className="copybox">
      <div className="copybox-head">
        <span className="copybox-label">{label}</span>
        <span className={cx('copybox-count', over && 'over')}>
          {text.length}
          {limit ? ` / ${limit}` : ''}자
        </span>
        <button
          className={cx('btn', 'small', copied && 'ok')}
          onClick={async () => {
            if (await copyText(text)) {
              setCopied(true);
              setTimeout(() => setCopied(false), 1400);
            }
          }}
        >
          {copied ? '복사됨 ✓' : '복사'}
        </button>
      </div>
      {ko && (
        <div className="copybox-ko">
          <span className="copybox-ko-tag">풀이</span>
          <div>{ko}</div>
        </div>
      )}
      <textarea readOnly value={text} rows={rows} onFocus={(e) => e.currentTarget.select()} />
    </div>
  );
}

export function ProgressBar({ done, total, label }: { done: number; total: number; label?: string }) {
  const p = pct(done, total);
  return (
    <div className="progress" title={`${done}/${total}`}>
      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${p}%` }} />
      </div>
      {label !== undefined && <span className="progress-label">{label}</span>}
    </div>
  );
}

export function ProgressRing({ done, total, size = 28 }: { done: number; total: number; size?: number }) {
  const r = (size - 4) / 2;
  const c = 2 * Math.PI * r;
  const p = total === 0 ? 0 : done / total;
  return (
    <svg className="ring" width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-label={`${done}/${total}`}>
      <circle cx={size / 2} cy={size / 2} r={r} className="ring-bg" />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={r}
        className="ring-fg"
        strokeDasharray={`${c * p} ${c}`}
        transform={`rotate(-90 ${size / 2} ${size / 2})`}
      />
    </svg>
  );
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={cx('badge', `status-${status}`)}>{STATUS_LABEL[status]}</span>;
}

export function Section({ title, sub, children, actions }: { title: string; sub?: ReactNode; children: ReactNode; actions?: ReactNode }) {
  return (
    <section className="card">
      <header className="card-head">
        <div>
          <h3>{title}</h3>
          {sub && <p className="muted small">{sub}</p>}
        </div>
        {actions && <div className="card-actions">{actions}</div>}
      </header>
      {children}
    </section>
  );
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: readonly { id: T; label: string; title?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <div className="segmented" role="tablist">
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={o.id === value} className={cx(o.id === value && 'on')} title={o.title} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Stars({ value, onChange, max = 5 }: { value: number; onChange?: (v: number) => void; max?: number }) {
  return (
    <span className="stars" aria-label={`${value}/${max}`}>
      {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
        <button key={n} className={cx('star', n <= value && 'on')} disabled={!onChange} onClick={() => onChange?.(n === value ? 0 : n)} aria-label={`${n}점`}>
          ★
        </button>
      ))}
    </span>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
