import type { ReactNode } from 'react';

export function Badge({ tono, children }: { tono: string; children: ReactNode }) {
  return <span className={`et-badge et-badge--${tono}`}>{children}</span>;
}

export function Flash({ ok, error }: { ok?: string; error?: string }) {
  if (!ok && !error) return null;
  return <>{ok && <div className="flash flash--ok" role="status">{ok}</div>}{error && <div className="flash flash--error" role="status">{error}</div>}</>;
}

export function Kpi({ label, value, foot, tono }: { label: string; value: ReactNode; foot?: ReactNode; tono?: 'ok' | 'warn' | 'crit' | 'dark' }) {
  return (
    <div className={`et-kpi${tono ? ` et-kpi--${tono}` : ''}`}>
      <div className="et-kpi__label">{label}</div>
      <div className="et-kpi__value">{value}</div>
      {foot ? <div className="et-kpi__foot">{foot}</div> : null}
    </div>
  );
}

export function PageHead({ eyebrow, title, sub, children }: { eyebrow: string; title: ReactNode; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="et-pagehead" style={{ flexWrap: 'wrap' }}>
      <div>
        <div className="et-eyebrow">{eyebrow}</div>
        <h1>{title}</h1>
        {sub ? <div className="muted small" style={{ marginTop: 4 }}>{sub}</div> : null}
      </div>
      {children ? <div className="inline">{children}</div> : null}
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="et-card muted" style={{ textAlign: 'center', padding: 32 }}>{children}</div>;
}
