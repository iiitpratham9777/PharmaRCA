import { createAsyncThunk, createSlice } from '@reduxjs/toolkit';
import { api } from './api';

export const FIELD_DEFS = [
  { key: 'title', label: 'Title', rows: 1 },
  { key: 'incident_description', label: 'Incident description', rows: 4 },
  { key: 'process_equipment', label: 'Process / equipment', rows: 1 },
  { key: 'batch_reference', label: 'Batch reference', rows: 1 },
  { key: 'incident_date', label: 'Date of event', rows: 1 },
  { key: 'observed_impact', label: 'Observed impact', rows: 2 },
  { key: 'immediate_action', label: 'Immediate action', rows: 2 },
];
export const uid = () => Math.random().toString(36).slice(2, 12);
const blankFields = () => Object.fromEntries(FIELD_DEFS.map((f) => [f.key, '']));

const blankInv = () => ({
  id: null, code: '', status: 'Draft', method: 'both', reviewer: 'Quality Reviewer',
  source: { source_type: 'text', filename: '', extracted_text: '' },
  fields: blankFields(), fieldMeta: {}, analysis: null, evidence: [], capas: [], history: [],
  warnings: [], steps: [], dirty: false, savedAt: null,
});

// ---------- thunks (type prefix "job/" drives the global busy/error state) ----------
export const extractFromSource = createAsyncThunk('job/extract', async ({ sourceType, text, file }) => {
  const form = new FormData();
  form.append('source_type', sourceType);
  form.append('text', text || '');
  if (file) form.append('file', file);
  const src = await api.ingest(form);
  const ex = await api.extract(src.text);
  return { src, ex };
});

export const runAnalysis = createAsyncThunk('job/analyze', (_, { getState }) => {
  const { inv } = getState();
  return api.analyze({ fields: inv.fields, method: inv.method, source_text: inv.source.extracted_text });
});

export const runGaps = createAsyncThunk('job/gaps', (_, { getState }) => {
  const { inv } = getState();
  return api.gaps({
    fields: inv.fields,
    causes: (inv.analysis?.causes || []).filter((c) => c.decision !== 'rejected'),
    evidence_available: inv.evidence.filter((e) => e.kind === 'available').map((e) => e.description),
    source_text: inv.source.extracted_text,
  });
});

export const runCapa = createAsyncThunk('job/capa', (_, { getState }) => {
  const { inv } = getState();
  return api.capa({
    fields: inv.fields,
    causes: (inv.analysis?.causes || []).filter((c) => c.decision !== 'rejected'),
    evidence_missing: inv.evidence.filter((e) => e.kind === 'missing').map((e) => e.description),
  });
});

export const saveInvestigation = createAsyncThunk('job/save', (status, { getState }) => {
  const { inv } = getState();
  const payload = {
    fields: inv.fields, field_meta: inv.fieldMeta, method: inv.method, status, reviewer: inv.reviewer,
    source: inv.source.extracted_text ? inv.source : null,
    analysis: inv.analysis ? { ...inv.analysis, method: inv.method,
      fishbone: Object.fromEntries(Object.entries(inv.analysis.fishbone || {}).map(([k, v]) => [k, v.filter((x) => x.trim())])) } : null,
    evidence: inv.evidence, capas: inv.capas,
  };
  return inv.id ? api.update(inv.id, payload) : api.create(payload);
});

export const loadInvestigation = createAsyncThunk('job/load', (id) => api.get(id));
export const fetchDashboard = createAsyncThunk('job/dashboard', () => api.dashboard());
export const fetchList = createAsyncThunk('job/list', () => api.list());
export const fetchCapas = createAsyncThunk('job/capas', () => api.capas());
export const runAgent = createAsyncThunk('job/agent', (body) => api.agent(body));

// ---------- investigation slice ----------
const fromServer = (s) => ({
  ...blankInv(), id: s.id, code: s.code, status: s.status, method: s.method, reviewer: s.reviewer,
  source: s.source || blankInv().source, fields: s.fields, fieldMeta: s.field_meta || {},
  analysis: s.analysis, evidence: s.evidence, capas: s.capas, history: s.history || [], savedAt: s.updated_at,
});

