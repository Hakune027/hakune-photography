async function responseError(response, fallbackMessage) {
  let details = "";
  try {
    details = (await response.text()).trim();
  } catch {
    details = "";
  }

  const error = new Error(details || fallbackMessage || `Studio 请求失败（${response.status}）`);
  error.status = response.status;
  return error;
}

async function requestStudioJson(path, {
  method = "GET",
  body,
  signal,
  cache,
  fallbackMessage,
} = {}) {
  const response = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache,
  });

  if (!response.ok) throw await responseError(response, fallbackMessage);
  return response.json();
}

export function loadStudioContent(options = {}) {
  return requestStudioJson("/__studio/content", options);
}

export function saveStudioContent(content, options = {}) {
  return requestStudioJson("/__studio/content", {
    ...options,
    method: "PUT",
    body: content,
  });
}

export function uploadStudioPhoto(payload, options = {}) {
  return requestStudioJson("/__studio/upload", {
    ...options,
    method: "POST",
    body: payload,
  });
}

export function uploadStudioAudio(payload, options = {}) {
  return requestStudioJson("/__studio/audio", { ...options, method: "POST", body: payload });
}

export function discardStudioUploads(ids, options = {}) {
  return requestStudioJson("/__studio/uploads", {
    ...options,
    method: "DELETE",
    body: { ids },
  });
}
