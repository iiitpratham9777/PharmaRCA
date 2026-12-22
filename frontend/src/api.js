const BASE = import.meta.env.VITE_API_URL || 'http://localhost:8000/api/v1';

async function req(path, opts = {}) {
  let res;
  try {
    res = await fetch(BASE + path, opts);
  } catch {
    throw new Error('Cannot reach the backend. Start it with: uvicorn app.main:app --port 8000');
  }
  if (!res.ok) {
    let msg = '';
    try {
      const j = await res.json();
      msg = typeof j.detail === 'string' ? j.detail : (j.detail || []).map((d) => `${(d.loc || []).slice(-1)[0]}: ${d.msg}`).join('; ');
    } catch { /* ignore */ }
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return res.json();
}
const send = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });

export const api = {
  health: () => req('/health'),
  ingest: (form) => req('/ingest', { method: 'POST', body: form }),
  extract: (text) => req('/rca/extract', send('POST', { text })),
  analyze: (b) => req('/rca/analyze', send('POST', b)),
  gaps: (b) => req('/rca/evidence-gaps', send('POST', b)),
  capa: (b) => req('/capa/generate', send('POST', b)),
  create: (b) => req('/investigations', send('POST', b)),
  update: (id, b) => req(`/investigations/${id}`, send('PUT', b)),
  list: () => req('/investigations'),
  get: (id) => req(`/investigations/${id}`),
  dashboard: () => req('/dashboard'),
  capas: () => req('/capas'),
  agent: (body) => req('/agent/run', send('POST', body)),
};
