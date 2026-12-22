import { useDispatch, useSelector } from 'react-redux';
import { invActions, uiActions } from '../slices';
import { when } from './ui';

const TABS = [['whys', '5 Whys'], ['fish', 'Fishbone'], ['causes', 'Potential causes'], ['capa', 'CAPA'], ['history', 'Review history']];
const CATS = ['Machine', 'Method', 'Manpower', 'Material', 'Measurement', 'Environment'];
const TYPES = { containment: 'Immediate containment', corrective: 'Corrective', preventive: 'Preventive', effectiveness: 'Effectiveness check' };

export default function RcaPanel() {
  const d = useDispatch();
  const tab = useSelector((s) => s.ui.tab);
  const a = useSelector((s) => s.inv.analysis);
  const n = a?.causes?.length || 0;
  return (
    <>
      <div className="tabs" role="tablist">
        {TABS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'tab on' : 'tab'} onClick={() => d(uiActions.setTab(k))}>{l}{k === 'causes' && n ? ` (${n})` : ''}</button>)}
      </div>
      {tab === 'whys' && <Whys />}
      {tab === 'fish' && <Fishbone />}
      {tab === 'causes' && <Causes />}
      {tab === 'capa' && <Capa />}
      {tab === 'history' && <HistoryTab />}
    </>
  );
}

const Empty = ({ children }) => <div className="empty">{children}</div>;
const NoAnalysis = () => <Empty>Nothing generated yet. Review the incident record on the left, then choose <b>Generate RCA</b>.</Empty>;

function Whys() {
  const d = useDispatch();
  const a = useSelector((s) => s.inv.analysis);
  if (!a) return <NoAnalysis />;
  if (!a.five_whys.length) return <Empty>This investigation was generated with the Fishbone method only. Change the method and regenerate to get 5 Whys.</Empty>;
  return (
    <ol className="whys">
      {a.five_whys.map((w, i) => (
        <li key={i}>
          <input className="q" value={w.question} onChange={(e) => d(invActions.patchWhy({ index: i, patch: { question: e.target.value } }))} />
          <textarea rows={2} value={w.answer} onChange={(e) => d(invActions.patchWhy({ index: i, patch: { answer: e.target.value } }))} />
          <p className="need"><b>Evidence needed:</b> {w.evidence_needed}</p>
        </li>
      ))}
      <p className="hint">These are lines of inquiry. Each answer stays a hypothesis until a record supports it.</p>
    </ol>
  );
}

function Fishbone() {
  const d = useDispatch();
  const a = useSelector((s) => s.inv.analysis);
  const title = useSelector((s) => s.inv.fields.title);
  if (!a) return <NoAnalysis />;
  if (!Object.keys(a.fishbone || {}).length) return <Empty>This investigation was generated with the 5 Whys method only. Change the method and regenerate to get a Fishbone.</Empty>;
  const cell = (c) => (
    <div className="bone" key={c}>
      <h4>{c}</h4>
      <textarea rows={4} aria-label={c + ' causes'} value={(a.fishbone[c] || []).join('\n')}
        onChange={(e) => d(invActions.patchFishbone({ category: c, items: e.target.value.split('\n') }))} />
    </div>
  );
  return (
    <div className="fish">
      <div className="bones">{CATS.slice(0, 3).map(cell)}</div>
      <div className="spine"><span className="line" /><span className="head">{title || 'Problem'}</span></div>
      <div className="bones">{CATS.slice(3).map(cell)}</div>
      <p className="hint">One possible cause per line. Empty lines are dropped when you save.</p>
    </div>
  );
}

