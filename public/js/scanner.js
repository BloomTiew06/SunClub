// Event check-in and merch pickup scanner for club admins.
// Live camera needs HTTPS (or localhost). On the HTTP-only ALB, it falls back to
// scanning a photo taken with the phone camera, and typing the code always works.
(function () {
  'use strict';
  const api = window.SunClub.api;
  const root = document.querySelector('[data-scanner]');
  if (!root) return;
  const clubId = root.dataset.clubId;
  const eventId = Number(root.dataset.eventId);
  const $ = (s) => root.querySelector(s);
  const result = $('[data-result]');
  const next = $('[data-next]');
  const hint = $('[data-hint]');
  const startBtn = $('[data-start-camera]');
  const photo = $('[data-photo]');
  const note = $('[data-camera-note]');
  const manual = $('[data-manual]');
  let scanner = null;
  let busy = false;

  function show(kind, k, n, dText) {
    result.hidden = false;
    result.className = 'scan-result' + (kind === 'ok' ? '' : ' ' + kind);
    $('[data-k]').textContent = k;
    $('[data-n]').textContent = n;
    $('[data-d]').textContent = dText || '';
    next.hidden = false;
    if (navigator.vibrate) navigator.vibrate(kind === 'ok' ? 80 : [60, 60, 60]);
  }

  async function check(code) {
    if (busy || !code) return;
    busy = true;
    if (scanner && scanner.getState && scanner.getState() === 2) { try { scanner.pause(true); } catch (e) { /* ignore */ } }
    try {
      const r = await api('POST', `/api/clubs/${clubId}/scan`, { code: code, eventId: eventId });
      if (r.type === 'pickup') {
        show(r.already ? 'warn' : 'ok', r.already ? `Already collected at ${r.at}` : 'Merch collected', r.name, `${r.code}: ${r.detail}`);
      } else {
        show(r.already ? 'warn' : 'ok', r.already ? `Already checked in at ${r.at}` : 'Checked in', r.name, r.detail);
        $('[data-checked]').textContent = r.checked;
        $('[data-total]').textContent = r.total;
        $('[data-bar]').style.width = (r.total ? Math.round((r.checked / r.total) * 100) : 0) + '%';
      }
    } catch (err) {
      if (!err.silent) show('bad', 'Not checked in', err.message, code);
    } finally {
      busy = false;
    }
  }

  next.addEventListener('click', function () {
    result.hidden = true;
    next.hidden = true;
    manual.reset();
    if (scanner) { try { scanner.resume(); } catch (e) { /* not paused */ } }
  });

  manual.addEventListener('submit', function (ev) {
    ev.preventDefault();
    check(manual.code.value.trim());
  });

  const canLive = window.isSecureContext && navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.Html5Qrcode;
  if (!canLive) {
    startBtn.hidden = true;
    if (window.Html5Qrcode) {
      photo.hidden = false;
      note.hidden = false;
      note.textContent = 'Live camera needs HTTPS, so take a photo of the ticket instead.';
    }
  }

  startBtn.addEventListener('click', async function () {
    startBtn.hidden = true;
    hint.hidden = true;
    scanner = new window.Html5Qrcode('reader', { verbose: false });
    try {
      await scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 200, height: 200 } }, (text) => check(text), () => {});
    } catch (err) {
      hint.hidden = false;
      hint.textContent = "Camera not available. Type the code below.";
    }
  });

  if (photo) {
    const file = photo.querySelector('input');
    file.addEventListener('change', async function () {
      if (!file.files[0]) return;
      try {
        const reader = new window.Html5Qrcode('reader', { verbose: false });
        const text = await reader.scanFile(file.files[0], false);
        await check(text);
      } catch (e) {
        show('bad', 'No code found', 'Try again closer to the QR code, or type the code.');
      } finally {
        file.value = '';
      }
    });
  }
})();
