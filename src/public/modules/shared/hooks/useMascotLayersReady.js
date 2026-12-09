import { useEffect, useState } from "react";

const loadedUrls = new Set();
const pendingLoads = new Map();

function preloadImage(src) {
  if (!src || loadedUrls.has(src)) return Promise.resolve();
  if (pendingLoads.has(src)) return pendingLoads.get(src);

  const promise = new Promise((resolve) => {
    if (typeof Image === "undefined") {
      loadedUrls.add(src);
      resolve();
      return;
    }

    const img = new Image();
    img.decoding = "async";

    const finish = () => {
      loadedUrls.add(src);
      pendingLoads.delete(src);
      resolve();
    };

    const decodeAndFinish = () => {
      if (typeof img.decode === "function") {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };

    img.onload = decodeAndFinish;
    img.onerror = finish;
    img.src = src;

    if (img.complete && img.naturalWidth > 0) {
      decodeAndFinish();
    }
  });

  pendingLoads.set(src, promise);
  return promise;
}

export function useMascotLayersReady(urls) {
  const [ready, setReady] = useState(() => urls.every((src) => !src || loadedUrls.has(src)));

  useEffect(() => {
    if (urls.every((src) => !src || loadedUrls.has(src))) {
      setReady(true);
      return undefined;
    }

    let cancelled = false;
    Promise.all(urls.map(preloadImage)).then(() => {
      if (!cancelled) setReady(true);
    });

    return () => {
      cancelled = true;
    };
  }, [urls]);

  return ready;
}
