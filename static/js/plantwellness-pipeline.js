(function () {
  'use strict';
  const fileInput = document.getElementById('fileUpload');
  const form = document.getElementById('upload-file');
  const selectButton = document.getElementById('select-type');
  const popup = document.getElementById('select-type-popup-container');
  const cropSelect = document.getElementById('diagnosis-crop-select');
  const cropGrid = document.getElementById('crop-choice-grid');
  const diagnoseButton = document.getElementById('btn-predict');
  const status = document.getElementById('diagnosis-status');
  const previewWrap = document.getElementById('diagnosis-preview-wrap');
  const preview = document.getElementById('diagnosis-preview');
  const terms = document.getElementById('termsCheckbox');
  if (!fileInput || !form || !popup || !cropSelect || !diagnoseButton || !status) return;
  let previewUrl = null;
  let previousFocus = null;
  let diagnosisInProgress = false;
  let progressPollTimer = null;
  const plantPreloader = document.getElementById('preloader-container');

  function showPlantPreloader() {
    if (!plantPreloader) return;
    plantPreloader.style.display = 'flex';
    plantPreloader.setAttribute('aria-hidden', 'false');
    document.body.classList.add('pw-diagnosis-loading-active');
  }

  function hidePlantPreloader() {
    if (!plantPreloader) return;
    plantPreloader.style.display = 'none';
    plantPreloader.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('pw-diagnosis-loading-active');
  }

  function setPickerProcessing(locked) {
    diagnosisInProgress = locked;
    cropSelect.disabled = locked;
    if (cropGrid) {
      cropGrid.querySelectorAll('[data-crop]').forEach(function (card) {
        card.disabled = locked;
        card.setAttribute('aria-disabled', locked ? 'true' : 'false');
      });
    }
    const closeButton = document.getElementById('close-crop-picker');
    if (closeButton) closeButton.disabled = locked;
    if (selectButton) selectButton.disabled = locked || !(fileInput.files.length && (!terms || terms.checked));
    diagnoseButton.disabled = locked || !(fileInput.files.length && cropSelect.value);
    popup.setAttribute('aria-busy', locked ? 'true' : 'false');
  }

  function pollDiagnosisProgress(progressId) {
    if (progressPollTimer) window.clearTimeout(progressPollTimer);
    let stopped = false;
    const stopPolling = function () {
      stopped = true;
      if (progressPollTimer) window.clearTimeout(progressPollTimer);
      progressPollTimer = null;
    };
    const poll = async function () {
      if (stopped) return;
      try {
        const response = await fetch('/api/diagnosis-progress/' + encodeURIComponent(progressId), {
          credentials: 'same-origin',
          cache: 'no-store'
        });
        if (response.ok) {
          const state = await response.json();
          if (state.stage === 'generating') {
            stopPolling();
            closePicker(true);
            showPlantPreloader();
            return;
          }
          if (state.stage === 'rejected' || state.stage === 'failed' || state.stage === 'complete') {
            stopPolling();
            return;
          }
        }
      } catch (_) {
        // Progress is advisory; the diagnosis response remains authoritative.
      }
      if (!stopped) progressPollTimer = window.setTimeout(poll, 300);
    };
    poll();
  }

  function setStatus(message, kind) {
    status.textContent = message || '';
    status.className = 'pw-diagnosis-status';
    if (kind) status.classList.add('pw-status-' + kind);
  }
  function syncCropCards() {
    if (!cropGrid) return;
    cropGrid.querySelectorAll('[data-crop]').forEach(function (card) {
      const selected = card.dataset.crop === cropSelect.value;
      card.classList.toggle('is-selected', selected);
      card.setAttribute('aria-pressed', selected ? 'true' : 'false');
    });
  }
  function openPicker() {
    if (!fileInput.files.length) return;
    previousFocus = document.activeElement;
    popup.inert = false;
    popup.classList.add('is-open');
    popup.setAttribute('aria-hidden', 'false');
    document.body.classList.add('pw-crop-modal-open');
    diagnoseButton.disabled = !(fileInput.files.length && cropSelect.value);
    syncCropCards();
    const selectedCard = cropGrid && cropGrid.querySelector('[data-crop="' + CSS.escape(cropSelect.value) + '"]');
    const focusTarget = selectedCard || document.getElementById('close-crop-picker');
    if (focusTarget) focusTarget.focus({preventScroll:true});
  }
  function closePicker(force) {
    if (diagnosisInProgress && !force) return;
    popup.classList.remove('is-open');
    setStatus('', '');
    popup.setAttribute('aria-hidden', 'true');
    popup.inert = true;
    document.body.classList.remove('pw-crop-modal-open');
    if (previousFocus && typeof previousFocus.focus === 'function') previousFocus.focus({preventScroll:true});
  }
  fileInput.addEventListener('change', function () {
    const file = fileInput.files && fileInput.files[0];
    const name = document.getElementById('fileName');
    if (name) name.textContent = file ? file.name : 'No file chosen';
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = null;
    if (file && /^image\/(jpeg|png|webp)$/.test(file.type)) {
      previewUrl = URL.createObjectURL(file);
      preview.src = previewUrl;
      previewWrap.hidden = false;
    } else {
      preview.removeAttribute('src');
      previewWrap.hidden = true;
    }
    if (selectButton) selectButton.disabled = !(file && (!terms || terms.checked));
  });
  if (terms) terms.addEventListener('change', function () {
    if (selectButton) selectButton.disabled = !(fileInput.files.length && terms.checked);
  });
  if (selectButton) selectButton.addEventListener('click', openPicker);
  const close = document.getElementById('close-crop-picker');
  if (close) close.addEventListener('click', closePicker);
  if (cropGrid) cropGrid.addEventListener('click', function (event) {
    if (diagnosisInProgress) return;
    const card = event.target.closest('[data-crop]');
    if (!card) return;
    cropSelect.value = card.dataset.crop;
    cropSelect.dispatchEvent(new Event('change', {bubbles:true}));
  });
  cropSelect.addEventListener('change', function () {
    if (diagnosisInProgress) return;
    diagnoseButton.disabled = !(fileInput.files.length && cropSelect.value);
    syncCropCards();
    setStatus('', '');
  });
  popup.addEventListener('click', function (event) {
    // Only a click directly on the dimmed backdrop closes the modal; card hover/clicks behind it are blocked.
    if (event.target === popup && !diagnosisInProgress) closePicker();
  });
  document.addEventListener('keydown', function (event) {
    if (!popup.classList.contains('is-open')) return;
    if (event.key === 'Escape') { event.preventDefault(); if (!diagnosisInProgress) closePicker(); }
    if (event.key === 'Tab') {
      const focusable = Array.from(popup.querySelectorAll('button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), [tabindex]:not([tabindex="-1"])')).filter(el => el.offsetParent !== null);
      if (!focusable.length) return;
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }
  });
  diagnoseButton.addEventListener('click', async function () {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return setStatus('Please upload a leaf image first.', 'error');
    if (!cropSelect.value) return setStatus('Choose one of the supported crops to continue.', 'error');

    const data = new FormData();
    const progressId = (window.crypto && typeof window.crypto.randomUUID === 'function')
      ? window.crypto.randomUUID()
      : 'diag-' + Date.now() + '-' + Math.random().toString(36).slice(2);
    data.append('file', file, file.name);
    data.append('diagnosis_type', cropSelect.value);
    data.append('progress_id', progressId);

    // Keep the crop picker visible and lock it while the gatekeepers run.
    // The modal closes and the green spinner appears only after the server
    // confirms that all gatekeepers passed and AI guidance generation begins.
    setStatus('Checking your image… please wait.', '');
    setPickerProcessing(true);
    diagnoseButton.innerHTML = '<span class="spinner-border spinner-border-sm" aria-hidden="true"></span><span>Checking image…</span>';
    pollDiagnosisProgress(progressId);

    try {
      // Location is optional. Wait briefly for permission only after the user starts diagnosis.
      if (navigator.geolocation) {
        const position = await new Promise((resolve) => {
          navigator.geolocation.getCurrentPosition(
            resolve,
            () => resolve(null),
            { timeout: 7000, maximumAge: 15 * 60 * 1000, enableHighAccuracy: false }
          );
        });
        if (position && position.coords) {
          data.append('latitude', String(position.coords.latitude));
          data.append('longitude', String(position.coords.longitude));
        }
      }

      const response = await fetch('/api/predict-disease', {
        method: 'POST',
        body: data,
        credentials: 'same-origin'
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || result.status !== 'success') {
        // Gatekeeper rejection leaves the picker open so the user can correct the crop/image.
        hidePlantPreloader();
        if (progressPollTimer) { window.clearTimeout(progressPollTimer); progressPollTimer = null; }
        setPickerProcessing(false);
        setStatus(result.message || 'Diagnosis failed. Please try another clear leaf photo.', 'error');
        diagnoseButton.innerHTML = '<span>Diagnose leaf</span><i class="fas fa-arrow-right" aria-hidden="true"></i>';
        return;
      }

      // Defensive fallback if progress polling was temporarily unavailable.
      if (popup.classList.contains('is-open')) closePicker(true);
      const results = document.getElementById('live-diagnosis-results');
      const resultImage = document.getElementById('live-result-image');
      resultImage.src = result.uploaded_image_url || previewUrl || URL.createObjectURL(file);
      document.getElementById('live-result-disease').textContent = result.prediction || result.primary_diagnosis || 'Unknown condition';
      latestDiagnosisLabel = result.prediction || result.primary_diagnosis || 'Unknown condition';
      document.getElementById('live-result-confidence').textContent = 'Selected crop: ' + (result.plant_type || result.crop) + ' · Model confidence: ' + (result.confidence ?? '—') + '%';
      const predictions = document.getElementById('live-result-top-predictions');
      predictions.replaceChildren();
      (result.top_predictions || []).forEach(function (item, index) {
        const row = document.createElement('div');
        row.className = 'pw-prediction-row';
        const rank = document.createElement('span'); rank.className = 'pw-prediction-rank'; rank.textContent = String(index + 1).padStart(2, '0');
        const label = document.createElement('span'); label.className = 'pw-prediction-label'; label.textContent = String(item.class || item.label || 'Prediction').replace(/___/g, ' — ').replace(/_/g, ' ');
        const score = document.createElement('strong'); score.className = 'pw-prediction-score'; score.textContent = (item.confidence ?? item.probability ?? '—') + (String(item.confidence ?? item.probability ?? '').includes('%') ? '' : '%');
        row.append(rank, label, score); predictions.appendChild(row);
      });
      const advice = document.getElementById('live-result-advice');
      advice.replaceChildren();
      const adviceText = document.createElement('div');
      adviceText.className = 'pw-advice-content';
      // HTML is created by the trusted server-side formatter from escaped model text.
      adviceText.innerHTML = result.disease_info_html || '<p>Recommendations are unavailable right now. Please try again later.</p>';
      advice.appendChild(adviceText);
      results.hidden = false;
      results.scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth', block: 'start' });
    } catch (error) {
      hidePlantPreloader();
      if (progressPollTimer) { window.clearTimeout(progressPollTimer); progressPollTimer = null; }
      setPickerProcessing(false);
      setStatus('Could not connect to the diagnosis service. Confirm the Flask service is running and try again.', 'error');
    } finally {
      hidePlantPreloader();
      if (progressPollTimer) { window.clearTimeout(progressPollTimer); progressPollTimer = null; }
      setPickerProcessing(false);
      diagnoseButton.innerHTML = '<span>Diagnose leaf</span><i class="fas fa-arrow-right" aria-hidden="true"></i>';
      diagnoseButton.disabled = !(fileInput.files.length && cropSelect.value);
    }
  });
  let latestDiagnosisLabel = '';
  const feedbackButtons = document.querySelectorAll('.pw-feedback-option');
  feedbackButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      feedbackButtons.forEach(function (item) { item.classList.toggle('is-selected', item === button); });
      const message = document.getElementById('live-feedback-message');
      if (message) message.textContent = 'Saving feedback…';
      fetch('/api/diagnosis-feedback', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ predicted_label: latestDiagnosisLabel, feedback: button.dataset.feedback }) })
        .then(function (response) { return response.json().then(function (data) { if (!response.ok || !data.success) throw new Error(data.message || 'Could not save feedback'); return data; }); })
        .then(function (data) { if (message) message.textContent = data.message || 'Thanks for your feedback.'; })
        .catch(function () { if (message) message.textContent = 'Could not save feedback right now. Please try again.'; });
    });
  });
  form.addEventListener('submit', function (event) { event.preventDefault(); openPicker(); });
})();
