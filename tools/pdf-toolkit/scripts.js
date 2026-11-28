/**
 * PDF Toolkit — a fully client-side PDF toolbox.
 *
 * Every operation runs in the browser: pdf-lib rewrites documents, PDF.js
 * renders pages to canvas and JSZip bundles multi-file output. No file is
 * ever uploaded.
 */

(function () {
  'use strict';

  // --- Constants ---
  const PDF_WORKER = 'lib/pdf.worker.min.js';

  // Page sizes in PDF points.
  const PAGE_SIZES = {
    a4: [595.28, 841.89],
    letter: [612, 792],
  };

  // --- State ---
  const state = {
    // Merge
    mergeFiles: [],
    mergeOrder: 'as-is',

    // Organize: an ordered list of page descriptors.
    // { docIndex, pageIndex, rotation, deleted, sourceName }
    organizePages: [],
    organizeDocs: [],
    organizeSaveMode: 'edited',

    // Convert
    imageFiles: [],
    imagePageSize: 'a4',
    imageFit: 'contain',
    imageMargin: 36,

    pdf2imgFile: null,
    pdf2imgDpi: 150,
    pdf2imgFormat: 'image/png',

    // Annotate
    annotateDoc: null,      // pdf-lib PDFDocument
    annotateBytes: null,    // original bytes
    annotatePages: [],      // pdf.js page proxies
    annotatePageIndex: 0,
    annotateTool: 'text',
    annotateSigBytes: null,
    annotateStamps: [],     // pending placements, applied on save
  };

  // --- DOM Elements ---
  const el = {};
  function cacheEls() {
    const ids = [
      'theme-toggle-btn', 'theme-icon-light', 'theme-icon-dark',
      'toast', 'toast-message',
      'merge-count-badge', 'merge-add-btn', 'merge-dropzone', 'merge-file-input',
      'merge-file-list', 'merge-output-name', 'merge-btn', 'merge-note',
      'merge-bookmarks',
      'organize-count-badge', 'organize-add-btn', 'organize-clear-btn',
      'organize-dropzone', 'organize-file-input', 'organize-page-grid',
      'organize-range-block', 'organize-range-input', 'organize-output-name',
      'organize-save-btn', 'organize-note',
      'img-dropzone', 'img-file-input', 'img-file-list', 'img-margin',
      'img-to-pdf-btn',
      'pdf2img-dropzone', 'pdf2img-file-input', 'pdf2img-file-hint', 'pdf2img-btn',
      'annotate-count-badge', 'annotate-add-btn', 'annotate-dropzone',
      'annotate-file-input', 'annotate-prev-btn', 'annotate-next-btn',
      'annotate-page-label', 'annotate-stage', 'annotate-canvas', 'annotate-hint',
      'annotate-text-input', 'annotate-text-size', 'annotate-text-color',
      'annotate-text-font', 'annotate-sig-input', 'annotate-sig-width',
      'annotate-sig-opacity', 'annotate-stamp-text', 'annotate-stamp-size',
      'annotate-stamp-opacity', 'annotate-whiteout-color', 'annotate-watermark',
      'annotate-watermark-text', 'annotate-pagenumbers',
      'annotate-page-wide-btn', 'annotate-save-btn',
      'opts-text', 'opts-signature', 'opts-stamp', 'opts-whiteout', 'opts-page',
    ];
    ids.forEach(id => { el[id] = document.getElementById(id); });
  }

  // --- Theme ---
  function initTheme() {
    const apply = isDark => {
      document.documentElement.classList.toggle('dark', isDark);
      el['theme-icon-light'].style.display = isDark ? 'none' : 'block';
      el['theme-icon-dark'].style.display = isDark ? 'block' : 'none';
    };

    const saved = localStorage.getItem('theme-mode');
    const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    apply(saved ? saved === 'dark' : prefersDark);

    el['theme-toggle-btn'].addEventListener('click', () => {
      const isDark = document.documentElement.classList.contains('dark');
      apply(!isDark);
      localStorage.setItem('theme-mode', !isDark ? 'dark' : 'light');
    });

    window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', e => {
      if (!localStorage.getItem('theme-mode')) apply(e.matches);
    });
  }

  // --- Toast ---
  let toastTimer = null;
  function showToast(message, isError) {
    el['toast-message'].textContent = message;
    el.toast.classList.toggle('is-error', !!isError);
    el.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove('show'), isError ? 5200 : 2800);
  }

  // --- Small helpers ---
  function formatBytes(bytes) {
    if (!bytes) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return `${(bytes / Math.pow(1024, i)).toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
  }

  function safeName(name) {
    return (name || 'document').replace(/\.pdf$/i, '').replace(/[^\w\-. ]+/g, '_').trim() || 'document';
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    // Give the browser a moment to start the download before revoking.
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function bytesToBlob(bytes, type) {
    return new Blob([bytes], { type: type || 'application/pdf' });
  }

  /** An SVG icon markup used inside the generated lists. */
  function icon(name) {
    const paths = {
      trash: '<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>',
      up: '<line x1="12" y1="19" x2="12" y2="5"></line><polyline points="5 12 12 5 19 12"></polyline>',
      down: '<line x1="12" y1="5" x2="12" y2="19"></line><polyline points="19 12 12 19 5 12"></polyline>',
      rotate: '<polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path>',
      file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline>',
      left: '<polyline points="15 18 9 12 15 6"></polyline>',
      right: '<polyline points="9 18 15 12 9 6"></polyline>',
      undo: '<polyline points="9 14 4 9 9 4"></polyline><path d="M20 20v-7a4 4 0 0 0-4-4H4"></path>',
    };
    return `<svg class="icon" viewBox="0 0 24 24">${paths[name] || ''}</svg>`;
  }

  /** Wires a dropzone + hidden input so they work by click or by drag. */
  function wireDropzone(dropzone, input, onFiles) {
    // The dropzone gets out of the way once there is something to show.
    dropzone.dataset.empty = 'true';

    dropzone.addEventListener('click', () => input.click());
    dropzone.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        input.click();
      }
    });

    input.addEventListener('change', () => {
      if (input.files && input.files.length) onFiles(Array.from(input.files));
      input.value = '';
    });

    ['dragenter', 'dragover'].forEach(type => {
      dropzone.addEventListener(type, e => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.add('is-dragover');
      });
    });

    ['dragleave', 'drop'].forEach(type => {
      dropzone.addEventListener(type, e => {
        e.preventDefault();
        e.stopPropagation();
        dropzone.classList.remove('is-dragover');
      });
    });

    dropzone.addEventListener('drop', e => {
      const files = Array.from(e.dataTransfer.files || []);
      if (files.length) onFiles(files);
    });
  }

  /** Runs a task with the button in a busy state, reporting failures. */
  async function withBusy(button, label, task) {
    const original = button.innerHTML;
    button.classList.add('is-busy');
    button.disabled = true;
    button.textContent = label;
    try {
      await task();
    } catch (err) {
      console.error(err);
      showToast(err && err.message ? err.message : 'Something went wrong.', true);
    } finally {
      button.classList.remove('is-busy');
      button.innerHTML = original;
      button.disabled = false;
    }
  }

  // --- PDF.js ---
  function initPdfJs() {
    if (window.pdfjsLib) {
      pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;
    }
  }

  /** Loads a PDF with PDF.js and returns { pdf, pages }. */
  async function openWithPdfJs(bytes) {
    const task = pdfjsLib.getDocument({ data: bytes.slice() });
    const pdf = await task.promise;
    const pages = [];
    for (let i = 1; i <= pdf.numPages; i++) {
      pages.push(await pdf.getPage(i));
    }
    return { pdf, pages };
  }

  /**
   * Renders one PDF.js page onto a canvas at the given scale.
   * Returns the viewport so callers can map clicks back to PDF space.
   */
  async function renderPage(page, canvas, scale) {
    const viewport = page.getViewport({ scale });
    const dpr = window.devicePixelRatio || 1;

    canvas.width = Math.ceil(viewport.width * dpr);
    canvas.height = Math.ceil(viewport.height * dpr);
    canvas.style.width = `${viewport.width}px`;
    canvas.style.height = `${viewport.height}px`;

    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    // PDF pages can have transparency; a white backdrop keeps them readable.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, viewport.width, viewport.height);

    const renderTask = page.render({ canvasContext: ctx, viewport });
    await renderTask.promise;
    return viewport;
  }

  /**
   * Converts a click position on a rendered canvas into PDF user-space
   * coordinates (origin at the bottom-left of the CropBox).
   *
   * PDF.js maps PDF space to canvas space with viewport.transform, so the
   * inverse of that matrix is what we need. The y axis is flipped as part of
   * that inverse — it must not be flipped a second time here.
   */
  function canvasToPdf(cx, cy, viewport, cropBox) {
    const [a, b, c, d, e, f] = viewport.transform;
    const det = a * d - b * c;

    if (!det) {
      // Degenerate transform; fall back to a plain scale.
      const scale = viewport.scale || 1;
      return { x: cropBox.x + cx / scale, y: cropBox.y + cropBox.height - cy / scale };
    }

    const ia = d / det, ib = -b / det, ic = -c / det, id = a / det;
    const px = cx - e, py = cy - f;

    return {
      x: cropBox.x + (ia * px + ic * py),
      y: cropBox.y + (ib * px + id * py),
    };
  }

  /** The CropBox of a PDF.js page, falling back to the MediaBox. */
  function pageBox(page) {
    const box = page.view || (page.getCropBox && page.getCropBox());
    if (box && box.width && box.height) {
      return { x: box.x || 0, y: box.y || 0, width: box.width, height: box.height };
    }
    const view = page.view || [0, 0, 1, 1];
    const [x0, y0, x1, y1] = view;
    return { x: x0, y: y0, width: Math.abs(x1 - x0), height: Math.abs(y1 - y0) };
  }

  // --- pdf-lib helpers ---
  async function loadPdfLib(bytes) {
    try {
      return await PDFLib.PDFDocument.load(bytes, { ignoreEncryption: false });
    } catch (err) {
      if (err && err.name === 'EncryptedPDFError') {
        throw new Error('This PDF is password-protected. Decrypt it before using it here.');
      }
      throw err;
    }
  }

  /** Rebuilds a document from a list of {doc, index} page references. */
  async function buildFromPages(refs, outDoc) {
    const out = outDoc || await PDFLib.PDFDocument.create();
    // Pages are copied per source document so a document with many pages
    // is only walked once.
    const grouped = new Map();
    refs.forEach(ref => {
      const key = ref.docId;
      if (!grouped.has(key)) grouped.set(key, { doc: ref.doc, indices: [] });
      grouped.get(key).indices.push(ref.index);
    });

    for (const group of grouped.values()) {
      const copied = await out.copyPages(group.doc, group.indices);
      copied.forEach(p => out.addPage(p));
    }
    return out;
  }

  // =====================================================================
  // MERGE
  // =====================================================================
  function renderMergeList() {
    el['merge-file-list'].innerHTML = '';
    el['merge-count-badge'].textContent = `${state.mergeFiles.length} file${state.mergeFiles.length === 1 ? '' : 's'}`;

    state.mergeFiles.forEach((file, index) => {
      const li = document.createElement('li');
      li.className = 'file-item';

      const name = document.createElement('span');
      name.className = 'file-name';
      name.textContent = file.name;
      name.title = file.name;

      const meta = document.createElement('span');
      meta.className = 'file-meta';
      meta.textContent = file.pageCount ? `${file.pageCount} pp · ${formatBytes(file.size)}` : formatBytes(file.size);

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'icon-btn';
      up.title = 'Move up';
      up.innerHTML = icon('up');
      up.addEventListener('click', () => {
        if (index === 0) return;
        [state.mergeFiles[index - 1], state.mergeFiles[index]] = [state.mergeFiles[index], state.mergeFiles[index - 1]];
        renderMergeList();
      });

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'icon-btn';
      down.title = 'Move down';
      down.innerHTML = icon('down');
      down.addEventListener('click', () => {
        if (index === state.mergeFiles.length - 1) return;
        [state.mergeFiles[index + 1], state.mergeFiles[index]] = [state.mergeFiles[index], state.mergeFiles[index + 1]];
        renderMergeList();
      });

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn';
      remove.title = 'Remove';
      remove.innerHTML = icon('trash');
      remove.addEventListener('click', () => {
        state.mergeFiles.splice(index, 1);
        renderMergeList();
      });

      li.appendChild(name);
      li.appendChild(meta);
      li.appendChild(up);
      li.appendChild(down);
      li.appendChild(remove);
      el['merge-file-list'].appendChild(li);
    });

    el['merge-btn'].disabled = state.mergeFiles.length === 0;
  }

  async function addMergeFiles(files) {
    const pdfs = files.filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!pdfs.length) {
      showToast('Please choose PDF files.', true);
      return;
    }

    for (const file of pdfs) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await loadPdfLib(bytes);
        state.mergeFiles.push({
          name: file.name,
          size: file.size,
          bytes,
          doc,
          pageCount: doc.getPageCount(),
        });
      } catch (err) {
        showToast(`${file.name}: ${err.message || 'could not be read.'}`, true);
      }
    }
    renderMergeList();
  }

  async function runMerge() {
    const files = state.mergeOrder === 'reverse' ? state.mergeFiles.slice().reverse() : state.mergeFiles;

    const out = await PDFLib.PDFDocument.create();
    let hasForms = false;

    for (const file of files) {
      // Flatten interactive forms first so their values are baked into the
      // page appearance rather than dropped by the copy.
      let source = file.doc;
      if (source.getForm().getFields().length > 0) {
        hasForms = true;
        const flat = await PDFLib.PDFDocument.load(file.bytes);
        flat.getForm().flatten({ updateFieldAppearances: true });
        source = flat;
      }

      const copied = await out.copyPages(source, source.getPageIndices());
      copied.forEach(p => out.addPage(p));
    }

    if (el['merge-bookmarks'].checked) {
      const outline = out.context.obj({
        Type: 'Outlines',
        First: null,
        Last: null,
        Count: 0,
      });
      let first = null;
      let previous = null;

      files.forEach(file => {
        const item = out.context.obj({
          Title: PDFLib.PDFHexString.fromText(file.name),
          Parent: outline,
          Dest: [out.getPage(0).ref, PDFLib.PDFName.of('Fit')],
        });
        if (first === null) first = item;
        if (previous) {
          previous.set(PDFLib.PDFName.of('Next'), item);
          item.set(PDFLib.PDFName.of('Prev'), previous);
        }
        previous = item;
      });

      if (first) {
        outline.set(PDFLib.PDFName.of('First'), first);
        outline.set(PDFLib.PDFName.of('Last'), previous);
        outline.set(PDFLib.PDFName.of('Count'), files.length);
        out.catalog.set(PDFLib.PDFName.of('Outlines'), out.context.register(outline));
      }
    }

    const bytes = await out.save({ useObjectStreams: true });
    const name = safeName(el['merge-output-name'].value) || 'merged';
    downloadBlob(bytesToBlob(bytes), `${name}.pdf`);

    showToast(hasForms
      ? `Merged ${out.getPageCount()} pages. Form fields were flattened into the pages.`
      : `Merged ${out.getPageCount()} pages.`);
  }

  // =====================================================================
  // ORGANIZE
  // =====================================================================
  function renderOrganizeGrid() {
    const grid = el['organize-page-grid'];
    grid.innerHTML = '';

    const live = state.organizePages.filter(p => !p.deleted);
    el['organize-count-badge'].textContent = state.organizePages.length
      ? `${live.length} of ${state.organizePages.length} pages`
      : 'No document';
    el['organize-dropzone'].dataset.empty = state.organizePages.length ? 'false' : 'true';
    el['organize-save-btn'].disabled = state.organizePages.length === 0;
    el['organize-clear-btn'].disabled = state.organizePages.length === 0;

    state.organizePages.forEach((page, index) => {
      const thumb = document.createElement('div');
      thumb.className = 'page-thumb' + (page.deleted ? ' is-deleted' : '');
      thumb.dataset.index = String(index);
      thumb.tabIndex = 0;
      thumb.setAttribute('role', 'group');
      thumb.setAttribute('aria-label', `Page ${index + 1}`);

      const wrap = document.createElement('div');
      wrap.className = 'page-canvas-wrap';
      const canvas = document.createElement('canvas');
      wrap.appendChild(canvas);
      thumb.appendChild(wrap);

      const bar = document.createElement('div');
      bar.className = 'page-thumb-bar';

      const label = document.createElement('span');
      label.className = 'page-index';
      // The label shows where the page came from, so the order can still be
      // read after the pages are rearranged.
      const source = page.sourceName && state.organizeDocs.length > 1
        ? `${state.organizeDocs[page.docIndex].name.replace(/\.pdf$/i, '').slice(0, 6)} p${page.pageIndex + 1}`
        : `p${page.pageIndex + 1}`;
      label.textContent = `${source}${page.rotation ? ` · ${page.rotation}°` : ''}`;
      label.title = `Position ${index + 1} — page ${page.pageIndex + 1} of ${page.sourceName}`;
      bar.appendChild(label);

      const up = document.createElement('button');
      up.type = 'button';
      up.className = 'icon-btn';
      up.title = 'Move left';
      up.innerHTML = icon('left');
      up.addEventListener('click', () => moveOrganizePage(index, index - 1));

      const down = document.createElement('button');
      down.type = 'button';
      down.className = 'icon-btn';
      down.title = 'Move right';
      down.innerHTML = icon('down');
      down.innerHTML = icon('right');
      down.addEventListener('click', () => moveOrganizePage(index, index + 1));

      const rotate = document.createElement('button');
      rotate.type = 'button';
      rotate.className = 'icon-btn';
      rotate.title = 'Rotate 90° clockwise';
      rotate.innerHTML = icon('rotate');
      rotate.addEventListener('click', () => {
        page.rotation = (page.rotation + 90) % 360;
        renderOrganizeGrid();
      });

      const del = document.createElement('button');
      del.type = 'button';
      del.className = 'icon-btn';
      del.title = page.deleted ? 'Restore page' : 'Delete page';
      del.innerHTML = icon(page.deleted ? 'undo' : 'trash');
      del.addEventListener('click', () => {
        page.deleted = !page.deleted;
        renderOrganizeGrid();
      });

      bar.appendChild(up);
      bar.appendChild(down);
      bar.appendChild(rotate);
      bar.appendChild(del);
      thumb.appendChild(bar);

      grid.appendChild(thumb);

      // The preview is drawn from the thumbnail of the source page.
      const sourceDoc = state.organizeDocs[page.docIndex];
      if (sourceDoc) {
        const cached = sourceDoc.thumbs[page.pageIndex];
        if (cached) {
          canvas.width = cached.width;
          canvas.height = cached.height;
          canvas.getContext('2d').drawImage(cached, 0, 0);
        } else {
          sourceDoc.thumbs[page.pageIndex] = canvas;
          renderThumb(sourceDoc, page.pageIndex, canvas, page.rotation);
        }
      }
    });

    setupOrganizeDrag();
  }

  async function renderThumb(source, pageIndex, canvas, rotation) {
    try {
      const page = await source.pdf.getPage(pageIndex + 1);
      const base = page.getViewport({ scale: 1 });
      const scale = 150 / base.height;
      let viewport = page.getViewport({ scale });

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = Math.ceil(viewport.width * dpr);
      canvas.height = Math.ceil(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;

      const ctx = canvas.getContext('2d');
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, viewport.width, viewport.height);

      if (rotation) {
        // Rotate about the centre of the page.
        ctx.translate(viewport.width / 2, viewport.height / 2);
        ctx.rotate((rotation * Math.PI) / 180);
        ctx.translate(-viewport.width / 2, -viewport.height / 2);
      }

      await page.render({ canvasContext: ctx, viewport }).promise;
    } catch (err) {
      console.error('thumbnail failed', err);
    }
  }

  function moveOrganizePage(from, to) {
    if (to < 0 || to >= state.organizePages.length) return;
    const [page] = state.organizePages.splice(from, 1);
    state.organizePages.splice(to, 0, page);
    renderOrganizeGrid();
  }

  async function addOrganizeFiles(files) {
    const pdfs = files.filter(f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf');
    if (!pdfs.length) {
      showToast('Please choose a PDF file.', true);
      return;
    }

    for (const file of pdfs) {
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const doc = await loadPdfLib(bytes);
        const { pdf } = await openWithPdfJs(bytes);

        const docIndex = state.organizeDocs.length;
        state.organizeDocs.push({ name: file.name, bytes, doc, pdf, thumbs: [] });

        for (let i = 0; i < doc.getPageCount(); i++) {
          state.organizePages.push({
            docIndex,
            pageIndex: i,
            rotation: 0,
            deleted: false,
            sourceName: file.name,
          });
        }
      } catch (err) {
        showToast(`${file.name}: ${err.message || 'could not be read.'}`, true);
      }
    }

    renderOrganizeGrid();
  }

  /** Parses a page range such as "2-5, 8" into zero-based indices. */
  function parseRange(text, total) {
    const parts = String(text).split(',').map(s => s.trim()).filter(Boolean);
    const indices = [];

    for (const part of parts) {
      const m = part.match(/^(\d+)\s*-\s*(\d+)$/);
      if (m) {
        const from = parseInt(m[1], 10);
        const to = parseInt(m[2], 10);
        if (from < 1 || to < 1 || from > total || to > total) {
          throw new Error(`"${part}" is outside the 1–${total} page range.`);
        }
        for (let i = Math.min(from, to); i <= Math.max(from, to); i++) indices.push(i - 1);
      } else if (/^\d+$/.test(part)) {
        const n = parseInt(part, 10);
        if (n < 1 || n > total) throw new Error(`Page ${n} is outside the 1–${total} page range.`);
        indices.push(n - 1);
      } else {
        throw new Error(`"${part}" is not a page number or range.`);
      }
    }

    if (!indices.length) throw new Error('Enter at least one page number.');
    return indices;
  }

  /** Builds a pdf-lib document from the current (non-deleted) page order. */
  async function buildOrganizeDocument(indices) {
    const refs = indices.map(i => {
      const page = state.organizePages[i];
      return { doc: state.organizeDocs[page.docIndex].doc, index: page.pageIndex, docId: page.docIndex };
    });
    return buildFromPages(refs);
  }

  async function runOrganizeSave() {
    const liveIndices = state.organizePages
      .map((p, i) => (p.deleted ? -1 : i))
      .filter(i => i !== -1);

    if (!liveIndices.length) throw new Error('Every page is deleted — nothing to save.');

    const baseName = safeName(el['organize-output-name'].value) || 'edited';

    if (state.organizeSaveMode === 'edited') {
      const out = await buildOrganizeDocument(liveIndices);
      applyRotations(out, liveIndices);
      const bytes = await out.save({ useObjectStreams: true });
      downloadBlob(bytesToBlob(bytes), `${baseName}.pdf`);
      showToast(`Saved ${out.getPageCount()} pages.`);
      return;
    }

    if (state.organizeSaveMode === 'range') {
      const wanted = parseRange(el['organize-range-input'].value, liveIndices.length)
        .map(i => liveIndices[i]);
      const out = await buildOrganizeDocument(wanted);
      applyRotations(out, wanted);
      const bytes = await out.save({ useObjectStreams: true });
      downloadBlob(bytesToBlob(bytes), `${baseName}.pdf`);
      showToast(`Saved ${out.getPageCount()} pages from the range.`);
      return;
    }

    // Every page separately, bundled into a zip.
    const zip = new JSZip();
    for (let i = 0; i < liveIndices.length; i++) {
      const out = await buildOrganizeDocument([liveIndices[i]]);
      applyRotations(out, [liveIndices[i]]);
      const bytes = await out.save({ useObjectStreams: true });
      zip.file(`${baseName}-page-${String(i + 1).padStart(3, '0')}.pdf`, bytes);
    }
    const blob = await zip.generateAsync({ type: 'blob' });
    downloadBlob(blob, `${baseName}-pages.zip`);
    showToast(`Split ${liveIndices.length} pages into a zip.`);
  }

  /** Applies the per-page rotation to the copied pages of an output doc. */
  function applyRotations(out, indices) {
    indices.forEach((pageIndex, outIndex) => {
      const page = state.organizePages[pageIndex];
      if (!page.rotation) return;
      const target = out.getPage(outIndex);
      target.setRotation(PDFLib.degrees(page.rotation));
    });
  }

  /**
   * Drag-and-drop reordering using Pointer Events, which work on both
   * desktop and touch screens (native HTML5 drag events do not fire on
   * touch devices).
   */
  function setupOrganizeDrag() {
    const grid = el['organize-page-grid'];
    let drag = null;

    grid.querySelectorAll('.page-thumb').forEach(thumb => {
      thumb.addEventListener('pointerdown', onPointerDown);
    });

    function onPointerDown(e) {
      if (e.button !== undefined && e.button !== 0) return;
      // Ignore presses on the buttons inside the thumbnail.
      if (e.target.closest('.icon-btn')) return;

      const thumb = e.currentTarget;
      const index = Number(thumb.dataset.index);

      drag = {
        thumb,
        index,
        startX: e.clientX,
        startY: e.clientY,
        pointerId: e.pointerId,
        active: false,
        placeholder: null,
        ghost: null,
      };

      thumb.setPointerCapture(e.pointerId);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);
      window.addEventListener('pointercancel', onPointerUp);
    }

    function onPointerMove(e) {
      if (!drag) return;

      if (!drag.active) {
        // Wait for a real drag before hijacking the pointer, so that taps
        // and normal scrolling still work.
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;

        drag.active = true;
        drag.thumb.classList.add('is-dragging');

        drag.ghost = drag.thumb.cloneNode(true);
        drag.ghost.classList.add('drag-ghost');
        drag.ghost.classList.remove('is-dragging');
        const canvas = drag.ghost.querySelector('canvas');
        if (canvas) canvas.style.width = '100%';
        document.body.appendChild(drag.ghost);

        drag.placeholder = document.createElement('div');
        drag.placeholder.className = 'drop-placeholder';
      }

      e.preventDefault();

      drag.ghost.style.left = `${e.clientX - 55}px`;
      drag.ghost.style.top = `${e.clientY - 40}px`;

      // Work out where the page should land by looking at the element
      // under the pointer and comparing against its middle.
      const grid = el['organize-page-grid'];
      const under = document.elementFromPoint(e.clientX, e.clientY);
      const target = under && under.closest ? under.closest('.page-thumb') : null;

      if (target && target !== drag.thumb) {
        const rect = target.getBoundingClientRect();
        const after = e.clientY > rect.top + rect.height / 2;
        const ref = after ? target.nextSibling : target;
        if (ref !== drag.placeholder) {
          grid.insertBefore(drag.placeholder, ref);
        }
      } else if (!target) {
        // Over empty space: put it at the end.
        if (grid.lastElementChild !== drag.placeholder) {
          grid.appendChild(drag.placeholder);
        }
      }
    }

    function onPointerUp() {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);

      if (!drag) return;

      if (drag.active) {
        const grid = el['organize-page-grid'];
        const children = Array.from(grid.children);
        const insertAt = children.indexOf(drag.placeholder);

        if (insertAt !== -1) {
          // Map the placeholder position back onto the page list, ignoring
          // the dragged thumbnail which is still in the grid.
          const others = state.organizePages.filter((_, i) => i !== drag.index);
          const targetIndex = Math.min(insertAt, others.length);
          others.splice(targetIndex, 0, state.organizePages[drag.index]);
          state.organizePages = others;
        }

        if (drag.ghost) drag.ghost.remove();
        if (drag.placeholder) drag.placeholder.remove();
        drag.thumb.classList.remove('is-dragging');
        renderOrganizeGrid();
      }

      drag = null;
    }
  }

  // =====================================================================
  // CONVERT
  // =====================================================================
  function renderImageList() {
    el['img-file-list'].innerHTML = '';

    state.imageFiles.forEach((file, index) => {
      const li = document.createElement('li');
      li.className = 'file-item';

      const name = document.createElement('span');
      name.className = 'file-name';
      name.textContent = file.name;
      name.title = file.name;

      const meta = document.createElement('span');
      meta.className = 'file-meta';
      meta.textContent = formatBytes(file.size);

      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'icon-btn';
      remove.title = 'Remove';
      remove.innerHTML = icon('trash');
      remove.addEventListener('click', () => {
        state.imageFiles.splice(index, 1);
        renderImageList();
      });

      li.appendChild(name);
      li.appendChild(meta);
      li.appendChild(remove);
      el['img-file-list'].appendChild(li);
    });

    el['img-to-pdf-btn'].disabled = state.imageFiles.length === 0;
  }

  async function addImageFiles(files) {
    const images = files.filter(f => /^image\/(jpeg|png)$/.test(f.type) || /\.(jpe?g|png)$/i.test(f.name));
    if (!images.length) {
      showToast('Please choose JPG or PNG images.', true);
      return;
    }
    images.forEach(file => state.imageFiles.push({ name: file.name, size: file.size, file }));
    renderImageList();
  }

  /**
   * Decodes an image through the browser so that EXIF orientation is applied
   * and every file becomes a plain PNG. pdf-lib ignores EXIF and rejects
   * progressive or CMYK JPEGs, so normalising here avoids both problems.
   */
  async function normalizeImage(file) {
    let bitmap;
    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (err) {
      bitmap = await createImageBitmap(file);
    }

    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close && bitmap.close();

    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return { bytes, width: canvas.width, height: canvas.height };
  }

  async function runImagesToPdf() {
    const out = await PDFLib.PDFDocument.create();
    const margin = Math.max(0, Number(el['img-margin'].value) || 0);

    for (const entry of state.imageFiles) {
      const img = await normalizeImage(entry.file);
      const embedded = await out.embedPng(img.bytes);

      let pageW;
      let pageH;

      if (state.imagePageSize === 'fit') {
        // A page exactly the size of the image, at 72dpi.
        pageW = embedded.width;
        pageH = embedded.height;
      } else {
        [pageW, pageH] = PAGE_SIZES[state.imagePageSize];
      }

      const page = out.addPage([pageW, pageH]);

      const boxW = Math.max(1, pageW - margin * 2);
      const boxH = Math.max(1, pageH - margin * 2);
      const scale = state.imageFit === 'cover'
        ? Math.max(boxW / embedded.width, boxH / embedded.height)
        : Math.min(boxW / embedded.width, boxH / embedded.height);

      const w = embedded.width * scale;
      const h = embedded.height * scale;

      page.drawImage(embedded, {
        x: (pageW - w) / 2,
        y: (pageH - h) / 2,
        width: w,
        height: h,
      });
    }

    const bytes = await out.save({ useObjectStreams: true });
    downloadBlob(bytesToBlob(bytes), 'images.pdf');
    showToast(`Created a ${out.getPageCount()}-page PDF.`);
  }

  async function addPdf2ImgFile(file) {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showToast('Please choose a PDF file.', true);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await loadPdfLib(bytes);
      state.pdf2imgFile = { name: file.name, bytes, doc, pageCount: doc.getPageCount() };
      el['pdf2img-file-hint'].textContent = `${file.name} — ${doc.getPageCount()} page${doc.getPageCount() === 1 ? '' : 's'}`;
      el['pdf2img-dropzone'].dataset.empty = 'false';
      el['pdf2img-btn'].disabled = false;
    } catch (err) {
      showToast(`${file.name}: ${err.message || 'could not be read.'}`, true);
    }
  }

  async function runPdfToImages() {
    if (!state.pdf2imgFile) throw new Error('Choose a PDF first.');

    const { pdf } = await openWithPdfJs(state.pdf2imgFile.bytes);
    const scale = state.pdf2imgDpi / 72;
    const isJpeg = state.pdf2imgFormat === 'image/jpeg';
    const outputs = [];

    for (let i = 1; i <= pdf.numPages; i++) {
      const page = await pdf.getPage(i);
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);

      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      await page.render({ canvasContext: ctx, viewport }).promise;

      const blob = await new Promise(resolve => canvas.toBlob(resolve, state.pdf2imgFormat, isJpeg ? 0.92 : undefined));
      outputs.push({
        name: `${safeName(state.pdf2imgFile.name)}-page-${String(i).padStart(3, '0')}.${isJpeg ? 'jpg' : 'png'}`,
        blob,
      });
    }

    if (outputs.length === 1) {
      downloadBlob(outputs[0].blob, outputs[0].name);
    } else {
      const zip = new JSZip();
      outputs.forEach(o => zip.file(o.name, o.blob));
      const blob = await zip.generateAsync({ type: 'blob' });
      downloadBlob(blob, `${safeName(state.pdf2imgFile.name)}-images.zip`);
    }

    showToast(`Exported ${outputs.length} image${outputs.length === 1 ? '' : 's'}.`);
  }

  // =====================================================================
  // ANNOTATE
  // =====================================================================
  async function addAnnotateFile(file) {
    if (!/\.pdf$/i.test(file.name) && file.type !== 'application/pdf') {
      showToast('Please choose a PDF file.', true);
      return;
    }
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const doc = await loadPdfLib(bytes);
      const { pdf, pages } = await openWithPdfJs(bytes);

      state.annotateBytes = bytes;
      state.annotateDoc = doc;
      state.annotatePdf = pdf;
      state.annotatePages = pages;
      state.annotatePageIndex = 0;
      state.annotateStamps = [];

      el['annotate-count-badge'].textContent = `${pages.length} page${pages.length === 1 ? '' : 's'}`;
      el['annotate-dropzone'].dataset.empty = 'false';
      el['annotate-save-btn'].disabled = false;
      el['annotate-page-wide-btn'].disabled = false;
      el['annotate-hint'].textContent = 'Click on the page to place the current tool.';

      await renderAnnotatePage();
      // Bring the page into view so it is ready to be clicked on.
      el['annotate-stage'].scrollIntoView({ behavior: 'smooth', block: 'center' });
    } catch (err) {
      showToast(`${file.name}: ${err.message || 'could not be read.'}`, true);
    }
  }

  async function renderAnnotatePage() {
    if (!state.annotatePages.length) return;

    const page = state.annotatePages[state.annotatePageIndex];
    const base = page.getViewport({ scale: 1 });
    const stage = el['annotate-stage'];
    const canvas = el['annotate-canvas'];

    const maxWidth = Math.max(320, stage.clientWidth - 32);

    // The page is scaled to fit what is actually left of the viewport below
    // the top of the stage, so that the whole page stays clickable without
    // the user having to scroll.
    const stageTop = stage.getBoundingClientRect().top + window.scrollY;
    const roomBelow = window.innerHeight - (stageTop - window.scrollY) - 40;
    const maxHeight = Math.max(280, Math.min(820, roomBelow));

    const scale = Math.min(1.6, maxWidth / base.width, maxHeight / base.height);

    await renderPage(page, canvas, scale);

    el['annotate-page-label'].textContent = `${state.annotatePageIndex + 1} / ${state.annotatePages.length}`;
    el['annotate-prev-btn'].disabled = state.annotatePageIndex === 0;
    el['annotate-next-btn'].disabled = state.annotatePageIndex >= state.annotatePages.length - 1;
  }

  async function onAnnotateCanvasClick(e) {
    if (!state.annotatePages.length) return;

    const canvas = el['annotate-canvas'];
    const rect = canvas.getBoundingClientRect();
    const page = state.annotatePages[state.annotatePageIndex];

    // Work in CSS pixels; the device pixel ratio only sharpens the canvas.
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    const viewport = page.getViewport({ scale: 1 });
    const box = pageBox(page);

    // The canvas was drawn at a certain scale; recover it from its size.
    const scale = canvas.clientWidth / viewport.width;
    const scaled = page.getViewport({ scale });

    const point = canvasToPdf(cx, cy, scaled, box);
    const tool = state.annotateTool;

    if (tool === 'text') {
      const text = el['annotate-text-input'].value.trim();
      if (!text) {
        showToast('Type some text first.', true);
        return;
      }
      state.annotateStamps.push({ kind: 'text', pageIndex: state.annotatePageIndex, x: point.x, y: point.y, text, size: Number(el['annotate-text-size'].value) || 14, color: el['annotate-text-color'].value, font: el['annotate-text-font'].value });
      showToast('Text placed.');
    } else if (tool === 'signature') {
      if (!state.annotateSigBytes) {
        showToast('Choose a signature image first.', true);
        return;
      }
      state.annotateStamps.push({ kind: 'signature', pageIndex: state.annotatePageIndex, x: point.x, y: point.y, width: Number(el['annotate-sig-width'].value) || 180, opacity: Number(el['annotate-sig-opacity'].value) || 1 });
      showToast('Signature placed.');
    } else if (tool === 'stamp') {
      const text = el['annotate-stamp-text'].value.trim();
      if (!text) {
        showToast('Enter some stamp text.', true);
        return;
      }
      state.annotateStamps.push({ kind: 'stamp', pageIndex: state.annotatePageIndex, x: point.x, y: point.y, text, size: Number(el['annotate-stamp-size'].value) || 36, opacity: Number(el['annotate-stamp-opacity'].value) || 0.25 });
      showToast('Stamp placed.');
    } else if (tool === 'whiteout') {
      state.annotateStamps.push({ kind: 'whiteout', pageIndex: state.annotatePageIndex, x: point.x, y: point.y, color: el['annotate-whiteout-color'].value, size: 28 });
      showToast('Whiteout placed.');
    }

    await drawPendingStamps();
  }

  /** Draws the pending placements over the preview so they are visible. */
  async function drawPendingStamps() {
    const canvas = el['annotate-canvas'];
    if (!state.annotatePages.length) return;

    const page = state.annotatePages[state.annotatePageIndex];
    const box = pageBox(page);
    const viewport = page.getViewport({ scale: 1 });
    const scale = canvas.clientWidth / viewport.width;

    // Redraw the page, then overlay the placements.
    await renderPage(page, canvas, scale);
    const ctx = canvas.getContext('2d');

    const dpr = window.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    state.annotateStamps
      .filter(s => s.pageIndex === state.annotatePageIndex)
      .forEach(s => {
        // PDF space -> canvas space, using the same matrix PDF.js uses.
        const [a, b, c, d, e, f] = viewport.transform;
        const tx = a * (s.x - box.x) + c * (s.y - box.y) + e;
        const ty = b * (s.x - box.x) + d * (s.y - box.y) + f;
        const px = tx * scale;
        const py = ty * scale;

        ctx.save();
        if (s.kind === 'text') {
          ctx.fillStyle = s.color;
          ctx.font = `${s.size * scale}px ${s.font === 'TimesRoman' ? 'Times' : s.font === 'Courier' ? 'Courier' : 'Helvetica'}, sans-serif`;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(s.text, px, py);
        } else if (s.kind === 'stamp') {
          ctx.globalAlpha = s.opacity;
          ctx.fillStyle = '#18181b';
          ctx.font = `bold ${s.size * scale}px Helvetica, sans-serif`;
          ctx.textBaseline = 'alphabetic';
          ctx.fillText(s.text, px, py);
        } else if (s.kind === 'whiteout') {
          ctx.fillStyle = s.color;
          ctx.fillRect(px, py - s.size * scale, s.size * scale * 4, s.size * scale);
        }
        ctx.restore();
      });
  }

  async function runAnnotateSave() {
    if (!state.annotateDoc) throw new Error('Add a PDF first.');

    const doc = state.annotateDoc;
    const fonts = {};

    // Embed a font for each family that was actually used.
    const needed = new Set(state.annotateStamps.filter(s => s.kind === 'text').map(s => s.font));
    needed.add('Helvetica'); // page numbers and watermarks always need one.

    for (const name of needed) {
      const standard = PDFLib.StandardFonts[name] || PDFLib.StandardFonts.Helvetica;
      fonts[name] = await doc.embedFont(standard);
    }

    const pages = doc.getPages();

    for (const stamp of state.annotateStamps) {
      const page = pages[stamp.pageIndex];
      if (!page) continue;
      const { width, height } = page.getSize();

      if (stamp.kind === 'text') {
        const font = fonts[stamp.font] || fonts.Helvetica;
        // drawText anchors on the baseline, so the ascent is subtracted to
        // make the click point the top-left of the text.
        const ascent = font.heightAtSize(stamp.size, { descender: false });
        const textWidth = font.widthOfTextAtSize(stamp.text, stamp.size);
        // Keep the whole word on the page rather than letting it run off
        // the edge.
        const x = Math.min(Math.max(0, stamp.x), Math.max(0, width - textWidth));
        const y = Math.min(Math.max(ascent, stamp.y), height);
        const color = hexToRgb(stamp.color);
        page.drawText(stamp.text, {
          x,
          y: y - ascent,
          size: stamp.size,
          font,
          color,
        });
      } else if (stamp.kind === 'stamp') {
        const font = fonts.Helvetica;
        const ascent = font.heightAtSize(stamp.size, { descender: false });
        const textWidth = font.widthOfTextAtSize(stamp.text, stamp.size);
        page.drawText(stamp.text, {
          x: stamp.x - textWidth / 2,
          y: stamp.y - ascent,
          size: stamp.size,
          font,
          color: PDFLib.rgb(0.1, 0.1, 0.1),
          opacity: stamp.opacity,
          rotate: PDFLib.degrees(0),
        });
      } else if (stamp.kind === 'signature') {
        const image = await doc.embedPng(state.annotateSigBytes);
        const ratio = image.height / image.width;
        // Shrink the signature if it is wider than the page.
        const w = Math.min(stamp.width, width);
        const h = w * ratio;
        // drawImage anchors on the bottom-left, so the height is subtracted.
        const x = Math.min(Math.max(0, stamp.x), Math.max(0, width - w));
        const y = Math.min(Math.max(h, stamp.y), height);
        page.drawImage(image, {
          x,
          y: y - h,
          width: w,
          height: h,
          opacity: stamp.opacity,
        });
      } else if (stamp.kind === 'whiteout') {
        const color = hexToRgb(stamp.color);
        const w = Math.min(stamp.size * 4, width);
        const h = Math.min(stamp.size, height);
        page.drawRectangle({
          x: Math.min(Math.max(0, stamp.x), Math.max(0, width - w)),
          y: Math.min(Math.max(h, stamp.y), height) - h,
          width: w,
          height: h,
          color,
          opacity: 1,
        });
      }
    }

    // Page-wide options.
    if (el['annotate-watermark'].checked) {
      const text = el['annotate-watermark-text'].value.trim() || 'CONFIDENTIAL';
      const font = fonts.Helvetica;
      pages.forEach(page => {
        const { width, height } = page.getSize();
        const size = Math.min(width, height) / 8;
        const textWidth = font.widthOfTextAtSize(text, size);
        page.drawText(text, {
          x: (width - textWidth) / 2,
          y: height / 2,
          size,
          font,
          color: PDFLib.rgb(0.5, 0.5, 0.5),
          opacity: 0.18,
          rotate: PDFLib.degrees(45),
        });
      });
    }

    if (el['annotate-pagenumbers'].checked) {
      const font = fonts.Helvetica;
      const size = 10;
      pages.forEach((page, i) => {
        const { width } = page.getSize();
        const label = `Page ${i + 1} of ${pages.length}`;
        const textWidth = font.widthOfTextAtSize(label, size);
        page.drawText(label, {
          x: (width - textWidth) / 2,
          y: 24,
          size,
          font,
          color: PDFLib.rgb(0.4, 0.4, 0.4),
          opacity: 0.8,
        });
      });
    }

    const bytes = await doc.save({ useObjectStreams: true });
    downloadBlob(bytesToBlob(bytes), `${safeName(state.annotateBytes ? 'annotated' : 'annotated')}.pdf`);
    showToast('Saved the annotated PDF.');
  }

  function hexToRgb(hex) {
    const clean = String(hex || '#000000').replace('#', '');
    const full = clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean;
    const n = parseInt(full, 16);
    return PDFLib.rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  }

  // =====================================================================
  // Tabs & controls
  // =====================================================================
  function initTabs() {
    const buttons = Array.from(document.querySelectorAll('.tab-btn'));

    buttons.forEach(btn => {
      btn.addEventListener('click', () => {
        buttons.forEach(b => {
          const active = b === btn;
          b.classList.toggle('is-active', active);
          b.setAttribute('aria-selected', active ? 'true' : 'false');
          const panel = document.getElementById(`panel-${b.dataset.panel}`);
          panel.classList.toggle('is-active', active);
          panel.hidden = !active;
        });
      });
    });
  }

  /** Groups buttons that share a `data-*` attribute into one active set. */
  function initSegmentedGroups() {
    document.querySelectorAll('.segmented-control').forEach(group => {
      const attr = Array.from(group.querySelectorAll('.segment'))[0]
        ? Array.from(group.querySelectorAll('.segment')[0].attributes).find(a => a.name.startsWith('data-'))
        : null;
      if (!attr) return;

      group.querySelectorAll('.segment').forEach(seg => {
        seg.addEventListener('click', () => {
          group.querySelectorAll('.segment').forEach(s => s.classList.remove('is-active'));
          seg.classList.add('is-active');

          const value = seg.dataset[attr.name.replace('data-', '')];
          if (attr.name === 'data-order') {
            state.mergeOrder = value;
          } else if (attr.name === 'data-savemode') {
            state.organizeSaveMode = value;
            el['organize-range-block'].hidden = value !== 'range';
          } else if (attr.name === 'data-pagesize') {
            state.imagePageSize = value;
          } else if (attr.name === 'data-fit') {
            state.imageFit = value;
          } else if (attr.name === 'data-dpi') {
            state.pdf2imgDpi = Number(value);
          } else if (attr.name === 'data-format') {
            state.pdf2imgFormat = value;
          }
        });
      });
    });
  }

  function initAnnotateTools() {
    const options = {
      text: el['opts-text'],
      signature: el['opts-signature'],
      stamp: el['opts-stamp'],
      whiteout: el['opts-whiteout'],
    };

    document.querySelectorAll('[data-tool]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-tool]').forEach(b => b.classList.remove('is-active'));
        btn.classList.add('is-active');
        state.annotateTool = btn.dataset.tool;

        Object.keys(options).forEach(key => {
          options[key].hidden = key !== state.annotateTool;
        });

        const canvas = el['annotate-canvas'];
        canvas.className = `tool-${state.annotateTool}`;
      });
    });

    el['annotate-sig-input'].addEventListener('change', async e => {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        const bytes = new Uint8Array(await file.arrayBuffer());
        // pdf-lib can only embed PNG and JPEG, so normalise anything else.
        state.annotateSigBytes = /\.png$/i.test(file.name) ? bytes : (await normalizeImage(file)).bytes;
        showToast('Signature image loaded.');
      } catch (err) {
        showToast('That image could not be read.', true);
      }
    });

    el['annotate-canvas'].addEventListener('click', onAnnotateCanvasClick);
    el['annotate-prev-btn'].addEventListener('click', async () => {
      if (state.annotatePageIndex > 0) {
        state.annotatePageIndex--;
        await renderAnnotatePage();
        await drawPendingStamps();
      }
    });
    el['annotate-next-btn'].addEventListener('click', async () => {
      if (state.annotatePageIndex < state.annotatePages.length - 1) {
        state.annotatePageIndex++;
        await renderAnnotatePage();
        await drawPendingStamps();
      }
    });

    el['annotate-page-wide-btn'].addEventListener('click', () => {
      const panel = el['opts-page'];
      const isHidden = panel.hidden;
      panel.hidden = !isHidden;
      el['annotate-page-wide-btn'].innerHTML = isHidden
        ? '<svg class="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="8" y1="8" x2="16" y2="16"></line></svg> Hide page-wide options'
        : '<svg class="icon" viewBox="0 0 24 24"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="8" y1="8" x2="16" y2="16"></line></svg> Page-wide options';
    });

    el['annotate-save-btn'].addEventListener('click', () => {
      withBusy(el['annotate-save-btn'], 'Saving…', runAnnotateSave);
    });
  }

  function initActions() {
    wireDropzone(el['merge-dropzone'], el['merge-file-input'], addMergeFiles);
    el['merge-add-btn'].addEventListener('click', () => el['merge-file-input'].click());
    el['merge-btn'].addEventListener('click', () => withBusy(el['merge-btn'], 'Merging…', runMerge));

    wireDropzone(el['organize-dropzone'], el['organize-file-input'], addOrganizeFiles);
    el['organize-add-btn'].addEventListener('click', () => el['organize-file-input'].click());
    el['organize-clear-btn'].addEventListener('click', () => {
      state.organizePages = [];
      state.organizeDocs = [];
      renderOrganizeGrid();
    });
    el['organize-save-btn'].addEventListener('click', () => withBusy(el['organize-save-btn'], 'Saving…', runOrganizeSave));

    wireDropzone(el['img-dropzone'], el['img-file-input'], addImageFiles);
    el['img-to-pdf-btn'].addEventListener('click', () => withBusy(el['img-to-pdf-btn'], 'Building…', runImagesToPdf));

    wireDropzone(el['pdf2img-dropzone'], el['pdf2img-file-input'], files => {
      if (files[0]) addPdf2ImgFile(files[0]);
    });
    el['pdf2img-btn'].addEventListener('click', () => withBusy(el['pdf2img-btn'], 'Rendering…', runPdfToImages));

    wireDropzone(el['annotate-dropzone'], el['annotate-file-input'], files => {
      if (files[0]) addAnnotateFile(files[0]);
    });
    el['annotate-add-btn'].addEventListener('click', () => el['annotate-file-input'].click());

    el['img-margin'].addEventListener('input', e => {
      state.imageMargin = Number(e.target.value) || 0;
    });
  }

  // --- Init ---
  function init() {
    cacheEls();
    initTheme();
    initPdfJs();
    initTabs();
    initSegmentedGroups();
    initAnnotateTools();
    initActions();
    renderMergeList();
    renderOrganizeGrid();
    renderImageList();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
