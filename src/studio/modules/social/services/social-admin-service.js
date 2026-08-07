import {
  SOCIAL_API_BASE,
  createSocialClient,
} from "../../../../shared/services/social-client.js";

export { SOCIAL_API_BASE };

export function createSocialAdminService({ apiBase, adminToken }) {
  const client = createSocialClient({
    apiBase,
    adminToken: String(adminToken || "").trim(),
  });

  return Object.freeze({
    loadDashboard({ status, query, limit = 12 }) {
      return Promise.all([
        client.getAdminComments({ status, query }),
        client.getAdminSocialStats({ limit }),
      ]).then(([comments, stats]) => ({ comments, stats }));
    },
    updateComment(commentId, status) {
      return client.updateAdminComment(commentId, status);
    },
    deleteComment(commentId) {
      return client.deleteAdminComment(commentId);
    },
  });
}
