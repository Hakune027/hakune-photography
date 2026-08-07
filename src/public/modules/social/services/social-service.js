import {
  TURNSTILE_SITE_KEY,
  socialClient,
} from "../../../../shared/services/social-client.js";
import { normalizePhotoSocialSummary } from "../utils/social-model.js";

export { TURNSTILE_SITE_KEY };

export const photoSocialService = Object.freeze({
  async getSummary(photoId, options = {}) {
    return normalizePhotoSocialSummary(await socialClient.getPhotoSocial(photoId, options));
  },

  setLiked(photoId, liked, options = {}) {
    return socialClient.setPhotoLiked(photoId, liked, options);
  },

  getComments(photoId, options = {}) {
    return socialClient.getPhotoComments(photoId, options);
  },

  submitComment(photoId, body, options = {}) {
    return socialClient.submitPhotoComment(photoId, body, options);
  },

  deleteOwnComment(photoId, commentId, options = {}) {
    return socialClient.deleteOwnPhotoComment(photoId, commentId, options);
  },
});
