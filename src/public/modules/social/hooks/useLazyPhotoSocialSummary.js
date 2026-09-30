import { useCallback, useEffect, useRef, useState } from "react";
import { photoSocialService } from "../services/social-service.js";
import { optimisticLikeSummary } from "../utils/social-model.js";

export function useLazyPhotoSocialSummary(photoId) {
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const targetRef = useRef(null);
  const loadPromiseRef = useRef(null);

  useEffect(() => {
    loadPromiseRef.current = null;
    setSummary(null);
    setLoading(false);
    setLikeBusy(false);
  }, [photoId]);

  const loadSummary = useCallback(async () => {
    if (summary) return summary;
    if (loadPromiseRef.current) return loadPromiseRef.current;

    setLoading(true);
    loadPromiseRef.current = photoSocialService.getSummary(photoId)
      .then((result) => {
        setSummary(result);
        return result;
      })
      .catch(() => null)
      .finally(() => {
        loadPromiseRef.current = null;
        setLoading(false);
      });
    return loadPromiseRef.current;
  }, [photoId, summary]);

  useEffect(() => {
    if (summary) return undefined;
    const element = targetRef.current;
    if (!element) return undefined;

    if (!("IntersectionObserver" in window)) {
      void loadSummary();
      return undefined;
    }

    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void loadSummary();
    }, {
      rootMargin: "300px 0px",
      threshold: 0,
    });

    observer.observe(element);
    return () => observer.disconnect();
  }, [loadSummary, summary]);

  const toggleLike = useCallback(async () => {
    if (likeBusy) return;
    const current = summary || await loadSummary();
    if (!current) return;

    const optimistic = optimisticLikeSummary(current);
    const nextLiked = optimistic.liked;
    setLikeBusy(true);
    setSummary(optimistic);

    try {
      const result = await photoSocialService.setLiked(photoId, nextLiked);
      setSummary((latest) => ({
        ...(latest || current),
        liked: Boolean(result.liked),
        likeCount: Number(result.likeCount) || 0,
      }));
    } catch {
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
