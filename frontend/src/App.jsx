import { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { invActions, uiActions } from './slices';
import Dashboard from './components/Dashboard';
import NewInvestigation from './components/NewInvestigation';
import Workspace from './components/Workspace';
import CapaManagement from './components/CapaManagement';
import History from './components/History';
import AgentCenter from './components/AgentCenter';

const NAV = [
  ['dashboard', 'Dashboard'],
  ['new', 'New investigation'],
  ['workspace', 'RCA workspace'],
  ['capa', 'CAPA management'],
  ['history', 'Investigation history'],
  ['agent', 'AI agent center'],
];

export default function App() {
  const d = useDispatch();
  const { view, error, toast } = useSelector((s) => s.ui);
  const code = useSelector((s) => s.inv.code);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => d(uiActions.clearToast()), 5000);
    return () => clearTimeout(t);
  }, [toast, d]);

  const View = { dashboard: Dashboard, new: NewInvestigation, workspace: Workspace, capa: CapaManagement, history: History, agent: AgentCenter }[view];

  return (
    <div className="shell">
      <aside className="side">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">Rx</span>
          <div><strong>PharmaRCA AI</strong><small>Root cause and CAPA assistant</small></div>
        </div>
        <nav>
          {NAV.map(([k, label]) => (
            <button key={k} className={view === k ? 'nav on' : 'nav'}
              onClick={() => { if (k === 'new') d(invActions.newInvestigation()); d(uiActions.go(k)); }}>
              {label}{k === 'workspace' && code ? <em>{code}</em> : null}
            </button>
          ))}
        </nav>
        <p className="side-note">AI drafts suggestions. A qualified quality professional reviews the evidence and decides.</p>
      </aside>
      <main className="main">
        {error && <div className="banner err" role="alert">{error}<button onClick={() => d(uiActions.clearError())}>Dismiss</button></div>}
        <View />
        {toast && <div className="toast" role="status">{toast}</div>}
      </main>
    </div>
  );
}
