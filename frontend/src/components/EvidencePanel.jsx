import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { invActions } from '../slices';

const KINDS = [
  ['available', 'Evidence available', 'Mentioned in the source.'],
  ['missing', 'Evidence missing', 'Records that should exist but were not provided.'],
  ['required', 'Evidence required', 'Checks needed to verify or rule out a cause.'],
];

export default function EvidencePanel() {
  const d = useDispatch();
  const ev = useSelector((s) => s.inv.evidence);
  const steps = useSelector((s) => s.inv.steps);
  const src = useSelector((s) => s.inv.source);
  const [showSrc, setShowSrc] = useState(false);
  return (
    <>
      <h2>Evidence</h2>
      {KINDS.map(([k, label, sub]) => {
        const items = ev.filter((e) => e.kind === k);
        return (
          <section key={k} className={'ev ev-' + k}>
            <h3>{label} <span className="count">{items.length}</span></h3>
            <p className="muted small">{sub}</p>
            {items.map((e) => (
              <div className="ev-item" key={e.uid}>
                <textarea rows={2} value={e.description} placeholder="Describe the record" onChange={(x) => d(invActions.patchEvidence({ uid: e.uid, patch: { description: x.target.value } }))} />
                {e.linked_cause && <p className="muted small">For: {e.linked_cause}</p>}
                <div className="ev-meta">
                  <input value={e.source_reference} placeholder={k === 'available' ? 'Where in the source' : 'Why it is needed'}
                    onChange={(x) => d(invActions.patchEvidence({ uid: e.uid, patch: { source_reference: x.target.value } }))} />
                  <select value={e.verification_status} aria-label="Verification" onChange={(x) => d(invActions.patchEvidence({ uid: e.uid, patch: { verification_status: x.target.value } }))}>
                    <option>Unverified</option><option>Verified</option><option>Not available</option></select>
                  <button className="link danger" onClick={() => d(invActions.removeEvidence(e.uid))} aria-label="Remove">✕</button>
                </div>
              </div>))}
            <button className="link" onClick={() => d(invActions.addEvidence(k))}>Add item</button>
          </section>);
      })}
      <section className="trace">
        <h3>AI workflow trace</h3>
        <p className="small">{steps.length ? steps.join(' → ') : 'No AI step has run in this session.'}</p>
        <button className="link" onClick={() => setShowSrc(!showSrc)}>{showSrc ? 'Hide source text' : 'Show source text'}</button>
        {showSrc && <pre className="source">{src.filename && `File: ${src.filename}\n\n`}{src.extracted_text || 'No source stored.'}</pre>}
      </section>
    </>
  );
}
