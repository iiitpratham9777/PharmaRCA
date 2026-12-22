import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { extractFromSource } from '../slices';
import { Spinner } from './ui';

const SAMPLE = `Subject: Reactor temperature excursion - Batch B-104
Date: 12 March 2026

During API batch manufacturing, reactor R-201 temperature exceeded the approved operating range by approximately 5 C while the batch was in the heating stage. The event was observed during routine monitoring by the shift operator. Heating was reduced after the alarm. Investigation records and equipment logs are pending review.`;

const TABS = [['text', 'Paste text'], ['email', 'Paste email'], ['pdf', 'Upload PDF']];

export default function NewInvestigation() {
  const d = useDispatch();
  const busy = useSelector((s) => s.ui.busy.extract);
  const [type, setType] = useState('text');
  const [text, setText] = useState('');
  const [file, setFile] = useState(null);
  const ready = type === 'pdf' ? !!file : text.trim().length >= 10;

  return (
    <section className="page narrow">
      <header className="page-head"><h1>New investigation</h1></header>
      <p className="lede">Give the AI the incident record. It will draft the RCA form from the source and mark every field it could not find as <em>Not provided</em>.</p>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={type === k} className={type === k ? 'tab on' : 'tab'} onClick={() => setType(k)}>{l}</button>)}
      </div>
      {type === 'pdf' ? (
        <label className="drop">
          <input type="file" accept="application/pdf,.pdf" onChange={(e) => setFile(e.target.files[0] || null)} />
          {file ? <span><b>{file.name}</b> ({Math.round(file.size / 1024)} KB)</span> : <span>Choose an incident report PDF. Scanned files need OCR to be installed on the server.</span>}
        </label>
      ) : (
        <textarea className="big" rows={12} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={type === 'email' ? 'Paste the full email, including Subject and Date lines.' : 'Describe the event: what was observed, where, when, and what has been done so far.'} />
      )}
      <div className="row">
        <button className="btn primary" disabled={!ready || busy} onClick={() => d(extractFromSource({ sourceType: type, text, file }))}>
          {busy ? <Spinner label="Reading the source…" /> : 'Extract with AI'}
        </button>
        {type !== 'pdf' && <button className="btn" onClick={() => setText(SAMPLE)}>Use sample incident</button>}
      </div>
    </section>
  );
}
