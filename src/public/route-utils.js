

export function routeFromHashValue(hashValue = "") {
  let raw = "";
  try {
    raw = decodeURIComponent(String(hashValue).replace(/^#/, ""));
  } catch {
    raw = String(hashValue).replace(/^#/, "");
  }
  if (!raw || raw === "top") return { page: "home", anchor: "top" };
  if (["collections", "recent"].includes(raw)) return { page: "home", anchor: raw };
  if (raw === "/collections") return { page: "collections" };
  if (raw === "/archive") return { page: "archive" };
  if (raw === "/about") return { page: "about" };
  if (raw === "/music") return { page: "music" };
  if (raw.startsWith("/collection/")) return { page: "collection", id: raw.slice("/collection/".length) };
  return { page: "home", anchor: "top" };
}



export function routeFromHash() {
  return routeFromHashValue(window.location.hash);
}



export function normalizeCollectionRouteId(value) {
  if (value === undefined || value === null) return "";
  try {
    return decodeURIComponent(String(value)).trim().replace(/\/+$/, "");
  } catch {
    return String(value).trim().replace(/\/+$/, "");
  }
}



export function collectionHref(collection) {
  return `#/collection/${encodeURIComponent(collection.id)}`;
}



export function isSameRenderedRoute(currentRoute, nextRoute) {
  return currentRoute.page === nextRoute.page
    && normalizeCollectionRouteId(currentRoute.id) === normalizeCollectionRouteId(nextRoute.id);
}



export function pageTransitionDirection(currentRoute, nextRoute) {
  if (["home", "collections"].includes(currentRoute.page) && nextRoute.page === "collection") return "forward";
  if (currentRoute.page === "collection" && ["home", "collections"].includes(nextRoute.page)) return "back";
  if (currentRoute.page === "home" && nextRoute.page !== "home") return "forward";
  if (currentRoute.page !== "home" && nextRoute.page === "home") return "back";
  return "neutral";
}



let routePositionFrame = null;


let routePositionPreviousBehavior = null;



export function positionRoute(route, behavior = "auto") {
  const root = document.documentElement;
  const body = document.body;

  if (routePositionFrame !== null) {
    window.cancelAnimationFrame(routePositionFrame);
    routePositionFrame = null;
  }

  if (behavior !== "auto") {
    if (route.page === "home" && route.anchor) {
      const target = document.getElementById(route.anchor);
      if (target) {
        target.scrollIntoView({ block: "start", inline: "nearest", behavior });
        return;
      }
    }

    window.scrollTo({ top: 0, left: 0, behavior });
    return;
  }

  if (routePositionPreviousBehavior === null) routePositionPreviousBehavior = root.style.scrollBehavior;
  root.style.scrollBehavior = "auto";

  const applyPosition = () => {
    if (route.page === "home" && route.anchor) {
      const target = document.getElementById(route.anchor);
      if (target) {
        target.scrollIntoView({ block: "start", inline: "nearest", behavior: "auto" });
        return;
      }
    }

    root.scrollTop = 0;
    body.scrollTop = 0;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  };

  applyPosition();
  routePositionFrame = window.requestAnimationFrame(() => {
    applyPosition();
    routePositionFrame = window.requestAnimationFrame(() => {
      applyPosition();
      root.style.scrollBehavior = routePositionPreviousBehavior || "";
      routePositionPreviousBehavior = null;
      routePositionFrame = null;
    });
  });
}




export function smoothScrollToSection(event, targetId) {
  event.preventDefault();
  const target = document.getElementById(targetId);
  if (!target) return;
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  target.scrollIntoView({
    block: "start",
    inline: "nearest",
    behavior: reducedMotion ? "auto" : "smooth",
  });
}