function Causes() {
  const d = useDispatch();
  const a = useSelector((s) => s.inv.analysis);
  if (!a) return <NoAnalysis />;
  return (
    <div className="causes">
      {a.causes.map((c) => (
        <article key={c.uid} className={'cause dec-' + c.decision}>
          <header>
            <input className="ctitle" value={c.title} onChange={(e) => d(invActions.patchCause({ uid: c.uid, patch: { title: e.target.value } }))} />
            <span className="chip">{c.category}</span>
            <span className={'chip ev-' + c.evidence_status.replace(/\s/g, '').toLowerCase()}>{c.evidence_status}</span>
            {c.contributing_factor && <span className="chip">Contributing factor</span>}
          </header>
          <p>{c.reasoning}</p>
          {c.evidence_required.length > 0 && <p className="need"><b>Evidence required:</b> {c.evidence_required.join('; ')}</p>}
          <footer>
            <div className="seg" role="group" aria-label="Your decision">
              {['accepted', 'pending', 'rejected'].map((x) => (
                <button key={x} className={c.decision === x ? 'on' : ''} onClick={() => d(invActions.patchCause({ uid: c.uid, patch: { decision: x } }))}>
                  {{ accepted: 'Accept for investigation', pending: 'Undecided', rejected: 'Reject' }[x]}</button>))}
            </div>
            <label className={'confirm' + (c.decision !== 'accepted' ? ' off' : '')}>
              <input type="checkbox" disabled={c.decision !== 'accepted'} checked={c.confirmed}
                onChange={(e) => {
                  if (e.target.checked && !window.confirm('Mark as a confirmed root cause? Only do this after reviewing the supporting evidence.')) return;
                  d(invActions.patchCause({ uid: c.uid, patch: { confirmed: e.target.checked } }));
                }} />
              Confirmed by reviewer
            </label>
          </footer>
        </article>
      ))}
      <button className="btn" onClick={() => d(invActions.addCause())}>Add a cause</button>
      <p className="hint">Nothing here is a confirmed root cause until you mark it, after checking the evidence.</p>
    </div>
  );
}

function Capa() {
  const d = useDispatch();
  const capas = useSelector((s) => s.inv.capas);
  const set = (uid, patch) => d(invActions.patchCapa({ uid, patch }));
  return (
    <div className="capas">
      {capas.length === 0 && <Empty>No actions yet. Choose <b>Generate CAPA</b> once the RCA is drafted, or add one yourself.</Empty>}
      {capas.map((c) => (
        <article key={c.uid} className={'capa st-' + c.status.replace(/\s/g, '').toLowerCase()}>
          <header>
            <select value={c.action_type} onChange={(e) => set(c.uid, { action_type: e.target.value })}>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            {c.ai_generated && <span className="chip">AI proposal</span>}
            <select value={c.status} onChange={(e) => set(c.uid, { status: e.target.value })} aria-label="Status">
              {['Proposed', 'Accepted', 'In Progress', 'Completed', 'Rejected'].map((s) => <option key={s}>{s}</option>)}</select>
            <button className="link danger" onClick={() => d(invActions.removeCapa(c.uid))}>Remove</button>
          </header>
          <textarea rows={2} value={c.description} placeholder="Action" onChange={(e) => set(c.uid, { description: e.target.value })} />
          <label>Rationale<textarea rows={2} value={c.rationale} onChange={(e) => set(c.uid, { rationale: e.target.value })} /></label>
          <div className="grid2">
            <label>Owner (role)<input value={c.owner_role} onChange={(e) => set(c.uid, { owner_role: e.target.value })} /></label>
            <label>Due date<input type="date" value={c.due_date} onChange={(e) => set(c.uid, { due_date: e.target.value })} /></label>
          </div>
          <label>How it will be verified<textarea rows={2} value={c.verification_method} onChange={(e) => set(c.uid, { verification_method: e.target.value })} /></label>
        </article>
      ))}
      <button className="btn" onClick={() => d(invActions.addCapa())}>Add an action</button>
      <p className="hint">AI can only propose actions. Setting an action to Accepted, In Progress or Completed is your decision.</p>
    </div>
  );
}

function HistoryTab() {
  const h = useSelector((s) => s.inv.history);
  if (!h.length) return <Empty>History appears after the first save. It records what the AI suggested and what you changed.</Empty>;
  return (
    <table className="tbl"><thead><tr><th>When</th><th>By</th><th>Event</th><th>Detail</th></tr></thead>
      <tbody>{h.map((x, i) => (
        <tr key={i}><td>{when(x.created_at)}</td><td><span className={'chip' + (x.actor === 'AI' ? ' ai' : '')}>{x.actor}</span></td>
          <td>{x.action.replace(/_/g, ' ')}</td>
          <td className="detail"><b>{x.field}</b>{x.old_value || x.new_value ? <> {x.old_value && <s>{x.old_value}</s>} {x.new_value}</> : null}</td></tr>))}</tbody></table>
  );
}
