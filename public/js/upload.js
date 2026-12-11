// Presigned upload flow (spec section 8):
// 1 ask the server for a presigned POST, 2 post the file straight to S3 with progress,
// 3 call the record's confirm route, which checks the file with HeadObject before saving the key.
(function () {
  'use strict';
  const api = window.SunClub.api;

  // First bytes must match the declared type, so a renamed .exe is caught before uploading.
  async function sniff(file) {
    const b = new Uint8Array(await file.slice(0, 12).arrayBuffer());
    const ascii = (s, e) => String.fromCharCode.apply(null, b.slice(s, e));
    if (b[0] === 0x89 && ascii(1, 4) === 'PNG') return 'image/png';
    if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'image/webp';
    if (ascii(0, 5) === '%PDF-') return 'application/pdf';
    return null;
  }

  function postToS3(upload, file, onProgress) {
    return new Promise(function (resolve, reject) {
      const form = new FormData();
      Object.entries(upload.fields).forEach(([k, v]) => form.append(k, v));
      form.append('file', file); // must be the last field
      const xhr = new XMLHttpRequest();
      xhr.open('POST', upload.url);
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error('The file was refused by storage. Check the type and size, then try again.')));
      xhr.onerror = () => reject(new Error("Couldn't reach file storage. Check your connection and try again."));
      xhr.send(form);
    });
  }

  document.querySelectorAll('[data-upload]').forEach(function (root) {
    const d = root.dataset;
    const input = root.querySelector('input[type=file]');
    const zone = root.querySelector('.dropzone');
    const label = root.querySelector('[data-label]');
    const sub = root.querySelector('[data-sub]');
    const bar = root.querySelector('.progress');
    const preview = root.querySelector('.upload-preview');
    const errorBox = root.querySelector('[data-error]');
    const submit = d.submit ? document.querySelector(d.submit) : null;
    const types = d.types.split(',');
    const max = Number(d.max);
    let chosen = null;

    async function choose(file) {
      chosen = null;
      errorBox.textContent = '';
      preview.hidden = true;
      if (submit) submit.disabled = true;
      if (!file) return;
      const real = await sniff(file);
      if (!types.includes(file.type) || file.size > max || file.size === 0 || real !== file.type) {
        errorBox.textContent = file.size > max ? `That file is ${(file.size / 1048576).toFixed(1)} MB. ${d.message}` : d.message;
        input.value = '';
        return;
      }
      chosen = file;
      label.textContent = file.name;
      sub.textContent = `${(file.size / 1048576).toFixed(2)} MB, ready to upload`;
      if (file.type.startsWith('image/')) {
        preview.innerHTML = '';
        const img = document.createElement('img');
        img.alt = 'Preview of ' + file.name;
        img.src = URL.createObjectURL(file);
        preview.appendChild(img);
        preview.hidden = false;
      }
      if (submit) submit.disabled = false;
      else start();
    }

    async function start() {
      if (!chosen) return;
      errorBox.textContent = '';
      if (submit) { submit.disabled = true; submit.textContent = 'Uploading…'; }
      bar.hidden = false;
      const fill = bar.querySelector('span');
      fill.style.width = '2%';
      try {
        const { upload } = await api('POST', '/api/uploads/presign', {
          purpose: d.purpose, recordId: Number(d.recordId), contentType: chosen.type, size: chosen.size,
        });
        await postToS3(upload, chosen, (p) => { fill.style.width = Math.max(2, Math.round(p * 100)) + '%'; });
        await api(d.confirmMethod || 'POST', d.confirmUrl, { [d.confirmField || 'key']: upload.key });
        sub.textContent = 'Uploaded';
        location.reload();
      } catch (err) {
        bar.hidden = true;
        if (!err.silent) errorBox.textContent = err.message;
        if (submit) { submit.disabled = false; submit.textContent = 'Submit proof'; }
      }
    }

    input.addEventListener('change', () => choose(input.files[0]));
    if (submit) submit.addEventListener('click', start);
    ['dragenter', 'dragover'].forEach((t) => zone.addEventListener(t, () => zone.classList.add('drag')));
    ['dragleave', 'drop'].forEach((t) => zone.addEventListener(t, () => zone.classList.remove('drag')));
  });
})();
