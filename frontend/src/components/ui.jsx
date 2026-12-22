export const when = (iso) => (iso ? new Date(iso + (iso.endsWith('Z') ? '' : 'Z')).toLocaleString() : '');

export function StatusPill({ s }) {
  return <span className={'pill st-' + s.replace(/\s/g, '').toLowerCase()}>{s}</span>;
}

export function Spinner({ label }) {
  return <span className="spin-wrap"><i className="spin" />{label}</span>;
}

export function Busy({ on, children, label }) {
  return on ? <Spinner label={label} /> : children;
}
