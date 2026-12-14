// Background tabs may stop rendering frames. Verify that the media clock
// actually advances, even if play() resolved and "playing" already fired.
const STALL_MS = 2000;
const MEDIA_EVENTS = ["progress", "timeupdate", "waiting", "stalled", "seeking", "seeked", "canplay", "playing", "pause"];

function hasAudioAhead(audio, time) {
  if (audio.readyState >= 3) return true;
  // Some stalled players have decoded the current frame and buffered more
  // data but never emit canplay. Ignore ranges elsewhere in the track.
  if (audio.readyState < 2) return false;
  for (let i = 0; i < audio.buffered.length; i++) {
    if (audio.buffered.start(i) <= time && audio.buffered.end(i) >= time + 1) return true;
  }
  return false;
}

export function createPlaybackStartGuard(audio, { canRecover, restart, onFailure }) {
  let active = false;
  let retried = false;
  let timer = null;
  let position;
  let deadline;

  function clearCheck() {
    clearTimeout(timer);
    timer = null;
  }

  function stop() {
    if (!active) return;
    active = false;
    clearCheck();
    for (const event of MEDIA_EVENTS) audio.removeEventListener(event, update);
  }

  function update() {
    if (!active) return;
    const time = audio.currentTime;
    if (!canRecover() || audio.paused || audio.ended || audio.error || time >= 1) {
      stop();
      return;
    }
    if (audio.seeking || !hasAudioAhead(audio, time)) {
      // Wait for seeked/canplay. Network buffering isn't a stuck media clock.
      clearCheck();
      return;
    }
    if (timer === null || time !== position) {
      position = time;
      deadline = Date.now() + STALL_MS;
    }
    // A visibility change can arrive before a throttled background timer.
    clearCheck();
    const remaining = deadline - Date.now();
    if (remaining > 0) {
      timer = setTimeout(update, remaining);
      return;
    }
    if (retried) {
      stop();
      onFailure();
      return;
    }
    retried = true;
    restart();
    update();
  }

  function start() {
    if (active || audio.currentTime >= 1) return;
    active = true;
    retried = false;
    for (const event of MEDIA_EVENTS) audio.addEventListener(event, update);
    update();
  }

  return { start, update, stop };
}
