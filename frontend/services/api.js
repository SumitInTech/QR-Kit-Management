/** @typedef {import('axios').AxiosInstance} AxiosInstance */
import axios from 'axios';

/** @type {AxiosInstance} */
const api = axios.create({
  baseURL: '/api',
  timeout: 300000,
});

api.interceptors.response.use(
  r => r,
  err => {
    if (err.code === 'ECONNABORTED' || /timeout/i.test(err.message || '')) {
      return Promise.reject(new Error('Request timed out (large file still processing). Wait 1-2 min, then refresh — validation often completes on the server.'));
    }
    const msg = err.response?.data?.detail || err.response?.data?.message || err.message || 'An unexpected error occurred.';
    return Promise.reject(new Error(typeof msg === 'string' ? msg : JSON.stringify(msg)));
  }
);

// ── Dashboard ─────────────────────────────────────────────────────
export const getDashboardStats = () => api.get('/dashboard/stats').then(r => r.data);

// ── Clients ───────────────────────────────────────────────────────
export const getClients = () => api.get('/clients').then(r => r.data);
export const createClient = (data) => api.post('/clients', data).then(r => r.data);
export const getClient = (id) => api.get(`/clients/${id}`).then(r => r.data);

// ── Jobs ──────────────────────────────────────────────────────────
export const getJobs = (clientId) => api.get('/jobs', { params: { client_id: clientId } }).then(r => r.data);
export const createJob = (data) => api.post('/jobs', data).then(r => r.data);
export const getJob = (id) => api.get(`/jobs/${id}`).then(r => r.data);

// ── Lots ──────────────────────────────────────────────────────────
export const getLots = (jobId) => api.get('/lots', { params: { job_id: jobId } }).then(r => r.data);
export const createLot = (data) => api.post('/lots', data).then(r => r.data);
export const getLot = (id) => api.get(`/lots/${id}`).then(r => r.data);

// ── Kit Types ─────────────────────────────────────────────────────
export const getKitTypes = () => api.get('/kit-types').then(r => r.data);
export const getKitType = (id) => api.get(`/kit-types/${id}`).then(r => r.data);

// ── Components (dynamic engine) ───────────────────────────────────
export const getComponents = () => api.get('/components').then(r => r.data);
export const createComponent = (data) => api.post('/components', data).then(r => r.data);
export const updateComponent = (id, data) => api.patch(`/components/${id}`, data).then(r => r.data);
export const deleteComponent = (id) => api.delete(`/components/${id}`).then(r => r.data);

// ── Uploads ───────────────────────────────────────────────────────
export const uploadFile = (lotId, file, onProgress, componentId) => {
  const form = new FormData();
  form.append('lot_id', lotId);
  if (componentId) form.append('component_id', componentId);
  form.append('file', file);
  return api.post('/uploads', form, {
    headers: { 'Content-Type': 'multipart/form-data' },
    onUploadProgress: onProgress,
  }).then(r => r.data);
};
export const getUploads = (lotId) => api.get('/uploads', { params: { lot_id: lotId } }).then(r => r.data);
export const getUpload = (id) => api.get(`/uploads/${id}`).then(r => r.data);
export const getFileInfo = (id) => api.get(`/uploads/${id}/file-info`).then(r => r.data);
export const previewSheet = (id, sheet, page = 1, pageSize = 50) =>
  api.get(`/uploads/${id}/preview`, { params: { sheet, page, page_size: pageSize } }).then(r => r.data);
export const validateUpload = (id) => api.post(`/uploads/${id}/validate`).then(r => r.data);
export const saveColumnMapping = (id, mapping) => api.put(`/uploads/${id}/columns`, mapping).then(r => r.data);
export const getValidationErrors = (id, filter = 'ALL', page = 1, pageSize = 50, search = '') =>
  api.get(`/uploads/${id}/errors`, { params: { filter, page, page_size: pageSize, search } }).then(r => r.data);
export const exportErrors = (id) => `/api/uploads/${id}/errors/export`;
export const getWorkspaceSummary = (lotId) => api.get('/uploads/workspace-summary', { params: { lot_id: lotId } }).then(r => r.data);
export const validateAll = (lotId) => api.post('/uploads/validate-all', null, { params: { lot_id: lotId } }).then(r => r.data);
export const registerUpload = (id) => api.post(`/uploads/${id}/register`).then(r => r.data);
export const replaceUpload = (id, file, onProgress) => {
  const form = new FormData();
  form.append('file', file);
  return api.post(`/uploads/${id}/replace`, form, { headers: { 'Content-Type': 'multipart/form-data' }, onUploadProgress: onProgress }).then(r => r.data);
};
export const removeUpload = (id) => api.delete(`/uploads/${id}`).then(r => r.data);

// ── Production Runs ───────────────────────────────────────────────
export const getProductionRuns = (status) => api.get('/production-runs', { params: { status } }).then(r => r.data);
export const createProductionRun = (data) => api.post('/production-runs', data).then(r => r.data);
export const getProductionRun = (id) => api.get(`/production-runs/${id}`).then(r => r.data);
export const startProductionRun = (id) => api.post(`/production-runs/${id}/start`).then(r => r.data);

// ── Scans ─────────────────────────────────────────────────────────
export const scanQR = (qrCode, productionRunId) =>
  api.post('/scans', { qr_code: qrCode, production_run_id: productionRunId }).then(r => r.data);

// ── Kits ──────────────────────────────────────────────────────────
export const getKits = (productionRunId, status, page = 1, pageSize = 20) =>
  api.get('/kits', { params: { production_run_id: productionRunId, status, page, page_size: pageSize } }).then(r => r.data);
export const getKit = (id) => api.get(`/kits/${id}`).then(r => r.data);

// ── Master Boxes ──────────────────────────────────────────────────
export const getMasterBoxes = (page = 1, pageSize = 20) =>
  api.get('/master-boxes', { params: { page, page_size: pageSize } }).then(r => r.data);
export const getMasterBox = (id) => api.get(`/master-boxes/${id}`).then(r => r.data);
export const getMasterBoxKits = (id, page = 1, pageSize = 20) =>
  api.get(`/master-boxes/${id}/kits`, { params: { page, page_size: pageSize } }).then(r => r.data);

// ── Traceability ──────────────────────────────────────────────────
export const searchTraceability = (q) => api.get('/traceability', { params: { q } }).then(r => r.data);

// ── Audit Logs ────────────────────────────────────────────────────
export const getAuditLogs = (params) => api.get('/audit-logs', { params }).then(r => r.data);

// ── Reports ───────────────────────────────────────────────────────
export const getQRSummary = () => api.get('/reports/qr-summary').then(r => r.data);
export const getValidationSummary = () => api.get('/reports/validation-summary').then(r => r.data);
export const getProductionSummary = () => api.get('/reports/production-summary').then(r => r.data);
export const getDailyThroughput = (days = 14) => api.get('/reports/daily-throughput', { params: { days } }).then(r => r.data);

// ── Demo Reset ────────────────────────────────────────────────────
export const resetDemo = () => api.post('/demo/reset').then(r => r.data);
