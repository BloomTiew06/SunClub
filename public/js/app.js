// SunClub browser helpers. Forms and buttons call the JSON API with fetch.
(function () {
  'use strict';

  async function api(method, url, body) {
    const res = await fetch(url, {
      method,
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let data = null;
    try { data = await res.json(); } catch (e) { /* empty body */ }
    if (res.status === 401 && !url.startsWith('/api/auth/')) {
      location.href = '/login?next=' + encodeURIComponent(location.pathname + location.search);
      throw Object.assign(new Error('Log in to continue.'), { silent: true });
    }
    if (!res.ok) {
      const e = (data && data.error) || {};
      throw Object.assign(new Error(e.message || 'Something went wrong. Try again.'), { code: e.code, status: res.status });
    }
    return data || {};
  }
  window.SunClub = { api: api };

  const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  const fill = (tpl, data) => tpl.replace(/\{([\w.]+)\}/g, (_, p) => encodeURIComponent(get(data, p)));

  function errorBox(el) {
    return el.querySelector('[data-error]') || (el.parentElement && el.parentElement.querySelector('[data-error]')) || document.querySelector('[data-error]');
  }

  function after(el, data) {
    if (el.dataset.go) location.href = get(data, el.dataset.go);
    else if (el.dataset.goTemplate) location.href = fill(el.dataset.goTemplate, data);
    else if (el.dataset.goUrl) location.href = el.dataset.goUrl;
    else if (el.dataset.redirect) location.href = el.dataset.redirect;
    else if ('reload' in el.dataset) location.reload();
  }

  // <form data-api="/api/..." data-method="POST">: sends the fields as JSON.
  document.querySelectorAll('form[data-api]').forEach(function (form) {
    form.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      const box = errorBox(form);
      if (box) box.textContent = '';
      const body = {};
      new FormData(form).forEach(function (v, k) { body[k] = typeof v === 'string' ? v : ''; });
      const buttons = Array.from(document.querySelectorAll('button[type=submit]')).filter((b) => b.form === form);
      buttons.forEach((b) => { b.disabled = true; });
      try {
        after(form, await api(form.dataset.method || 'POST', form.dataset.api, body));
      } catch (err) {
        if (!err.silent && box) box.textContent = err.message;
        buttons.forEach((b) => { b.disabled = false; });
      }
    });
  });

  // <button data-action="/api/..." data-method="POST" data-body='{"a":1}'>
  document.querySelectorAll('[data-action]').forEach(function (btn) {
    btn.addEventListener('click', async function () {
      if (btn.dataset.confirm && !confirm(btn.dataset.confirm)) return;
      const box = errorBox(btn);
      if (box) box.textContent = '';
      const label = btn.textContent;
      btn.disabled = true;
      if (btn.dataset.busy) btn.textContent = btn.dataset.busy;
      try {
        const body = btn.dataset.body ? JSON.parse(btn.dataset.body) : {};
        after(btn, await api(btn.dataset.method || 'POST', btn.dataset.action, body));
      } catch (err) {
        btn.textContent = label;
        btn.disabled = false;
        if (!err.silent && box) box.textContent = err.message;
        if (err.code === 'EVENT_FULL' || err.code === 'REGISTRATION_CLOSED') {
          btn.textContent = err.code === 'EVENT_FULL' ? 'This event is full' : 'Registration closed';
          btn.disabled = true;
        }
      }
    });
  });

  document.querySelectorAll('[data-logout]').forEach(function (b) {
    b.addEventListener('click', async function () {
      try { await api('POST', '/api/auth/logout', {}); } finally { location.href = '/'; }
    });
  });

  document.querySelectorAll('[data-copy]').forEach(function (b) {
    b.addEventListener('click', async function () {
      try {
        await navigator.clipboard.writeText(b.dataset.copy);
        b.textContent = 'Copied';
      } catch (e) {
        b.textContent = b.dataset.copy;
      }
      setTimeout(function () { b.textContent = 'Copy'; }, 1800);
    });
  });

  document.querySelectorAll('[data-nav-select]').forEach(function (s) {
    s.addEventListener('change', function () { location.href = s.value; });
  });

  // Quantity stepper and live total on the merch page (the server recalculates the real total).
  document.querySelectorAll('[data-qty]').forEach(function (q) {
    const input = q.querySelector('input');
    const form = q.closest('form');
    const total = form && form.querySelector('[data-total]');
    const price = form ? Number(form.dataset.price) : 0;
    function update() {
      let n = Math.round(Number(input.value) || 1);
      n = Math.min(5, Math.max(1, n));
      input.value = n;
      if (total) total.textContent = 'RM ' + (price * n).toFixed(2);
    }
    q.querySelectorAll('[data-step]').forEach(function (b) {
      b.addEventListener('click', function () { input.value = Number(input.value) + Number(b.dataset.step); update(); });
    });
    input.addEventListener('change', update);
  });

  // Close the account menu when clicking elsewhere.
  document.addEventListener('click', function (ev) {
    document.querySelectorAll('details.account[open]').forEach(function (d) { if (!d.contains(ev.target)) d.open = false; });
  });
})();
