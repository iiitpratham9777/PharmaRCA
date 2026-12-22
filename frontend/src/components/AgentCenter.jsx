import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { runAgent } from '../slices';
import { Spinner } from './ui';

const ACTIONS = [
  ['autonomous_pipeline', '1. Autonomous investigation', 'Extract, RCA, evidence gaps and CAPA in one run'],
  ['smart_extraction', '2. Smart extraction', 'Ground incident facts and provenance'],
  ['duplicate_detection', '3. Duplicate finder', 'Find similar saved investigations'],
  ['risk_scoring', '4. Risk scorer', 'Produce an initial deviation risk band'],
  ['evidence_matrix', '5. Evidence matrix', 'Build available/missing/required evidence'],
  ['capa_prioritization', '6. CAPA prioritizer', 'Sequence containment through effectiveness'],
  ['timeline_builder', '7. Timeline builder', 'Extract dates and event milestones'],
  ['readiness_check', '8. Audit readiness', 'Check missing fields and review warnings'],
  ['audit_export', '9. Audit package', 'Create a review-ready JSON package'],
  ['playwright_visual_evidence', '10. Playwright evidence', 'Prepare browser screenshot validation'],
];

export default function AgentCenter() {
  const d = useDispatch();
  const busy = useSelector((s) => s.ui.busy.agent);
  const [text, setText] = useState('');
  const [action, setAction] = useState('autonomous_pipeline');
  const [result, setResult] = useState(null);

  const execute = async (selected = action) => {
    setAction(selected);
    try {
      const response = await d(runAgent({ text, action: selected })).unwrap();
      setResult(response);
    } catch {
      setResult(null);
    }
  };

  return (
    <section className="page agent-page">
      <header className="page-head">
        <div><h1>AI Agent Center</h1><p className="lede">Ten specialist tools orchestrated under one governed pharmaceutical agent.</p></div>
      </header>
      <div className="agent-grid">
        <aside className="agent-tools" aria-label="Agent tools">
          {ACTIONS.map(([key, title, description]) => (
            <button key={key} className={'agent-tool' + (action === key ? ' on' : '')} onClick={() => execute(key)}>
              <strong>{title}</strong><span>{description}</span>
            </button>
          ))}
        </aside>
        <div className="agent-work">
          <label className="agent-input"><b>Agent brief / incident text</b>
            <textarea rows={10} value={text} onChange={(e) => setText(e.target.value)}
              placeholder="Paste a deviation, investigation text, or leave blank for Duplicate Finder..." />
          </label>
          <div className="row">
            <button className="btn primary" disabled={busy} onClick={() => execute()}>
              {busy ? <Spinner label="Agent working…" /> : 'Run selected agent'}
            </button>
            <button className="btn" onClick={() => setResult(null)}>Clear output</button>
          </div>
          {result && (
            <article className="agent-result">
              <div className="agent-result-head"><strong>{result.agent}</strong><span className="chip ai">Agent output</span></div>
              <p>{result.summary}</p>
              <pre>{JSON.stringify(result.data, null, 2)}</pre>
              {result.action === 'autonomous_pipeline' && result.data?.fields && (
                <p className="hint">Pipeline completed. Open a new investigation to review and persist this result.</p>
              )}
            </article>
          )}
        </div>
      </div>
    </section>
  );
}
