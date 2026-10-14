(() => {
  'use strict';

  const READY_KEY = 'plantwellness.servicesConfirmedReady.v1';
  const AI_URL = 'https://plantwellness-ai.onrender.com';
  const CHECK_INTERVAL_MS = 3000;
  const REQUEST_TIMEOUT_MS = 9000;
  const MAX_ATTEMPTS = 40;

  // Once both health endpoints have succeeded, do not interrupt users again
  // on reload or navigation in this browser. Clear site data to re-test.
  try { if (localStorage.getItem(READY_KEY) === '1') return; } catch (_) {}

  let overlay = null;
  let intervalId = null;
  let attempts = 0;
  let dismissed = false;
  let checking = false;
  const opened = { website: null, ai: null };
  const status = { website: 'checking', ai: 'checking' };

  const healthUrl = (base) => `${base.replace(/\/$/, '')}/health`;

  async function isHealthy(url) {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`, {
        method: 'GET', cache: 'no-store', mode: 'cors', credentials: 'omit', signal: controller.signal
      });
      if (!response.ok) return false;
      const payload = await response.json();
      return payload && payload.status === 'ok';
    } catch (_) {
      return false;
    } finally {
      window.clearTimeout(timeout);
    }
  }

  function addStyles() {
    if (document.getElementById('pw-status-popup-style')) return;
    const style = document.createElement('style');
    style.id = 'pw-status-popup-style';
    style.textContent = `
      #pw-backend-overlay{position:fixed!important;inset:0!important;z-index:2147483000!important;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(12,25,15,.62);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);isolation:isolate;overflow:auto;box-sizing:border-box}
      #pw-backend-overlay,#pw-backend-overlay *{box-sizing:border-box}
      #pw-backend-dialog{position:relative;width:min(100%,540px);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;color:#20311f;border:0!important;outline:0!important;border-radius:22px;padding:clamp(20px,4vw,32px);box-shadow:0 24px 80px rgba(0,0,0,.25);font-family:inherit;transform:translateZ(0)}
      #pw-backend-dialog h2{font-size:clamp(1.2rem,3vw,1.55rem);line-height:1.25;margin:0 44px 10px 0;color:#285b20}#pw-backend-dialog p{font-size:.96rem;line-height:1.55;margin:0 0 16px;color:#59645a}
      #pw-backend-close{position:absolute;right:14px;top:14px;width:38px;height:38px;border:0!important;outline:none!important;border-radius:50%;background:#f1f4ef;color:#334333;font-size:24px;cursor:pointer;box-shadow:none!important}
      #pw-backend-dialog button:focus{outline:none!important;box-shadow:none!important}#pw-backend-dialog button:focus-visible{outline:2px solid #32651f!important;outline-offset:2px!important}
      .pw-status-row{display:flex;align-items:center;justify-content:space-between;gap:12px;border:1px solid #e1e9df;border-radius:12px;padding:12px 14px;margin:9px 0;font-size:.92rem}.pw-status-row strong{font-weight:700}.pw-status-state{font-size:.82rem;font-weight:700;text-align:right}.pw-status-state.ready{color:#237a32}.pw-status-state.waiting{color:#a55a08}
      .pw-status-actions{display:grid;grid-template-columns:1fr;gap:10px;margin-top:18px}.pw-status-btn{width:100%;min-height:46px;border:0;border-radius:12px;padding:12px 16px;font:inherit;font-size:.95rem;font-weight:700;cursor:pointer}.pw-status-primary{background:#32651f;color:#fff}.pw-status-secondary{background:#f1f4ef;color:#334333;border:1px solid #dbe4d8}.pw-status-btn[hidden]{display:none!important}.pw-status-note{font-size:.8rem!important;color:#737d72!important;line-height:1.45!important;margin:12px 0 0!important}
      @media(min-width:480px){.pw-status-actions{grid-template-columns:1fr 1fr}.pw-status-actions .wide{grid-column:1/-1}}@media(max-width:360px){#pw-backend-dialog{padding:18px;border-radius:16px}.pw-status-row{align-items:flex-start;padding:10px}.pw-status-state{max-width:45%;white-space:normal}}
      @media(prefers-reduced-motion:reduce){#pw-backend-overlay *{scroll-behavior:auto!important;transition:none!important}}
    `;
    document.head.appendChild(style);
  }

  function stopPolling() { if (intervalId) window.clearInterval(intervalId); intervalId = null; }
  function dismiss() {
    dismissed = true;
    stopPolling();
    if (overlay) overlay.remove();
    overlay = null;
    document.body.style.overflow = '';
  }
  function closeOpenedTab(key) {
    const tab = opened[key];
    if (tab && !tab.closed) { try { tab.close(); } catch (_) {} }
    opened[key] = null;
  }

  function render() {
    if (!overlay) return;
    for (const key of ['website', 'ai']) {
      const el = overlay.querySelector(`[data-status="${key}"]`);
      const ready = status[key] === 'ready';
      el.textContent = ready ? 'Online' : status[key] === 'checking' ? 'Checking…' : 'Needs startup';
      el.className = `pw-status-state ${ready ? 'ready' : 'waiting'}`;
      overlay.querySelector(`[data-wake="${key}"]`).hidden = ready;
    }
    const allReady = status.website === 'ready' && status.ai === 'ready';
    overlay.querySelector('#pw-backend-title').textContent = allReady ? 'PlantWellness is ready' : 'PlantWellness is getting ready';
    overlay.querySelector('#pw-backend-description').textContent = allReady
      ? 'Everything is responding. Reload the page to continue.'
      : 'Start only the service that needs attention. We will check again automatically.';
    overlay.querySelector('#pw-status-reload').hidden = !allReady;
    overlay.querySelector('#pw-status-continue').hidden = allReady;
  }

  function createDialog() {
    if (overlay || dismissed) return;
    addStyles();
    overlay = document.createElement('div');
    overlay.id = 'pw-backend-overlay';
    overlay.innerHTML = `
      <section id="pw-backend-dialog" role="dialog" aria-modal="true" aria-labelledby="pw-backend-title" aria-describedby="pw-backend-description">
        <button type="button" id="pw-backend-close" aria-label="Close dialog">×</button>
        <div aria-hidden="true" style="font-size:30px;margin-bottom:10px">🌱</div>
        <h2 id="pw-backend-title">PlantWellness is getting ready</h2>
        <p id="pw-backend-description">Checking that everything is responding.</p>
        <div class="pw-status-row"><strong>PlantWellness website</strong><span class="pw-status-state waiting" data-status="website">Checking…</span></div>
        <div class="pw-status-row"><strong>AI assistant</strong><span class="pw-status-state waiting" data-status="ai">Checking…</span></div>
        <div class="pw-status-actions">
          <button type="button" class="pw-status-btn pw-status-primary" data-wake="website">Start website</button>
          <button type="button" class="pw-status-btn pw-status-primary" data-wake="ai">Start AI assistant</button>
          <button type="button" id="pw-status-reload" class="pw-status-btn pw-status-primary wide" hidden>Continue to PlantWellness</button>
          <button type="button" id="pw-status-continue" class="pw-status-btn pw-status-secondary wide">Continue for now</button>
        </div>
        <p class="pw-status-note">You can continue without waiting. We will stop showing this message once both services have responded successfully.</p>
      </section>`;
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    overlay.querySelector('#pw-backend-close').addEventListener('click', dismiss);
    overlay.querySelector('#pw-status-continue').addEventListener('click', dismiss);
    overlay.querySelector('#pw-status-reload').addEventListener('click', () => window.location.reload());
    overlay.querySelector('[data-wake="website"]').addEventListener('click', () => openService('website'));
    overlay.querySelector('[data-wake="ai"]').addEventListener('click', () => openService('ai'));
    overlay.addEventListener('click', (event) => { if (event.target === overlay) dismiss(); });
    render();
  }

  function openService(key) {
    // Open only the selected service from a direct user click.
    const url = key === 'website' ? healthUrl(window.location.origin) : healthUrl(AI_URL);
    const current = opened[key];
    if (!current || current.closed) opened[key] = window.open(url, '_blank', 'noopener');
    attempts = 0;
    if (!intervalId) intervalId = window.setInterval(checkServices, CHECK_INTERVAL_MS);
    checkServices();
  }

  async function checkServices() {
    if (checking || dismissed) return;
    checking = true;
    const [websiteReady, aiReady] = await Promise.all([
      isHealthy(healthUrl(window.location.origin)),
      isHealthy(healthUrl(AI_URL))
    ]);
    if (dismissed) { checking = false; return; }
    status.website = websiteReady ? 'ready' : 'offline';
    status.ai = aiReady ? 'ready' : 'offline';
    if (websiteReady) closeOpenedTab('website');
    if (aiReady) closeOpenedTab('ai');
    checking = false;

    if (websiteReady && aiReady) {
      try { localStorage.setItem(READY_KEY, '1'); } catch (_) {}
      stopPolling();
      render();
      if (overlay) window.setTimeout(() => { if (!dismissed && overlay) { overlay.remove(); overlay = null; document.body.style.overflow = ''; } }, 900);
      return;
    }

    // Only show a popup after two consecutive failures; a transient CORS/network
    // delay gets another chance before the user is interrupted.
    attempts += 1;
    if (attempts >= 2) createDialog();
    render();
    if (attempts >= MAX_ATTEMPTS) stopPolling();
    else if (!intervalId) intervalId = window.setInterval(checkServices, CHECK_INTERVAL_MS);
  }

  // First check quietly. Do not block the page while the services wake up.
  checkServices();
})();
