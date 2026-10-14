(() => {
  'use strict';

  const CHECK_KEY = 'plantwellness.backendStatus.checkedThisTab';
  const AI_URL = 'https://plantwellness-ai.onrender.com';
  const NODE_HEALTH = '/health';
  const AI_HEALTH = `${AI_URL}/health`;
  const MAX_ATTEMPTS = 40;
  const CHECK_INTERVAL_MS = 2500;

  try {
    const nav = performance.getEntriesByType('navigation')[0];
    // A real browser refresh starts a new check. Normal full-page navigation
    // keeps the tab's flag so users are not interrupted on every page.
    if (nav && nav.type === 'reload') sessionStorage.removeItem(CHECK_KEY);
    if (sessionStorage.getItem(CHECK_KEY) === '1') return;
    sessionStorage.setItem(CHECK_KEY, '1');
  } catch (_) {
    // Continue without sessionStorage if browser privacy settings block it.
  }

  let overlay;
  let intervalId;
  let attempts = 0;
  let dismissed = false;
  let checking = false;
  const openedTabs = { node: null, ai: null };
  const state = { node: 'checking', ai: 'checking' };

  const escapeText = (value) => String(value).replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[char]);

  function createDialog() {
    if (overlay) return;
    const style = document.createElement('style');
    style.textContent = `
      #pw-backend-overlay{position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(12,25,15,.66);backdrop-filter:blur(5px);font-family:inherit;overflow-y:auto}
      #pw-backend-dialog{position:relative;width:min(100%,520px);max-height:calc(100dvh - 32px);overflow:auto;background:#fff;color:#20311f;border-radius:22px;padding:clamp(20px,4vw,32px);box-shadow:0 24px 80px rgba(0,0,0,.28)}
      #pw-backend-dialog *{box-sizing:border-box}#pw-backend-dialog h2{font-size:clamp(1.2rem,3vw,1.55rem);line-height:1.25;margin:0 40px 10px 0;color:#285b20}#pw-backend-dialog p{font-size:.96rem;line-height:1.55;margin:0 0 18px;color:#59645a}
      #pw-backend-close{position:absolute;right:14px;top:14px;width:38px;height:38px;border:0;border-radius:50%;background:#f1f4ef;color:#334333;font-size:24px;cursor:pointer}
      .pw-backend-status{display:flex;align-items:center;justify-content:space-between;gap:12px;border:1px solid #e1e9df;border-radius:12px;padding:12px 14px;margin:9px 0;font-size:.92rem}.pw-backend-status strong{font-weight:700}.pw-backend-state{font-size:.82rem;font-weight:700;white-space:nowrap}.pw-backend-state.ready{color:#237a32}.pw-backend-state.waiting{color:#a55a08}
      .pw-backend-actions{display:grid;grid-template-columns:1fr;gap:10px;margin-top:20px}.pw-backend-btn{width:100%;border:0;border-radius:12px;padding:13px 16px;font:inherit;font-size:.95rem;font-weight:700;cursor:pointer;min-height:46px}.pw-backend-primary{background:#32651f;color:#fff}.pw-backend-primary:hover{background:#284f19}.pw-backend-secondary{background:#f1f4ef;color:#334333;border:1px solid #dbe4d8}.pw-backend-small{font-size:.8rem;color:#737d72;line-height:1.45;margin-top:12px!important;margin-bottom:0!important}
      @media(min-width:460px){.pw-backend-actions{grid-template-columns:1fr 1fr}.pw-backend-actions .wide{grid-column:1/-1}}@media(prefers-reduced-motion:reduce){#pw-backend-overlay *{scroll-behavior:auto!important;transition:none!important}}
    `;
    document.head.appendChild(style);
    overlay = document.createElement('div');
    overlay.id = 'pw-backend-overlay';
    overlay.setAttribute('role', 'presentation');
    overlay.innerHTML = `
      <section id="pw-backend-dialog" role="dialog" aria-modal="true" aria-labelledby="pw-backend-title" aria-describedby="pw-backend-description">
        <button type="button" id="pw-backend-close" aria-label="Close backend status dialog">×</button>
        <div style="font-size:30px;margin-bottom:10px" aria-hidden="true">🌱</div>
        <h2 id="pw-backend-title">PlantWellness is starting up</h2>
        <p id="pw-backend-description">One or more services may be asleep after a period of inactivity. If a service is still starting, use the button below and return here to continue.</p>
        <div class="pw-backend-status"><strong>PlantWellness website</strong><span id="pw-node-state" class="pw-backend-state waiting">Checking…</span></div>
        <div class="pw-backend-status"><strong>AI assistant</strong><span id="pw-ai-state" class="pw-backend-state waiting">Checking…</span></div>
        <div class="pw-backend-actions">
          <button type="button" id="pw-backend-wake" class="pw-backend-btn pw-backend-primary wide">Start unavailable service</button>
          <button type="button" id="pw-backend-reload" class="pw-backend-btn pw-backend-primary wide" hidden>Reload PlantWellness</button>
          <button type="button" id="pw-backend-cancel" class="pw-backend-btn pw-backend-secondary">Continue for now</button>
        </div>
        <p class="pw-backend-small">We check on page entry and while this dialog is open—not every time you switch pages. Dismissing it keeps it hidden until you reload the page.</p>
      </section>`;
    document.body.appendChild(overlay);
    document.body.style.overflow = 'hidden';
    overlay.querySelector('#pw-backend-close').addEventListener('click', dismiss);
    overlay.querySelector('#pw-backend-cancel').addEventListener('click', dismiss);
    overlay.querySelector('#pw-backend-wake').addEventListener('click', openServices);
    overlay.querySelector('#pw-backend-reload').addEventListener('click', () => window.location.reload());
    overlay.addEventListener('click', (event) => { if (event.target === overlay) dismiss(); });
    renderStatus();
  }

  function dismiss() {
    dismissed = true;
    stopPolling();
    if (overlay) overlay.remove();
    overlay = null;
    document.body.style.overflow = '';
  }

  function renderStatus() {
    if (!overlay) return;
    for (const [key, id] of [['node', 'pw-node-state'], ['ai', 'pw-ai-state']]) {
      const el = overlay.querySelector(`#${id}`);
      const ready = state[key] === 'ready';
      el.textContent = ready ? 'Online' : (state[key] === 'checking' ? 'Checking…' : 'Starting / offline');
      el.className = `pw-backend-state ${ready ? 'ready' : 'waiting'}`;
    }
    const allReady = state.node === 'ready' && state.ai === 'ready';
    overlay.querySelector('#pw-backend-title').textContent = allReady ? 'PlantWellness is ready' : 'PlantWellness is starting up';
    overlay.querySelector('#pw-backend-description').textContent = allReady
      ? 'Both services are responding. Reload the website to retry any feature that failed while the services were waking up.'
      : 'One or more services may be asleep after a period of inactivity. If a service is still starting, use the button below and return here to continue.';
    overlay.querySelector('#pw-backend-wake').hidden = allReady;
    overlay.querySelector('#pw-backend-reload').hidden = !allReady;
  }

  async function checkOne(url) {
    try {
      const response = await fetch(`${url}${url.includes('?') ? '&' : '?'}_=${Date.now()}`, {
        method: 'GET', cache: 'no-store', mode: 'cors', credentials: 'omit',
        signal: AbortSignal.timeout ? AbortSignal.timeout(7000) : undefined
      });
      if (!response.ok) return false;
      const data = await response.json().catch(() => ({}));
      return data.status === 'ok';
    } catch (_) { return false; }
  }

  async function checkServices() {
    if (checking || dismissed) return;
    checking = true;
    const [nodeReady, aiReady] = await Promise.all([checkOne(NODE_HEALTH), checkOne(AI_HEALTH)]);
    state.node = nodeReady ? 'ready' : 'offline';
    state.ai = aiReady ? 'ready' : 'offline';
    checking = false;
    if (nodeReady && openedTabs.node && !openedTabs.node.closed) openedTabs.node.close();
    if (aiReady && openedTabs.ai && !openedTabs.ai.closed) openedTabs.ai.close();
    if (!nodeReady || !aiReady) createDialog();
    renderStatus();
    if (nodeReady && aiReady) stopPolling();
    else if (!intervalId && !dismissed) intervalId = window.setInterval(() => {
      attempts += 1;
      if (attempts >= MAX_ATTEMPTS) stopPolling();
      else checkServices();
    }, CHECK_INTERVAL_MS);
  }

  function stopPolling() {
    if (intervalId) window.clearInterval(intervalId);
    intervalId = null;
  }

  function openServices() {
    // Open only services that have not reported ready. Calls happen directly
    // from the user's click so browser popup blockers are less likely to block them.
    if (state.node !== 'ready' && (!openedTabs.node || openedTabs.node.closed)) {
      openedTabs.node = window.open(`${window.location.origin}/health`, '_blank');
    }
    if (state.ai !== 'ready' && (!openedTabs.ai || openedTabs.ai.closed)) {
      openedTabs.ai = window.open(AI_HEALTH, '_blank');
    }
    attempts = 0;
    stopPolling();
    checkServices();
    intervalId = window.setInterval(() => {
      attempts += 1;
      if (attempts >= MAX_ATTEMPTS) { stopPolling(); return; }
      checkServices();
    }, CHECK_INTERVAL_MS);
  }

  // Start a single initial check. Polling occurs only while a service is waking
  // and the dialog is visible; dismissing the dialog stops all repeated checks.
  checkServices();
})();
