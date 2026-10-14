(() => {
  'use strict';

  // PlantWellness is served by this same Render service. Do not check the
  // separate AI service here: it is not needed to decide whether this site is online.
  const HEALTH_URL = `${window.location.origin}/health`;
  const SITE_URL = `${window.location.origin}/`;
  const SESSION_KEY = 'plantwellness.mainServerReady';
  const CHECK_INTERVAL_MS = 3000;
  const MAX_CHECKS = 40;
  const REQUEST_TIMEOUT_MS = 8000;

  let overlay = null;
  let timer = null;
  let checks = 0;
  let checking = false;
  let dismissed = false;
  let wakeTab = null;

  try {
    if (sessionStorage.getItem(SESSION_KEY) === '1') return;
  } catch (_) { /* Continue if storage is blocked. */ }

  function addStyles() {
    if (document.getElementById('pw-main-server-popup-style')) return;
    const style = document.createElement('style');
    style.id = 'pw-main-server-popup-style';
    style.textContent = `
      #pw-main-server-overlay{position:fixed!important;inset:0!important;z-index:2147483647!important;display:flex;align-items:center;justify-content:center;overflow-y:auto;overscroll-behavior:contain;padding:16px;background:rgba(10,18,12,.82);font-family:Arial,Helvetica,sans-serif;isolation:isolate;}
      #pw-main-server-dialog{position:relative;display:block;width:min(100%,440px);max-height:calc(100vh - 32px);max-height:calc(100dvh - 32px);overflow:auto;box-sizing:border-box;margin:auto;padding:clamp(22px,5vw,32px);border:0!important;outline:0!important;border-radius:18px;background:#fff;color:#243222;box-shadow:0 18px 50px rgba(0,0,0,.22);transform:none!important;}
      #pw-main-server-dialog *{box-sizing:border-box;}
      #pw-main-server-dialog h2{margin:0 38px 10px 0;color:#2f5e25;font-size:clamp(20px,4vw,25px);line-height:1.25;}
      #pw-main-server-dialog p{margin:0 0 18px;color:#586356;font-size:15px;line-height:1.55;overflow-wrap:anywhere;}
      #pw-main-server-close{position:absolute;top:12px;right:12px;width:38px;height:38px;border:0;border-radius:50%;background:#f0f3ee;color:#344332;font-size:25px;line-height:1;cursor:pointer;box-shadow:none;outline:none;}
      #pw-main-server-close:focus,#pw-main-server-close:focus-visible,#pw-main-server-start:focus,#pw-main-server-start:focus-visible{outline:2px solid #709a60;outline-offset:2px;box-shadow:none;}
      #pw-main-server-start{display:block;width:100%;min-height:48px;margin:0 0 10px;padding:13px 16px;border:0;border-radius:11px;background:#32651f;color:#fff;font:inherit;font-size:15px;font-weight:700;cursor:pointer;box-shadow:none;}
      #pw-main-server-start:disabled{cursor:wait;opacity:.75;}
      #pw-main-server-continue{display:block;width:100%;min-height:44px;padding:11px 16px;border:1px solid #dce4d8;border-radius:11px;background:#f4f6f2;color:#334331;font:inherit;font-size:14px;font-weight:600;cursor:pointer;box-shadow:none;}
      #pw-main-server-status{min-height:20px;margin:0 0 14px!important;color:#5b6558;font-size:13px!important;}
      @media(max-width:480px){#pw-main-server-overlay{align-items:center;padding:12px;}#pw-main-server-dialog{width:100%;max-height:calc(100vh - 24px);max-height:calc(100dvh - 24px);padding:22px 18px;border-radius:16px;}#pw-main-server-dialog p{font-size:14px;}}
      @media(prefers-reduced-motion:reduce){#pw-main-server-overlay *,#pw-main-server-dialog *{animation:none!important;transition:none!important;}}
    `;
    document.head.appendChild(style);
  }

  function stopPolling() {
    if (timer !== null) window.clearInterval(timer);
    timer = null;
  }

  function closePopup() {
    dismissed = true;
    stopPolling();
    if (overlay) overlay.remove();
    overlay = null;
    document.documentElement.style.removeProperty('overflow');
    document.body.style.removeProperty('overflow');
  }

  function showPopup() {
    if (overlay || dismissed) return;
    addStyles();
    overlay = document.createElement('div');
    overlay.id = 'pw-main-server-overlay';
    overlay.innerHTML = `
      <section id="pw-main-server-dialog" role="dialog" aria-modal="true" aria-labelledby="pw-main-server-title" aria-describedby="pw-main-server-description">
        <button id="pw-main-server-close" type="button" aria-label="Close">×</button>
        <div aria-hidden="true" style="font-size:30px;margin-bottom:10px">🌱</div>
        <h2 id="pw-main-server-title">PlantWellness may still be starting</h2>
        <p id="pw-main-server-description">The website server may need a moment to wake up. Select the button below and we'll check again automatically.</p>
        <p id="pw-main-server-status" role="status" aria-live="polite">Waiting to confirm the server status…</p>
        <button id="pw-main-server-start" type="button">Start website server</button>
        <button id="pw-main-server-continue" type="button">Continue for now</button>
      </section>`;
    document.body.appendChild(overlay);
    // Opaque overlay and no backdrop-filter prevent background stacking/focus artifacts.
    document.documentElement.style.setProperty('overflow', 'hidden');
    document.body.style.setProperty('overflow', 'hidden');
    overlay.querySelector('#pw-main-server-close').addEventListener('click', closePopup);
    overlay.querySelector('#pw-main-server-continue').addEventListener('click', closePopup);
    overlay.querySelector('#pw-main-server-start').addEventListener('click', startServer);
    overlay.addEventListener('click', event => { if (event.target === overlay) closePopup(); });
  }

  async function isServerReady() {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${HEALTH_URL}?_=${Date.now()}`, {
        method: 'GET', cache: 'no-store', credentials: 'same-origin', signal: controller.signal,
        headers: { Accept: 'application/json' }
      });
      // This endpoint is on the same origin; a successful HTTP response is the
      // signal we need. Do not depend on a particular JSON field or response body.
      return response.ok;
    } catch (_) {
      return false;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  async function checkStatus() {
    if (checking || dismissed) return;
    checking = true;
    const ready = await isServerReady();
    checking = false;
    if (dismissed) return;

    if (ready) {
      try { sessionStorage.setItem(SESSION_KEY, '1'); } catch (_) { /* Ignore storage restrictions. */ }
      stopPolling();
      if (overlay) closePopup();
      if (wakeTab && !wakeTab.closed) { try { wakeTab.close(); } catch (_) {} }
      return;
    }

    checks += 1;
    // The page itself may have loaded while the health route was briefly unavailable.
    // Avoid an immediate false warning on the first transient failure.
    if (checks >= 2) showPopup();
    if (checks >= MAX_CHECKS) {
      stopPolling();
      if (overlay) overlay.querySelector('#pw-main-server-status').textContent = 'The server has not responded yet. You can try again or continue for now.';
    }
  }

  function startServer() {
    if (dismissed) return;
    const button = overlay && overlay.querySelector('#pw-main-server-start');
    const status = overlay && overlay.querySelector('#pw-main-server-status');
    if (button) { button.disabled = true; button.textContent = 'Starting website server…'; }
    if (status) status.textContent = 'Opening the website server and checking its status…';

    // Opening the main service URL is the user-triggered wake-up request.
    // Poll the same-origin health endpoint in this tab; no AI service is checked.
    if (!wakeTab || wakeTab.closed) wakeTab = window.open(SITE_URL, '_blank', 'noopener');
    checks = 0;
    stopPolling();
    timer = window.setInterval(() => {
      if (checks >= MAX_CHECKS) {
        stopPolling();
        if (button) { button.disabled = false; button.textContent = 'Try again'; }
        if (status) status.textContent = 'The server is taking longer than expected. Try again in a moment.';
        return;
      }
      checkStatus();
    }, CHECK_INTERVAL_MS);
    checkStatus();
  }

  // Check only the main website server. Do not interrupt users if it's healthy.
  checkStatus();
  timer = window.setInterval(() => {
    if (!overlay && checks === 0) checkStatus();
    else if (overlay && !dismissed && checks < MAX_CHECKS) checkStatus();
  }, CHECK_INTERVAL_MS);
})();
