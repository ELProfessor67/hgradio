/*
  Keeps the radio silent while the listener is on a call with the DJ.

  Pausing every <audio> once when the call opens is not enough: the live stream
  keeps attaching NEW audio elements (song quality switches, the latency flush
  that re-subscribes the song track on slow networks, the DJ reconnecting), and
  LiveKit's track.attach() always sets autoplay = true on them. Auto DJ and the
  socket's song-change handler also call play(). Any of those restarts the
  radio under the call, and the caller hears it twice: echo.

  So while a call is open, any audio/video element that starts playing on this
  page is muted and paused at once, before its own play handlers run (so the
  player does not flip back to "playing"). The hold ends when the call window
  closes or comes back to this site, or when the listener presses Play.
*/

let holding = false;
let popup = null;
let watchTimer = null;
const mutedByHold = new Set();

const onPlayCapture = (e) => {
    if (!holding) return;
    const el = e.target;
    if (!(el instanceof HTMLMediaElement)) return;
    if (!el.muted) {
        el.muted = true;
        mutedByHold.add(el);
    }
    try { el.pause(); } catch { /* element gone */ }
    // Keep the element's own 'play' listeners (which set isPlay true) from running
    e.stopImmediatePropagation();
};

const pauseAll = () => {
    document.querySelectorAll('audio, video').forEach((el) => {
        if (!el.paused) {
            try { el.pause(); } catch { /* element gone */ }
        }
    });
};

const watchPopup = () => {
    if (!popup) return;
    if (popup.closed) return endCallHold();
    try {
        // Cross-origin while on the DJ panel (throws); readable again once the
        // call page sends the listener back to this site after the call.
        if (popup.location.origin === window.location.origin) endCallHold();
    } catch { /* still on the call page */ }
};

export function isCallHold() {
    return holding;
}

// `callWindow` is what window.open returned for the call page (may be null)
export function startCallHold(callWindow) {
    if (typeof document === 'undefined') return;
    holding = true;
    popup = callWindow || null;
    document.addEventListener('play', onPlayCapture, true);
    pauseAll();
    clearInterval(watchTimer);
    if (popup) watchTimer = setInterval(watchPopup, 1000);
}

// The radio stays off afterwards; the listener presses Play to come back.
export function endCallHold() {
    if (!holding) return;
    holding = false;
    popup = null;
    clearInterval(watchTimer);
    watchTimer = null;
    document.removeEventListener('play', onPlayCapture, true);
    mutedByHold.forEach((el) => { el.muted = false; });
    mutedByHold.clear();
}
