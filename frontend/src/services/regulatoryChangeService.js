import apiClient from '../api/api';

export const regulatoryChangeService = {
  /** List all regulatory changes with optional filters */
  async listChanges({ sector, authority, severity, activeOnly = true } = {}) {
    const params = new URLSearchParams();
    if (sector) params.append('sector', sector);
    if (authority) params.append('authority', authority);
    if (severity) params.append('severity', severity);
    params.append('active_only', String(activeOnly));
    return await apiClient.get(`/api/regulatory-changes?${params.toString()}`);
  },

  /** Get regulatory changes that affect a specific business */
  async getImpactForBusiness(businessId) {
    return await apiClient.get(`/api/regulatory-changes/impact/${businessId}`);
  },

  /** Get a single regulatory change by ID */
  async getChange(changeId) {
    return await apiClient.get(`/api/regulatory-changes/${changeId}`);
  },

  /** Create a new regulatory change (officer/admin only) */
  async createChange(data) {
    return await apiClient.post('/api/regulatory-changes', data);
  },

  /** Deactivate a regulatory change (officer/admin only) */
  async deactivateChange(changeId) {
    return await apiClient.delete(`/api/regulatory-changes/${changeId}`);
  },
};
