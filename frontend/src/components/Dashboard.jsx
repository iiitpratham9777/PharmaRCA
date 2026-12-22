import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchDashboard, invActions, loadInvestigation, uiActions } from '../slices';
import { StatusPill, when } from './ui';

export default function Dashboard() {
  const d = useDispatch();
  const data = useSelector((s) => s.lists.dashboard);
  useEffect(() => { d(fetchDashboard()); }, [d]);
  const cards = data && [
    ['Total investigations', data.total], ['Drafts', data.drafts], ['Pending review', data.pending_review],
    ['Reviewed', data.reviewed], ['CAPA proposals awaiting review', data.proposed_capas],
    ['Open CAPAs', data.open_capas], ['Overdue CAPAs', data.overdue_capas],
  ];
  return (
    <section className="page">
      <header className="page-head">
        <h1>Dashboard</h1>
        <button className="btn primary" onClick={() => { d(invActions.newInvestigation()); d(uiActions.go('new')); }}>Start an investigation</button>
      </header>
      {!data ? <p className="muted">Loading figures from the database…</p> : (
        <>
          <div className="stats">
            {cards.map(([l, v]) => <div key={l} className={'stat' + (l.startsWith('Overdue') && v > 0 ? ' warn' : '')}><b>{v}</b><span>{l}</span></div>)}
          </div>
          <h2>Recently updated</h2>
          {data.recent.length === 0 ? (
            <div className="empty">No investigations yet. Paste an incident report or upload a PDF to create the first one.</div>
          ) : (
            <table className="tbl"><thead><tr><th>ID</th><th>Title</th><th>Status</th><th>Updated</th></tr></thead>
              <tbody>{data.recent.map((r) => (
                <tr key={r.id} className="click" onClick={() => d(loadInvestigation(r.id))}>
                  <td>{r.code}</td><td>{r.title}</td><td><StatusPill s={r.status} /></td><td>{when(r.updated_at)}</td>
                </tr>))}</tbody></table>
          )}
        </>
      )}
    </section>
  );
}
