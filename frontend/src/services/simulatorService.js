import apiClient from '../api/api';

export const simulatorService = {
  /**
   * Run a "What If?" business change simulation.
   * Returns a compliance diff — does NOT modify real data.
   */
  async runSimulation(businessId, proposedChanges) {
    return await apiClient.post(`/api/simulator/${businessId}`, proposedChanges);
  },

  /**
   * Get the current business profile and list of simulatable fields.
   */
  async getSimulatableFields(businessId) {
    return await apiClient.get(`/api/simulator/${businessId}/fields`);
  },
};
