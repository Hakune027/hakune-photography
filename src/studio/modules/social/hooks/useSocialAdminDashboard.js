import { useEffect, useMemo, useState } from "react";
import {
  SOCIAL_ADMIN_API_STORAGE_KEY,
  SOCIAL_ADMIN_TOKEN_STORAGE_KEY,
  readSessionValue,
  readStoredValue,
  writeSessionValue,
  writeStoredValue,
} from "../../../../shared/preferences.js";
import {
  SOCIAL_API_BASE,
  createSocialAdminService,
} from "../services/social-admin-service.js";
import {
  EMPTY_COMMENT_COUNTS,
  EMPTY_LIKE_STATS,
  normalizeCommentCounts,
  normalizeLikeStats,
} from "../utils/social-admin-model.js";

export function useSocialAdminDashboard({ draft, ui }) {
  const [apiBase, setApiBase] = useState(() => readStoredValue(SOCIAL_ADMIN_API_STORAGE_KEY, SOCIAL_API_BASE));
  const [adminToken, setAdminToken] = useState(() => readSessionValue(SOCIAL_ADMIN_TOKEN_STORAGE_KEY, ""));
  const [status, setStatus] = useState("approved");
  const [query, setQuery] = useState("");
  const [comments, setComments] = useState([]);
  const [counts, setCounts] = useState(EMPTY_COMMENT_COUNTS);
  const [likeStats, setLikeStats] = useState(EMPTY_LIKE_STATS);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [connected, setConnected] = useState(false);

  const photoMap = useMemo(() => new Map((draft.photos || []).map((photo) => [photo.id, photo])), [draft.photos]);
  const service = useMemo(() => createSocialAdminService({ apiBase, adminToken }), [apiBase, adminToken]);
  const maximumLikeCount = Math.max(1, Number(likeStats.topPhotos?.[0]?.likeCount || 0));

  const loadDashboard = async () => {
    if (!adminToken.trim()) {
      setError(ui("请输入 Worker 管理密钥。", "Worker の管理キーを入力してください。"));
      return;
    }

    setLoading(true);
    setError("");
    try {
      const result = await service.loadDashboard({ status, query, limit: 12 });
      setComments(result.comments.comments || []);
      setCounts(normalizeCommentCounts(result.comments.counts));
      setLikeStats(normalizeLikeStats(result.stats));
      setConnected(true);
      writeStoredValue(SOCIAL_ADMIN_API_STORAGE_KEY, apiBase);
      writeSessionValue(SOCIAL_ADMIN_TOKEN_STORAGE_KEY, adminToken.trim());
    } catch (loadError) {
      setConnected(false);
      setError(loadError.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (connected) void loadDashboard();
  }, [status]);

  const changeStatus = async (commentId, nextStatus) => {
    setError("");
    try {
      await service.updateComment(commentId, nextStatus);
      await loadDashboard();
    } catch (updateError) {
      setError(updateError.message);
    }
  };

  const removeComment = async (commentId) => {
    if (!window.confirm(ui("确定永久删除这条评论吗？", "このコメントを完全に削除しますか？"))) return;
    setError("");
    try {
      await service.deleteComment(commentId);
      await loadDashboard();
    } catch (deleteError) {
      setError(deleteError.message);
    }
  };

  return {
    apiBase,
    setApiBase,
    adminToken,
    setAdminToken,
    status,
    setStatus,
    query,
    setQuery,
    comments,
    counts,
    likeStats,
    loading,
    error,
    connected,
    photoMap,
    maximumLikeCount,
    loadDashboard,
    changeStatus,
    removeComment,
  };
}
