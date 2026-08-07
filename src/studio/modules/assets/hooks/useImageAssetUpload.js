import { useCallback, useRef, useState } from "react";
import { imageAssetDataUrl } from "../../../lib/media/index.js";

export function useImageAssetUpload({
  onChange,
  maxSide,
  outputType,
  quality,
  square,
  onError,
}) {
  const inputRef = useRef(null);
  const [processing, setProcessing] = useState(false);

  const resetInput = useCallback(() => {
    if (inputRef.current) inputRef.current.value = "";
  }, []);

  const processFile = useCallback(async (file) => {
    if (!file || !file.type.startsWith("image/") || processing) return;
    setProcessing(true);
    try {
      const dataUrl = await imageAssetDataUrl(file, {
        maxSide,
        outputType,
        quality,
        square,
      });
      onChange(dataUrl);
    } catch (error) {
      onError?.(error);
    } finally {
      setProcessing(false);
      resetInput();
    }
  }, [maxSide, onChange, onError, outputType, processing, quality, resetInput, square]);

  const remove = useCallback(() => {
    if (!processing) onChange("");
  }, [onChange, processing]);

  return {
    inputRef,
    processing,
    processFile,
    remove,
  };
}
