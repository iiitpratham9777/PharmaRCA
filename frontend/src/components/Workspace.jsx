import { useDispatch, useSelector } from 'react-redux';
import { FIELD_DEFS, invActions, runAnalysis, runCapa, runGaps, saveInvestigation, uiActions } from '../slices';
import { Spinner, StatusPill } from './ui';
import RcaPanel from './RcaPanel';
import EvidencePanel from './EvidencePanel';

const META = {
  ai: ['AI extracted', 'ai'], missing: ['Not provided in source', 'missing'],
  needs_review: ['Needs review', 'review'], human: ['Edited by you', 'human'],
};

function Field({ def }) {
  const d = useDispatch();
  const value = useSelector((s) => s.inv.fields[def.key]);
  const meta = useSelector((s) => s.inv.fieldMeta[def.key]);
  const [label, cls] = META[meta] || ['', 'none'];
  const Tag = def.rows > 1 ? 'textarea' : 'input';
  return (
    <div className={'field prov-' + cls}>
      <label htmlFor={def.key}>{def.label}{label && <span className="prov">{label}</span>}</label>
      <Tag id={def.key} rows={def.rows} value={value} onChange={(e) => d(invActions.setField({ key: def.key, value: e.target.value }))} />
    </div>
  );
}

export default function Workspace() {
  const d = useDispatch();
  const inv = useSelector((s) => s.inv);
  const busy = useSelector((s) => s.ui.busy);
  const hasForm = inv.fields.incident_description && inv.fields.incident_description !== '';

  if (!hasForm && !inv.id) {
    return (
      <section className="page narrow"><header className="page-head"><h1>RCA workspace</h1></header>
        <div className="empty">No investigation is open. Start a new one or open a saved record.
          <div className="row"><button className="btn primary" onClick={() => d(uiActions.go('new'))}>New investigation</button>
            <button className="btn" onClick={() => d(uiActions.go('history'))}>Open history</button></div></div>
      </section>
    );
  }

  const rerun = (thunk, has) => { if (!has || window.confirm('This replaces the current AI suggestions you have not locked in. Your edits to causes and CAPAs may be lost. Continue?')) d(thunk()); };
  const save = (status) => {
    if (status === 'Reviewed' && !window.confirm('Mark this investigation as reviewed? Confirm that you have checked the evidence behind every accepted cause.')) return;
    d(saveInvestigation(status));
  };

  return (
    <section className="ws">
      <header className="ws-head">
        <div>
          <h1>{inv.fields.title || 'Untitled investigation'}</h1>
          <p className="muted">{inv.code || 'Not saved yet'} · <StatusPill s={inv.status} />{inv.dirty && <span className="unsaved"> Unsaved changes</span>}</p>
        </div>
        <div className="actions">
          <select aria-label="RCA method" value={inv.method} onChange={(e) => d(invActions.setMethod(e.target.value))}>
            <option value="both">5 Whys + Fishbone</option><option value="five_whys">5 Whys only</option><option value="fishbone">Fishbone only</option>
          </select>
          <button className="btn primary" disabled={busy.analyze} onClick={() => rerun(runAnalysis, inv.analysis)}>
            {busy.analyze ? <Spinner label="Analysing…" /> : inv.analysis ? 'Regenerate RCA' : 'Generate RCA'}
          </button>
          <button className="btn" disabled={busy.gaps || !inv.analysis} title={!inv.analysis ? 'Generate the RCA first' : ''} onClick={() => d(runGaps())}>
            {busy.gaps ? <Spinner label="Checking…" /> : 'Find evidence gaps'}
          </button>
          <button className="btn" disabled={busy.capa || !inv.analysis} title={!inv.analysis ? 'Generate the RCA first' : ''} onClick={() => d(runCapa())}>
            {busy.capa ? <Spinner label="Drafting…" /> : 'Generate CAPA'}
          </button>
        </div>
      </header>
      {inv.warnings.length > 0 && <div className="banner warn">{inv.warnings.map((w) => <div key={w}>{w}</div>)}</div>}
      <div className="ws-grid">
        <aside className="col form">
          <h2>Incident record</h2>
          {FIELD_DEFS.map((f) => <Field key={f.key} def={f} />)}
          <div className="legend"><span className="prov-ai">AI extracted</span><span className="prov-review">Needs review</span><span className="prov-missing">Not provided</span><span className="prov-human">Edited</span></div>
        </aside>
        <div className="col centre"><RcaPanel /></div>
        <aside className="col right"><EvidencePanel /></aside>
      </div>
      <footer className="savebar">
        <label>Reviewer <input value={inv.reviewer} onChange={(e) => d(invActions.setReviewer(e.target.value))} /></label>
        <button className="btn" disabled={busy.save} onClick={() => save('Draft')}>Save draft</button>
        <button className="btn" disabled={busy.save} onClick={() => save('Pending Review')}>Submit for review</button>
        <button className="btn primary" disabled={busy.save} onClick={() => save('Reviewed')}>{busy.save ? <Spinner label="Saving…" /> : 'Mark as reviewed and save'}</button>
      </footer>
    </section>
  );
}
