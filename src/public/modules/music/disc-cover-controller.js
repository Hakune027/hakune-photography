const XLINK_NS = "http://www.w3.org/1999/xlink";

export function createDiscCoverController({
  labelCoverGroup,
  labelCoverImg,
  labelDefaultTypo,
  createImage = () => new Image(),
}) {
  let requestId = 0;
  let loadedSrc = "";
  let pendingSrc = "";
  let pendingLoader = null;
  let disposed = false;

  function detachLoader() {
    if (!pendingLoader) return;
    pendingLoader.onload = null;
    pendingLoader.onerror = null;
    pendingLoader = null;
  }

  function clearCover() {
    loadedSrc = "";
    labelCoverImg.removeAttribute("href");
    labelCoverImg.removeAttributeNS?.(XLINK_NS, "href");
    labelCoverImg.removeAttribute("xlink:href");
    labelCoverGroup.style.display = "none";
    labelDefaultTypo.style.display = "";
  }

  function showCover(src) {
    loadedSrc = src;
    labelCoverImg.setAttribute("href", src);
    labelCoverImg.setAttributeNS?.(XLINK_NS, "xlink:href", src);
    labelCoverGroup.style.display = "";
    labelDefaultTypo.style.display = "none";
  }

  function update(src) {
    if (disposed) return;
    const nextSrc = typeof src === "string" ? src : "";
    if (!nextSrc) {
      requestId += 1;
      pendingSrc = "";
      detachLoader();
      clearCover();
      return;
    }
    if (nextSrc === loadedSrc) {
      labelCoverGroup.style.display = "";
      labelDefaultTypo.style.display = "none";
      return;
    }
    if (nextSrc === pendingSrc) {
      labelCoverGroup.style.display = "none";
      labelDefaultTypo.style.display = "";
      return;
    }

    requestId += 1;
    const currentRequest = requestId;
    detachLoader();
    clearCover();
    pendingSrc = nextSrc;

    const loader = createImage();
    pendingLoader = loader;

    const finishSuccess = () => {
      if (disposed || currentRequest !== requestId) return;
      detachLoader();
      pendingSrc = "";
      showCover(nextSrc);
    };

    const finishError = () => {
      if (disposed || currentRequest !== requestId) return;
      detachLoader();
      pendingSrc = "";
      clearCover();
    };

    loader.onload = finishSuccess;
    loader.onerror = finishError;
    loader.src = nextSrc;

    if (loader.complete && loader.naturalWidth > 0) {
      finishSuccess();
    }
  }

  function dispose() {
    disposed = true;
    requestId += 1;
    pendingSrc = "";
    detachLoader();
  }

  return { update, dispose };
}
