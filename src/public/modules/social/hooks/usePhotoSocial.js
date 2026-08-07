import { useCallback, useEffect, useState } from "react";
import {
  COMMENT_NICKNAME_STORAGE_KEY,
  readStoredValue,
  removeStoredValue,
  writeStoredValue,
} from "../../../../shared/preferences.js";
import { photoSocialService, TURNSTILE_SITE_KEY } from "../services/social-service.js";
import {
  EMPTY_PHOTO_SOCIAL_SUMMARY,
  normalizePhotoSocialSummary,
  resolvedCommentCount,
} from "../utils/social-model.js";

function connectionError(language) {
  return language === "zh" ? "互动服务暂时无法连接" : "リアクションサービスに接続できません";
}

export function usePhotoSocial({ photoId, language, commentsOpen }) {
  const [summary, setSummary] = useState(EMPTY_PHOTO_SOCIAL_SUMMARY);
  const [comments, setComments] = useState([]);
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [loadingComments, setLoadingComments] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [nickname, setNickname] = useState(() => readStoredValue(COMMENT_NICKNAME_STORAGE_KEY, ""));
  const [commentText, setCommentText] = useState("");
  const [commentBusy, setCommentBusy] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState("");
  const [turnstileToken, setTurnstileToken] = useState("");
  const [turnstileResetKey, setTurnstileResetKey] = useState(0);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoadingSummary(true);
    setError("");
    setNotice("");

    photoSocialService.getSummary(photoId, { signal: controller.signal })
      .then((result) => {
        if (active) setSummary(result);
      })
      .catch((requestError) => {
        if (active && requestError.name !== "AbortError") setError(connectionError(language));
      })
      .finally(() => {
        if (active) setLoadingSummary(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [photoId, language]);

  useEffect(() => {
    setComments([]);
    setCommentText("");
    setDeletingCommentId("");
    setTurnstileToken("");
    setTurnstileResetKey((value) => value + 1);
    setNotice("");
    setError("");
  }, [photoId]);

  useEffect(() => {
    if (!commentsOpen) return undefined;
    const controller = new AbortController();
    let active = true;
    setLoadingComments(true);

    photoSocialService.getComments(photoId, { signal: controller.signal })
      .then((result) => {
        if (active) setComments(result.comments || []);
      })
      .catch((requestError) => {
        if (active && requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (active) setLoadingComments(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [commentsOpen, photoId]);

  const toggleLike = useCallback(async () => {
    if (likeBusy) return;
    const current = summary;
    const nextLiked = !current.liked;
    setLikeBusy(true);
    setError("");
    setSummary({
      ...current,
      liked: nextLiked,
      likeCount: Math.max(0, current.likeCount + (nextLiked ? 1 : -1)),
    });

    try {
      const result = await photoSocialService.setLiked(photoId, nextLiked);
      setSummary((latest) => ({
        ...latest,
        ...normalizePhotoSocialSummary({ ...latest, ...result }),
      }));
    } catch (requestError) {
      setSummary(current);
      setError(requestError.message);
    } finally {
      setLikeBusy(false);
    }
  }, [likeBusy, photoId, summary]);

  const deleteOwnComment = useCallback(async (comment) => {
    if (!comment?.owned || deletingCommentId) return;
    const confirmed = window.confirm(language === "zh"
      ? "确定删除这条评论吗？删除后无法恢复。"
      : "このコメントを削除しますか？削除後は元に戻せません。");
    if (!confirmed) return;

    setDeletingCommentId(comment.id);
    setError("");
    setNotice("");
    try {
      const result = await photoSocialService.deleteOwnComment(photoId, comment.id);
      setComments((current) => current.filter((item) => item.id !== comment.id));
      setSummary((current) => ({
        ...current,
        commentCount: resolvedCommentCount(result.commentCount, current.commentCount - 1),
      }));
      setNotice(language === "zh" ? "评论已删除。" : "コメントを削除しました。");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setDeletingCommentId("");
    }
  }, [deletingCommentId, language, photoId]);

  const submitComment = useCallback(async (event) => {
    event.preventDefault();
    if (commentBusy) return;
    const cleanNickname = nickname.trim();
    const cleanContent = commentText.trim();

    if (cleanNickname.length > 24) {
      setError(language === "zh" ? "昵称最多 24 个字符。" : "名前は24文字以内で入力してください。");
      return;
    }
    if (cleanContent.length < 2 || cleanContent.length > 500) {
      setError(language === "zh" ? "评论需要 2～500 个字符。" : "コメントは2～500文字で入力してください。");
      return;
    }
    if (TURNSTILE_SITE_KEY && !turnstileToken) {
      setError(language === "zh" ? "请先完成人机验证。" : "先に認証を完了してください。");
      return;
    }

    setCommentBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await photoSocialService.submitComment(photoId, {
        nickname: cleanNickname,
        content: cleanContent,
        turnstileToken,
      });
      if (cleanNickname) writeStoredValue(COMMENT_NICKNAME_STORAGE_KEY, cleanNickname);
      else removeStoredValue(COMMENT_NICKNAME_STORAGE_KEY);
      setCommentText("");
      setTurnstileToken("");
      setTurnstileResetKey((value) => value + 1);

      if (result.status === "approved") {
        const commentsResult = await photoSocialService.getComments(photoId);
        setComments(commentsResult.comments || []);
        setSummary((current) => ({
          ...current,
          commentCount: resolvedCommentCount(commentsResult.commentCount, current.commentCount + 1),
        }));
        setNotice(language === "zh" ? "评论已发布。" : "コメントを公開しました。");
      } else {
        setNotice(language === "zh" ? "评论已提交，审核后会公开。" : "コメントを送信しました。審査後に公開されます。");
      }
    } catch (requestError) {
      setError(requestError.message);
      setTurnstileToken("");
      setTurnstileResetKey((value) => value + 1);
    } finally {
      setCommentBusy(false);
    }
  }, [commentBusy, commentText, language, nickname, photoId, turnstileToken]);

  return {
    summary,
    comments,
    loadingSummary,
    loadingComments,
    likeBusy,
    deletingCommentId,
    nickname,
    setNickname,
    commentText,
    setCommentText,
    commentBusy,
    turnstileToken,
    setTurnstileToken,
    turnstileResetKey,
    notice,
    error,
    toggleLike,
    deleteOwnComment,
    submitComment,
  };
}
