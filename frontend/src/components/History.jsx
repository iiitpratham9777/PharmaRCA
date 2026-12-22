import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { fetchList, loadInvestigation } from '../slices';
import { StatusPill, when } from './ui';

export default function History() {
  const d = useDispatch();
  const items = useSelector((s) => s.lists.items);
  useEffect(() => { d(fetchList()); }, [d]);
  return (
    <section className="page">
      <header className="page-head"><h1>Investigation history</h1></header>
      {items.length === 0 ? <div className="empty">No saved investigations yet.</div> : (
        <table className="tbl"><thead><tr><th>ID</th><th>Title</th><th>Batch</th><th>Equipment</th><th>CAPAs</th><th>Status</th><th>Updated</th></tr></thead>
          <tbody>{items.map((r) => (
            <tr key={r.id} className="click" onClick={() => d(loadInvestigation(r.id))}>
              <td>{r.code}</td><td>{r.title}</td><td>{r.batch_reference}</td><td>{r.process_equipment}</td><td>{r.capa_count}</td>
              <td><StatusPill s={r.status} /></td><td>{when(r.updated_at)}</td></tr>))}</tbody></table>
      )}
    </section>
  );
}
