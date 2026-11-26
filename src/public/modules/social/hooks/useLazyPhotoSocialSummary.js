import { useCallback, useEffect, useRef, useState } from "react";
import { photoSocialService } from "../services/social-service.js";
import { optimisticLikeSummary } from "../utils/social-model.js";

const summaryCache = new Map();
const inflightRequests = new Map();
let sharedSocialObserver = null;
const socialObserverCallbacks = new WeakMap();

function observeSocialVisibility(element, onVisible) {
  if (!("IntersectionObserver" in window)) {
    onVisible();
    return () => {};
  }
  if (!sharedSocialObserver) {
    sharedSocialObserver = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const callback = socialObserverCallbacks.get(entry.target);
        socialObserverCallbacks.delete(entry.target);
        sharedSocialObserver?.unobserve(entry.target);
        callback?.();
      }
    }, {
      rootMargin: "300px 0px",
      threshold: 0,
    });
  }
  socialObserverCallbacks.set(element, onVisible);
  sharedSocialObserver.observe(element);
  return () => {
    socialObserverCallbacks.delete(element);
    sharedSocialObserver?.unobserve(element);
  };
}

export function useLazyPhotoSocialSummary(photoId) {
  const [summary, setSummary] = useState(() => summaryCache.get(photoId) || null);
  const [loading, setLoading] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const targetRef = useRef(null);

  useEffect(() => {
    setSummary(summaryCache.get(photoId) || null);
    setLoading(false);
    setLikeBusy(false);
  }, [photoId]);

  const loadSummary = useCallback(async () => {
    const cached = summaryCache.get(photoId);
    if (cached) {
      setSummary(cached);
      return cached;
    }
    const inflight = inflightRequests.get(photoId);
    if (inflight) {
      const result = await inflight;
      if (result) setSummary(result);
      return result;
    }

    setLoading(true);
    const request = photoSocialService.getSummary(photoId)
      .then((result) => {
        if (result) summaryCache.set(photoId, result);
        return result;
      })
      .catch(() => null)
      .finally(() => {
        inflightRequests.delete(photoId);
      });
    inflightRequests.set(photoId, request);

    const result = await request;
    if (result) setSummary(result);
    setLoading(false);
    return result;
  }, [photoId]);

  useEffect(() => {
    if (summary) return undefined;
    const element = targetRef.current;
    if (!element) return undefined;

    return observeSocialVisibility(element, () => {
      void loadSummary();
    });
  }, [loadSummary, summary]);

  const toggleLike = useCallback(async () => {
    if (likeBusy) return;
    const current = summary || await loadSummary();
    if (!current) return;

    const optimistic = optimisticLikeSummary(current);
    const nextLiked = optimistic.liked;
    setLikeBusy(true);
    setSummary(optimistic);
    summaryCache.set(photoId, optimistic);

    try {
      const result = await photoSocialService.setLiked(photoId, nextLiked);
      const nextSummary = {
        ...current,
        liked: Boolean(result.liked),
        likeCount: Number(result.likeCount) || 0,
      };
      summaryCache.set(photoId, nextSummary);
      setSummary(nextSummary);
    } catch {
      summaryCache.set(photoId, current);
      setSummary(current);
    } finally {
      setLikeBusy(false);
    }
  }, [likeBusy, loadSummary, photoId, summary]);

  return {
    targetRef,
    summary,
    loading,
    likeBusy,
    loadSummary,
    toggleLike,
  };
}