const invSlice = createSlice({
  name: 'inv',
  initialState: blankInv(),
  reducers: {
    newInvestigation: () => blankInv(),
    setField(s, { payload: { key, value } }) {
      s.fields[key] = value; s.fieldMeta[key] = 'human'; s.dirty = true;
    },
    setMethod(s, { payload }) { s.method = payload; s.dirty = true; },
    setReviewer(s, { payload }) { s.reviewer = payload; },
    patchCause(s, { payload: { uid: id, patch } }) {
      const c = s.analysis?.causes.find((x) => x.uid === id);
      if (!c) return;
      Object.assign(c, patch);
      if (patch.decision && patch.decision !== 'accepted') c.confirmed = false; // confirmation needs acceptance
      s.dirty = true;
    },
    addCause(s) {
      if (!s.analysis) s.analysis = { method: s.method, five_whys: [], fishbone: {}, causes: [], model_info: '' };
      s.analysis.causes.push({ uid: uid(), title: 'New cause (added by reviewer)', category: 'Method', reasoning: '',
        evidence_status: 'Unverified', evidence_required: [], decision: 'accepted', confirmed: false, contributing_factor: false });
      s.dirty = true;
    },
    patchWhy(s, { payload: { index, patch } }) { Object.assign(s.analysis.five_whys[index], patch); s.dirty = true; },
    patchFishbone(s, { payload: { category, items } }) { s.analysis.fishbone[category] = items; s.dirty = true; },
    patchEvidence(s, { payload: { uid: id, patch } }) {
      Object.assign(s.evidence.find((e) => e.uid === id) || {}, patch); s.dirty = true;
    },
    addEvidence(s, { payload: kind }) {
      s.evidence.push({ uid: uid(), kind, description: '', source_reference: '', linked_cause: '', verification_status: 'Unverified' });
      s.dirty = true;
    },
    removeEvidence(s, { payload }) { s.evidence = s.evidence.filter((e) => e.uid !== payload); s.dirty = true; },
    patchCapa(s, { payload: { uid: id, patch } }) {
      Object.assign(s.capas.find((c) => c.uid === id) || {}, patch); s.dirty = true;
    },
    addCapa(s) {
      s.capas.push({ uid: uid(), action_type: 'corrective', description: '', rationale: '', owner_role: '', due_date: '',
        verification_method: '', status: 'Accepted', ai_generated: false });
      s.dirty = true;
    },
    removeCapa(s, { payload }) { s.capas = s.capas.filter((c) => c.uid !== payload); s.dirty = true; },
  },
  extraReducers: (b) => {
    b.addCase(extractFromSource.fulfilled, (_, { payload: { src, ex } }) => {
      const mk = (kind, list) => list.map((d) => ({ uid: uid(), kind, description: d, source_reference: kind === 'available' ? 'Incident source' : '',
        linked_cause: '', verification_status: 'Unverified' }));
      return {
        ...blankInv(), fields: ex.fields, fieldMeta: ex.field_meta, warnings: [...src.warnings, ...ex.warnings], steps: ex.steps,
        source: { source_type: src.source_type, filename: src.filename, extracted_text: src.text },
        evidence: [...mk('available', ex.evidence_available), ...mk('missing', ex.missing_evidence)], dirty: true,
      };
    });
    b.addCase(runAnalysis.fulfilled, (s, { payload }) => {
      const { steps, ...analysis } = payload;
      s.analysis = analysis; s.steps = steps; s.dirty = true;
    });
    b.addCase(runGaps.fulfilled, (s, { payload }) => {
      const keep = s.evidence.filter((e) => e.verification_status !== 'Unverified');
      const fresh = [...payload.available, ...payload.missing, ...payload.required].map((e) => ({
        uid: e.uid, kind: e.kind, description: e.description,
        source_reference: e.kind === 'available' ? e.source_reference : e.why_needed || '',
        linked_cause: e.linked_cause, verification_status: 'Unverified',
      }));
      s.evidence = [...keep, ...fresh]; s.steps = payload.steps; s.dirty = true;
    });
    b.addCase(runCapa.fulfilled, (s, { payload }) => {
      s.capas = [...s.capas.filter((c) => !(c.ai_generated && c.status === 'Proposed')), ...payload.actions];
      s.steps = payload.steps; s.dirty = true;
    });
    b.addCase(saveInvestigation.fulfilled, (_, { payload }) => ({ ...fromServer(payload) }));
    b.addCase(loadInvestigation.fulfilled, (_, { payload }) => fromServer(payload));
  },
});

// ---------- ui + lists ----------
const uiSlice = createSlice({
  name: 'ui',
  initialState: { view: 'dashboard', busy: {}, error: '', toast: '', tab: 'whys' },
  reducers: {
    go(s, { payload }) { s.view = payload; s.error = ''; },
    setTab(s, { payload }) { s.tab = payload; },
    clearError(s) { s.error = ''; },
    clearToast(s) { s.toast = ''; },
  },
  extraReducers: (b) => {
    b.addCase(extractFromSource.fulfilled, (s) => { s.view = 'workspace'; s.tab = 'whys'; s.toast = 'Form filled from the source. Review each field before running the analysis.'; });
    b.addCase(runAnalysis.fulfilled, (s) => { s.toast = 'RCA draft generated. These are hypotheses to verify, not confirmed causes.'; });
    b.addCase(runGaps.fulfilled, (s) => { s.toast = 'Evidence gaps updated.'; });
    b.addCase(runCapa.fulfilled, (s) => { s.tab = 'capa'; s.toast = 'CAPA proposals added. Each needs your review.'; });
    b.addCase(saveInvestigation.fulfilled, (s, { payload }) => { s.toast = `Saved ${payload.code} as ${payload.status}.`; });
    b.addCase(loadInvestigation.fulfilled, (s) => { s.view = 'workspace'; s.tab = 'whys'; });
    b.addMatcher((a) => a.type.startsWith('job/') && a.type.endsWith('/pending'), (s, a) => {
      s.busy[a.type.split('/')[1]] = true; s.error = '';
    });
    b.addMatcher((a) => a.type.startsWith('job/') && (a.type.endsWith('/fulfilled') || a.type.endsWith('/rejected')), (s, a) => {
      delete s.busy[a.type.split('/')[1]];
      if (a.type.endsWith('/rejected')) s.error = a.error?.message || 'Something went wrong.';
    });
  },
});

const listsSlice = createSlice({
  name: 'lists',
  initialState: { dashboard: null, items: [], capas: [] },
  reducers: {},
  extraReducers: (b) => {
    b.addCase(fetchDashboard.fulfilled, (s, { payload }) => { s.dashboard = payload; });
    b.addCase(fetchList.fulfilled, (s, { payload }) => { s.items = payload; });
    b.addCase(fetchCapas.fulfilled, (s, { payload }) => { s.capas = payload; });
  },
});

export const invActions = invSlice.actions;
export const uiActions = uiSlice.actions;
export const invReducer = invSlice.reducer;
export const uiReducer = uiSlice.reducer;
export const listsReducer = listsSlice.reducer;
