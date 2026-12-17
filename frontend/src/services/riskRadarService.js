import apiClient from '../api/api';

export const riskRadarService = {
  /** Get full risk radar analysis for a business (re-runs analyzer by default) */
  async getRisks(businessId, refresh = true) {
    return await apiClient.get(`/api/risk-radar/${businessId}?refresh=${refresh}`);
  },

  /** Lightweight risk count summary for dashboard widgets */
  async getRiskSummary(businessId) {
    return await apiClient.get(`/api/risk-radar/${businessId}/summary`);
  },

  /** Force re-analysis of risks */
  async refreshRisks(businessId) {
    return await apiClient.post(`/api/risk-radar/${businessId}/refresh`);
  },

  /** Acknowledge a risk item */
  async acknowledgeRisk(businessId, riskId, resolutionNote = '') {
    return await apiClient.post(`/api/risk-radar/${businessId}/risks/${riskId}/acknowledge`, {
      resolution_note: resolutionNote,
    });
  },

  /** Resolve a risk item */
  async resolveRisk(businessId, riskId, resolutionNote = '') {
    return await apiClient.post(`/api/risk-radar/${businessId}/risks/${riskId}/resolve`, {
      resolution_note: resolutionNote,
    });
  },
};
