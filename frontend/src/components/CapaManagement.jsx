import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchCapas, loadInvestigation } from '../slices';

export default function CapaManagement() {
  const d = useDispatch();
  const rows = useSelector((s) => s.lists.capas);
  const [filter, setFilter] = useState('all');
  useEffect(() => { d(fetchCapas()); }, [d]);
  const today = new Date().toISOString().slice(0, 10);
  const closed = (s) => s === 'Completed' || s === 'Rejected';
  const shown = rows.filter((r) => filter === 'all' || (filter === 'overdue' ? r.due_date && r.due_date < today && !closed(r.status) : r.status === filter));
  return (
    <section className="page">
      <header className="page-head"><h1>CAPA management</h1>
        <select value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter">
          <option value="all">All actions</option><option value="Proposed">Proposed</option><option value="Accepted">Accepted</option>
          <option value="In Progress">In progress</option><option value="Completed">Completed</option><option value="overdue">Overdue</option></select>
      </header>
      {shown.length === 0 ? <div className="empty">No actions match. CAPAs appear here after you save an investigation that contains them.</div> : (
        <table className="tbl"><thead><tr><th>Investigation</th><th>Type</th><th>Action</th><th>Owner</th><th>Due</th><th>Status</th></tr></thead>
          <tbody>{shown.map((r) => {
            const late = r.due_date && r.due_date < today && !closed(r.status);
            return (
              <tr key={r.uid} className="click" onClick={() => d(loadInvestigation(r.investigation_id))}>
                <td>{r.code}</td><td>{r.action_type}</td><td className="detail">{r.description}</td><td>{r.owner_role || '—'}</td>
                <td className={late ? 'late' : ''}>{r.due_date || '—'}{late ? ' (overdue)' : ''}</td><td>{r.status}</td></tr>);
          })}</tbody></table>
      )}
    </section>
  );
}
