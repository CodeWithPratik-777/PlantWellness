(() => {
  'use strict';

  const READY_KEY = 'plantwellness.services.confirmedReady.v1';
  const CHECK_KEY = 'plantwellness.backendStatus.checkedThisTab';
  const AI_URL = 'https://plantwellness-ai.onrender.com';
  const SERVICES = {
    website: { label: 'Website', url: '/health' },
    ai: { label: 'AI assistant', url: `${AI_URL}/health` }
  };
  const MAX_ATTEMPTS = 40;
  const CHECK_INTERVAL_MS = 2500;
  let overlay = null;
  let intervalId = null;
  let attempts = 0;
  let dismissed = false;
  let checking = false;
  const openedTabs = { website: null, ai: null };
  const state = { website: 'checking', ai: 'checking' };

  try {
    if (localStorage.getItem(READY_KEY) === '1') return;
    const nav = performance.getEntriesByType('navigation')[0];
    if (nav && nav.type === 'reload') sessionStorage.removeItem(CHECK_KEY);
    if (sessionStorage.getItem(CHECK_KEY) === '1') return;
    sessionStorage.setItem(CHECK_KEY, '1');
  } catch (_) { /* Continue if browser storage is unavailable. */ }

  function createDialog() {
    if (overlay || dismissed) return;
    const style = document.createElement('style');
    style.id = 'pw-backend-popup-styles';
    style.textContent = `
      #pw-backend-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:clamp(10px,3vw,20px);background:rgba(12,25,15,.66);backdrop-filter:blur(5px);-webkit-backdrop-filter:blur(5px);font-family:inherit;overflow-y:auto;overscroll-behavior:contain}
      #pw-backend-dialog{position:relative;width:min(100%,520px);max-height:calc(100dvh - 24px);overflow:auto;background:#fff;color:#20311f;border:0!important;outline:0!important;border-radius:22px;padding:clamp(20px,4vw,32px);box-shadow:0 24px 80px rgba(0,0,0,.28);isolation:isolate;appearance:none;-webkit-appearance:none}
      #pw-backend-dialog *{box-sizing:border-box}#pw-backend-dialog h2{font-size:clamp(1.2rem,3vw,1.55rem);line-height:1.25;margin:0 42px 10px 0;color:#285b20}#pw-backend-dialog p{font-size:.96rem;line-height:1.55;margin:0 0 18px;color:#59645a}
      #pw-backend-dialog button{appearance:none;-webkit-appearance:none;box-shadow:none;outline:none}#pw-backend-dialog button:focus:not(:focus-visible){outline:none!important;box-shadow:none!important}#pw-backend-dialog button:focus-visible{outline:3px solid #8dbb77;outline-offset:2px}
      #pw-backend-close{position:absolute;right:14px;top:14px;width:38px;height:38px;border:0;border-radius:50%;background:#f1f4ef;color:#334333;font-size:24px;cursor:pointer}
      .pw-backend-status{display:flex;align-items:center;justify-content:space-between;gap:12px;border:1px solid #e1e9df;border-radius:12px;padding:12px 14px;margin:9px 0;font-size:.92rem}.pw-backend-status strong{font-weight:700}.pw-backend-state{font-size:.82rem;font-weight:700;white-space:nowrap}.pw-backend-state.ready{color:#237a32}.pw-backend-state.waiting{color:#a55a08}
      .pw-backend-actions{display:grid;grid-template-columns:1fr;gap:10px;margin-top:20px}.pw-backend-btn{width:100%;border:0;border-radius:12px;padding:13px 16px;font:inherit;font-size:.95rem;font-weight:700;cursor:pointer;min-height:46px}.pw-backend-primary{background:#32651f;color:#fff}.pw-backend-primary:hover{background:#284f19}.pw-backend-secondary{background:#f1f4ef;color:#334333;border:1px solid #dbe4d8!important}.pw-backend-small{font-size:.8rem!important;color:#737d72!important;line-height:1.45;margin-top:12px!important;margin-bottom:0!important}
      @media(max-width:380px){#pw-backend-dialog{padding:18px;border-radius:16px}.pw-backend-status{align-items:flex-start;flex-direction:column;gap:4px}#pw-backend-close{right:10px;top:10px}}
      @media(prefers-reduced-motion:reduce){#pw-backend-overlay *{scroll-behavior:auto!important;transition:none!important}}
    `;
    if (!document.getElementById(style.id)) document.head.appendChild(style);
    overlay = document.createElement('div');
    overlay.id = 'pw-backend-overlay';
    overlay.innerHTML = `
      <section id="pw-backend-dialog" role="dialog" aria-modal="true" aria-labelledby="pw-backend-title" aria-describedby="pw-backend-description" tabindex="-1">
        <button type="button" id="pw-backend-close" aria-label="Close dialog">×</button>
        <div style="font-size:30px;margin-bottom:10px" aria-hidden="true">🌱</div>
        <h2 id="pw-backend-title">PlantWellness is starting up</h2>
        <p id="pw-backend-description">Check each service below. You can start them one at a time; we'll confirm when they're ready.</p>
        <div class="pw-backend-status"><strong>Website</strong><span id="pw-website-state" class="pw-backend-state waiting">Checking…</span></div>
        <div class="pw-backend-status"><strong>AI assistant</strong><span id="pw-ai-state" class="pw-backend-state waiting">Checking…</span></div>
        <div class="pw-backend-actions">
          <button type="button" id="pw-wake-website" class="pw-backend-btn pw-backend-primary">Start website</button>
          <button type="button" id="pw-wake-ai" class="pw-backend-btn pw-backend-primary">Start AI assistant</button>
          <button type="button" id="pw-backend-reload" class="pw-backend-btn pw-backend-primary" hidden>Continue to PlantWellness</button>
          <button type="button" id="pw-backend-cancel" class="pw-backend-btn pw-backend-secondary">Continue for now</button>
        </div>
        <p class="pw-backend-small">If a service is already online, its status will update automatically. Once both are confirmed ready, this message won't appear again in this browser.</p>
      </section>`;
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    overlay.querySelector('#pw-backend-close').addEventListener('click', dismiss);
    overlay.querySelector('#pw-backend-cancel').addEventListener('click', dismiss);
    overlay.querySelector('#pw-wake-website').addEventListener('click', () => wake('website'));
    overlay.querySelector('#pw-wake-ai').addEventListener('click', () => wake('ai'));
    overlay.querySelector('#pw-backend-reload').addEventListener('click', () => window.location.reload());
    overlay.addEventListener('click', event => { if (event.target === overlay) dismiss(); });
    renderStatus();
  }

  function dismiss() {
    dismissed = true;
    stopPolling();
    if (overlay) overlay.remove();
    overlay = null;
    document.body.style.overflow = '';
  }
  function stopPolling() { if (intervalId) clearInterval(intervalId); intervalId = null; }

  function renderStatus() {
    if (!overlay) return;
    for (const [key, id] of [['website', 'pw-website-state'], ['ai', 'pw-ai-state']]) {
      const el = overlay.querySelector(`#${id}`);
      const ready = state[key] === 'ready';
      el.textContent = ready ? 'Online' : state[key] === 'checking' ? 'Checking…' : state[key] === 'starting' ? 'Starting…' : 'Not responding';
      el.className = `pw-backend-state ${ready ? 'ready' : 'waiting'}`;
      const button = overlay.querySelector(key === 'website' ? '#pw-wake-website' : '#pw-wake-ai');
      button.hidden = ready;
      button.textContent = state[key] === 'starting' ? `Opening ${SERVICES[key].label}…` : `Start ${SERVICES[key].label}`;
      button.disabled = state[key] === 'starting';
    }
    const allReady = state.website === 'ready' && state.ai === 'ready';
    overlay.querySelector('#pw-backend-title').textContent = allReady ? 'PlantWellness is ready' : 'PlantWellness is starting up';
    overlay.querySelector('#pw-backend-description').textContent = allReady ? 'Both services are online. Continue to reload the page.' : 'Start only the service that needs waking. We will check its status automatically.';
    overlay.querySelector('#pw-backend-reload').hidden = !allReady;
    overlay.querySelector('#pw-backend-cancel').hidden = allReady;
  }

  async function checkOne(url) {
    try {
      const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`, {
        method: 'GET', cache: 'no-store', mode: 'cors', credentials: 'omit',
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(7000) : undefined
      });
      if (!response.ok) return false;
      const data = await response.json().catch(() => ({}));
      return data.status === 'ok';
    } catch (_) { return false; }
  }

  async function checkServices() {
    if (checking || dismissed || !overlay) return;
    checking = true;
    const [websiteReady, aiReady] = await Promise.all([checkOne(SERVICES.website.url), checkOne(SERVICES.ai.url)]);
    checking = false;
    if (dismissed || !overlay) return;
    state.website = websiteReady ? 'ready' : (state.website === 'starting' ? 'starting' : 'offline');
    state.ai = aiReady ? 'ready' : (state.ai === 'starting' ? 'starting' : 'offline');
    for (const key of ['website', 'ai']) {
      if (state[key] === 'ready' && openedTabs[key] && !openedTabs[key].closed) openedTabs[key].close();
    }
    if (state.website === 'ready' && state.ai === 'ready') {
      try { localStorage.setItem(READY_KEY, '1'); } catch (_) { /* ignore */ }
      stopPolling();
    }
    renderStatus();
  }

  function wake(key) {
    if (dismissed || state[key] === 'ready') return;
    state[key] = 'starting';
    renderStatus();
    // Open only the selected service in direct response to the user's click.
    const url = key === 'website' ? `${window.location.origin}/health` : SERVICES.ai.url;
    const existing = openedTabs[key];
    if (!existing || existing.closed) openedTabs[key] = window.open(url, '_blank');
    attempts = 0;
    stopPolling();
    checkServices();
    intervalId = window.setInterval(() => {
      attempts += 1;
      if (attempts >= MAX_ATTEMPTS) { stopPolling(); if (state[key] !== 'ready') { state[key] = 'offline'; renderStatus(); } return; }
      checkServices();
    }, CHECK_INTERVAL_MS);
  }

  async function initialCheck() {
    if (checking || dismissed) return;
    checking = true;
    const [websiteReady, aiReady] = await Promise.all([checkOne(SERVICES.website.url), checkOne(SERVICES.ai.url)]);
    checking = false;
    if (dismissed) return;
    state.website = websiteReady ? 'ready' : 'offline';
    state.ai = aiReady ? 'ready' : 'offline';
    if (websiteReady && aiReady) {
      try { localStorage.setItem(READY_KEY, '1'); } catch (_) { /* ignore */ }
      return;
    }
    createDialog();
    renderStatus();
  }
  initialCheck();
})();
