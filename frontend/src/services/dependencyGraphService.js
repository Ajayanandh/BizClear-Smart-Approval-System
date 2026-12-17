import apiClient from '../api/api';

export const dependencyGraphService = {
  /**
   * Get the approval dependency graph (nodes + edges) for a business.
   */
  async getGraph(businessId) {
    return await apiClient.get(`/api/dependency-graph/${businessId}`);
  },
};
