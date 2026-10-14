(() => {
  'use strict';

  // Check only the separate AI service. The main PlantWellness website is already running.
  const AI_BASE_URL = 'https://plantwellness-ai.onrender.com';
  const AI_HEALTH_URL = `${AI_BASE_URL}/health`;
  const READY_KEY = 'plantwellness.aiReadyThisTab';
  const DISMISSED_KEY = 'plantwellness.aiPopupDismissedThisTab';
  const REQUEST_TIMEOUT_MS = 15000;
  const POLL_INTERVAL_MS = 3000;
  const MAX_POLLS = 75; // up to ~3.75 minutes for a Render cold start

  let overlay = null;
  let pollTimer = null;
  let polls = 0;
  let checking = false;
  let checkQueued = false;
  let dismissed = false;
  let wakeTab = null;
  let wakeRequested = false;

  try {
    if (sessionStorage.getItem(READY_KEY) === '1' ||
        sessionStorage.getItem(DISMISSED_KEY) === '1') return;
  } catch (_) { /* Continue without session storage. */ }

  function addStyles() {
    if (document.getElementById('pw-ai-startup-style')) return;
    const style = document.createElement('style');
    style.id = 'pw-ai-startup-style';
    style.textContent = `
      #pw-ai-startup-overlay{position:fixed!important;inset:0!important;z-index:2147483647!important;display:flex!important;align-items:center!important;justify-content:center!important;overflow-y:auto!important;overscroll-behavior:contain;padding:16px!important;background:rgba(10,18,12,.88)!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;isolation:isolate!important}
      #pw-ai-startup-dialog{position:relative!important;display:block!important;width:min(100%,460px)!important;max-height:calc(100vh - 32px)!important;max-height:calc(100dvh - 32px)!important;overflow:auto!important;box-sizing:border-box!important;margin:auto!important;padding:clamp(22px,5vw,32px)!important;border:0!important;outline:0!important;border-radius:18px!important;background:#fff!important;color:#243222!important;box-shadow:0 18px 50px rgba(0,0,0,.24)!important;transform:none!important;filter:none!important}
      #pw-ai-startup-dialog *{box-sizing:border-box!important}
      #pw-ai-startup-dialog h2{margin:0 42px 10px 0!important;color:#2f5e25!important;font-size:clamp(20px,4vw,25px)!important;line-height:1.25!important}
      #pw-ai-startup-dialog p{margin:0 0 16px!important;color:#586356!important;font-size:15px!important;line-height:1.55!important;overflow-wrap:anywhere!important}
      #pw-ai-startup-close{position:absolute!important;top:12px!important;right:12px!important;width:38px!important;height:38px!important;padding:0!important;border:0!important;border-radius:50%!important;background:#f0f3ee!important;color:#344332!important;font-size:25px!important;line-height:1!important;cursor:pointer!important;box-shadow:none!important;outline:none!important}
      #pw-ai-startup-status{min-height:20px!important;margin-bottom:14px!important;color:#5b6558!important;font-size:13px!important}
      #pw-ai-startup-start,#pw-ai-startup-continue{display:block!important;width:100%!important;min-height:46px!important;padding:12px 16px!important;border-radius:11px!important;font:inherit!important;font-size:15px!important;font-weight:700!important;cursor:pointer!important;box-shadow:none!important}
      #pw-ai-startup-start{margin:0 0 10px!important;border:0!important;background:#32651f!important;color:#fff!important}
      #pw-ai-startup-start:disabled{cursor:wait!important;opacity:.75!important}
      #pw-ai-startup-continue{border:1px solid #dce4d8!important;background:#f4f6f2!important;color:#334331!important}
      #pw-ai-startup-close:focus-visible,#pw-ai-startup-start:focus-visible,#pw-ai-startup-continue:focus-visible{outline:2px solid #709a60!important;outline-offset:2px!important}
      @media(max-width:480px){#pw-ai-startup-overlay{padding:12px!important}#pw-ai-startup-dialog{width:100%!important;max-height:calc(100vh - 24px)!important;max-height:calc(100dvh - 24px)!important;padding:22px 18px!important;border-radius:16px!important}#pw-ai-startup-dialog p{font-size:14px!important}}
      @media(prefers-reduced-motion:reduce){#pw-ai-startup-overlay *,#pw-ai-startup-dialog *{animation:none!important;transition:none!important}}
    `;
    document.head.appendChild(style);
  }

  function setStatus(message) {
    const status = overlay && overlay.querySelector('#pw-ai-startup-status');
    if (status) status.textContent = message;
  }

  function stopPolling() {
    if (pollTimer !== null) window.clearInterval(pollTimer);
    pollTimer = null;
  }

  function closePopup({ rememberDismissal = false } = {}) {
    dismissed = true;
    stopPolling();
    if (rememberDismissal) {
      try { sessionStorage.setItem(DISMISSED_KEY, '1'); } catch (_) {}
    }
    if (overlay) overlay.remove();
    overlay = null;
    document.documentElement.style.removeProperty('overflow');
    if (document.body) document.body.style.removeProperty('overflow');
  }

  function showPopup() {
    if (overlay || dismissed || !document.body) return;
    addStyles();
    overlay = document.createElement('div');
    overlay.id = 'pw-ai-startup-overlay';
    overlay.innerHTML = `
      <section id="pw-ai-startup-dialog" role="dialog" aria-modal="true" aria-labelledby="pw-ai-startup-title" aria-describedby="pw-ai-startup-description">
        <button id="pw-ai-startup-close" type="button" aria-label="Close">×</button>
        <div aria-hidden="true" style="font-size:30px;margin-bottom:10px">🌱</div>
        <h2 id="pw-ai-startup-title">AI assistant is starting</h2>
        <p id="pw-ai-startup-description">The PlantWellness AI service may be asleep after inactivity. Start it below; we'll check until it is ready.</p>
        <p id="pw-ai-startup-status" role="status" aria-live="polite">Checking AI service…</p>
        <button id="pw-ai-startup-start" type="button">Start AI assistant</button>
        <button id="pw-ai-startup-continue" type="button">Continue for now</button>
      </section>`;
    document.body.appendChild(overlay);
    document.documentElement.style.setProperty('overflow', 'hidden');
    document.body.style.setProperty('overflow', 'hidden');
    overlay.querySelector('#pw-ai-startup-close').addEventListener('click', () => closePopup({ rememberDismissal: true }));
    overlay.querySelector('#pw-ai-startup-continue').addEventListener('click', () => closePopup({ rememberDismissal: true }));
    overlay.querySelector('#pw-ai-startup-start').addEventListener('click', startAI);
  }

  async function aiIsReady() {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${AI_HEALTH_URL}?_=${Date.now()}`, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal
      });
      if (!response.ok) return false;
      const data = await response.json();
      return data && data.status === 'ok' && data.service === 'plantwellness-ai';
    } catch (_) {
      // A network/CORS/timeout failure is not treated as proof the server is down.
      return false;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function checkAI() {
    if (dismissed) return;
    if (checking) {
      checkQueued = true;
      return;
    }

    checking = true;
    let ready = false;
    try {
      ready = await aiIsReady();
    } finally {
      checking = false;
    }

    if (dismissed) return;
    if (ready) {
      stopPolling();
      try { sessionStorage.setItem(READY_KEY, '1'); } catch (_) {}
      if (wakeTab && !wakeTab.closed) {
        try { wakeTab.close(); } catch (_) {}
      }
      closePopup();
      return;
    }

    if (checkQueued) {
      checkQueued = false;
      checkAI();
      return;
    }

    showPopup();
    if (overlay) {
      setStatus(wakeRequested
        ? 'The AI service is still starting. This page will check automatically…'
        : 'The AI service did not respond yet. You can start it below.');
      const button = overlay.querySelector('#pw-ai-startup-start');
      if (button && button.disabled) {
        button.disabled = false;
        button.textContent = wakeRequested ? 'Check status' : 'Start AI assistant';
      }
    }
  }

  function startAI() {
    if (dismissed) return;
    polls = 0;
    wakeRequested = true;

    const button = overlay && overlay.querySelector('#pw-ai-startup-start');
    if (button) {
      button.disabled = true;
      button.textContent = 'Checking…';
    }
    setStatus('Opening the AI service to wake it up. Render may take a few minutes…');

    // Open/navigate to the wake-up URL only once. Subsequent clicks just check status;
    // they must not keep redirecting the user back to Render.
    if (!wakeTab || wakeTab.closed) {
      wakeTab = window.open(AI_HEALTH_URL, 'plantwellness_ai_wakeup');
    } else {
      try { wakeTab.focus(); } catch (_) {}
    }

    checkAI();
    startPolling();
  }

  function startPolling() {
    stopPolling();
    pollTimer = window.setInterval(async () => {
      if (dismissed) return;
      polls += 1;
      if (polls >= MAX_POLLS) {
        stopPolling();
        if (overlay) {
          setStatus('The AI service is taking longer than expected. Return here and select Check status.');
          const button = overlay.querySelector('#pw-ai-startup-start');
          if (button) {
            button.disabled = false;
            button.textContent = 'Check status';
          }
        }
        return;
      }
      await checkAI();
    }, POLL_INTERVAL_MS);
  }

  function recheckWhenActive() {
    if (document.visibilityState === 'visible' && !dismissed) checkAI();
  }

  window.addEventListener('focus', recheckWhenActive);
  document.addEventListener('visibilitychange', recheckWhenActive);

  // Runs on every page where this script is included; success is remembered for this tab
  // across navigation on the same origin, and a new tab/session checks again.
  checkAI();
})();