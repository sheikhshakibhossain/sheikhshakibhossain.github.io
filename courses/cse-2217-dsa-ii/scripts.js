(function () {
  'use strict';

  /* ----------------------------------------------------------------------
     Theme — matches the behaviour used across the rest of the site:
     the stored preference wins, otherwise the system scheme is followed
     live until the user picks one manually.
     ---------------------------------------------------------------------- */
  const themeBtn = document.getElementById('theme-toggle-btn');
  const iconLight = document.getElementById('theme-icon-light');
  const iconDark = document.getElementById('theme-icon-dark');

  function applyTheme(isDark) {
    document.documentElement.classList.toggle('dark', isDark);
    if (iconLight && iconDark) {
      iconLight.style.display = isDark ? 'none' : 'block';
      iconDark.style.display = isDark ? 'block' : 'none';
    }
  }

  const savedTheme = localStorage.getItem('theme-mode');
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  applyTheme(savedTheme ? savedTheme === 'dark' : prefersDark);

  if (themeBtn) {
    themeBtn.addEventListener('click', function () {
      const isDark = document.documentElement.classList.contains('dark');
      applyTheme(!isDark);
      localStorage.setItem('theme-mode', !isDark ? 'dark' : 'light');
    });
  }

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function (e) {
    if (!localStorage.getItem('theme-mode')) {
      applyTheme(e.matches);
    }
  });

  /* ----------------------------------------------------------------------
     Lessons
     ---------------------------------------------------------------------- */
  const lessonList = document.getElementById('lesson-list');
  const content = document.getElementById('lesson-content');
  const progressBar = document.getElementById('progress-bar');
  const progressText = document.getElementById('progress-text');
  const lessonCount = document.getElementById('lesson-count');

  const buttons = lessonList
    ? Array.prototype.slice.call(lessonList.querySelectorAll('.lesson-item'))
    : [];

  const sections = content
    ? Array.prototype.slice.call(content.querySelectorAll('.lesson-section'))
    : [];

  const placeholder = content
    ? content.querySelector('.lesson-placeholder')
    : null;

  function showLesson(id) {
    let matched = false;

    sections.forEach(function (section) {
      const active = section.id === id;
      section.classList.toggle('active', active);
      if (active) matched = true;
    });

    buttons.forEach(function (button) {
      button.classList.toggle('active', button.getAttribute('data-lesson') === id);
    });

    if (placeholder) {
      placeholder.style.display = matched ? 'none' : 'block';
    }

    if (matched) {
      history.replaceState(null, '', '#' + id);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }

    updateProgress(id);
  }

  // The progress bar reflects how far through the lesson list the active
  // lesson sits.
  function updateProgress(activeId) {
    if (!progressBar || !progressText) return;

    const total = buttons.length;
    if (!total) {
      progressBar.style.width = '0%';
      progressText.textContent = '0%';
      return;
    }

    const index = buttons.findIndex(function (button) {
      return button.getAttribute('data-lesson') === activeId;
    });

    const percent = index < 0 ? 0 : Math.round(((index + 1) / total) * 100);
    progressBar.style.width = percent + '%';
    progressText.textContent = percent + '%';
  }

  buttons.forEach(function (button) {
    button.addEventListener('click', function () {
      showLesson(button.getAttribute('data-lesson'));
    });
  });

  if (lessonCount) {
    lessonCount.textContent = String(buttons.length);
  }

  // Open the lesson named in the URL hash, otherwise the first one.
  function openInitial() {
    const fromHash = window.location.hash.replace('#', '');
    const target = sections.some(function (s) { return s.id === fromHash; })
      ? fromHash
      : (buttons.length ? buttons[0].getAttribute('data-lesson') : '');
    if (target) showLesson(target);
  }

  window.addEventListener('hashchange', function () {
    const fromHash = window.location.hash.replace('#', '');
    if (fromHash) showLesson(fromHash);
  });

  openInitial();

  /* ======================================================================
     Slide viewer
     ====================================================================== */

  const slidesSection = document.getElementById('slides');
  if (!slidesSection) return;

  const deckPicker = document.getElementById('deck-picker');
  const toolbar = document.getElementById('viewer-toolbar');
  const lessonContent = document.querySelector('.lesson-content');
  const canvasWrap = document.getElementById('viewer-canvas-wrap');
  const pptxHost = document.getElementById('viewer-pptx');
  const pdfHost = document.getElementById('viewer-pdf');
  const emptyState = document.getElementById('viewer-empty');
  const errorBox = document.getElementById('viewer-error');
  const errorTitle = document.getElementById('viewer-error-title');
  const errorText = document.getElementById('viewer-error-text');
  const loading = document.getElementById('viewer-loading');
  const loadingText = document.getElementById('viewer-loading-text');
  const thumbsPanel = document.getElementById('viewer-thumbnails');
  const thumbsList = document.getElementById('thumbs-list');
  const currentLabel = document.getElementById('vt-current');
  const totalLabel = document.getElementById('vt-total');
  const zoomLabel = document.getElementById('vt-zoom-label');
  const btnPrev = document.getElementById('vt-prev');
  const btnNext = document.getElementById('vt-next');
  const btnZoomIn = document.getElementById('vt-zoom-in');
  const btnZoomOut = document.getElementById('vt-zoom-out');
  const btnZoomReset = document.getElementById('vt-zoom-reset');
  const btnThumbs = document.getElementById('vt-thumbs-toggle');
  const btnPresent = document.getElementById('vt-present');
  const btnBackToNotes = document.getElementById('viewer-back-to-notes');

  const PDF_WORKER = 'lib/pdf.worker.min.js';

  // Zoom steps, in percent.
  const ZOOM_STEPS = [50, 65, 80, 100, 125, 150, 200, 300, 400];

  // The active deck and its state.
  let decks = [];
  let activeDeck = null;      // { id, title, type, file }
  let deckIndex = 0;
  let slideTotal = 0;
  let slideIndex = 0;         // 0-based
  let zoom = 100;
  let presenting = false;

  // Rendered PPTX instance / PDF document, kept so we can re-render.
  let pptxInstance = null;
  let pdfDocument = null;

  /* ---------------- helpers ---------------- */

  function show(el, visible) {
    if (!el) return;
    el.hidden = !visible;
  }

  function setLoading(on, message) {
    if (loadingText && message) loadingText.textContent = message;
    show(loading, on);
  }

  function showError(title, message) {
    if (errorTitle) errorTitle.textContent = title;
    if (errorText) errorText.textContent = message;
    show(errorBox, true);
    show(emptyState, false);
    show(pptxHost, false);
    show(pdfHost, false);
    pptxHost.classList.remove('active');
    pdfHost.classList.remove('active');
  }

  function clearError() {
    show(errorBox, false);
  }

  function fileExtension(path) {
    const clean = String(path).split('?')[0].split('#')[0];
    const idx = clean.lastIndexOf('.');
    return idx < 0 ? '' : clean.slice(idx + 1).toLowerCase();
  }

  function baseName(path) {
    const clean = String(path).split('?')[0].split('#')[0];
    return clean.slice(clean.lastIndexOf('/') + 1);
  }

  function titleFromFile(path) {
    const name = baseName(path).replace(/\.[^.]+$/, '');
    return name.replace(/[-_]+/g, ' ').trim();
  }

  function activeType() {
    if (!activeDeck) return '';
    return activeDeck.type || fileExtension(activeDeck.file);
  }

  // The width the slide is rendered at. It matches the space available in the
  // stage so the slide is never clipped, and it is capped so the slide does
  // not become unreadably large on a wide screen.
  //
  // The canvas lives in a section that is display:none until the slides
  // lesson is opened, and a hidden element reports a clientWidth of 0. The
  // caller makes the section visible first, so by the time this runs the real
  // width is available.
  function stageWidth() {
    let available = 0;
    if (canvasWrap && canvasWrap.clientWidth > 0) {
      // 32 covers the wrap's own horizontal padding.
      available = canvasWrap.clientWidth - 32;
    } else if (lessonContent) {
      available = lessonContent.clientWidth - 32;
    }
    if (!available) {
      available = window.innerWidth - 320;
    }
    return Math.max(320, Math.min(960, Math.floor(available)));
  }

  // The slides section is display:none while another lesson is open, so the
  // stage cannot be measured until it is on screen. Show it before reading
  // any widths.
  function ensureStageVisible() {
    if (slidesSection && !slidesSection.classList.contains('active')) {
      slidesSection.classList.add('active');
    }
  }

  /* ---------------- deck manifest ---------------- */

  // The manifest is read from a global set by slides/manifest.js, which is
  // loaded with a classic script tag. That works over http:// and file://
  // alike, unlike XHR or fetch(), which Chrome blocks against file:// URLs.
  //
  // The global is named after the course slug (CSE2217_DECKS for
  // cse-2217-dsa-ii), so rather than hard-coding one name the loader looks
  // for any global whose name ends in _DECKS.
  function findDeckGlobal() {
    var known = window.CSE2217_DECKS;
    if (known && Array.isArray(known.decks)) return known;

    var names = Object.keys(window);
    for (var i = 0; i < names.length; i++) {
      if (!/_DECKS$/.test(names[i])) continue;
      var candidate = window[names[i]];
      if (candidate && Array.isArray(candidate.decks)) return candidate;
    }
    return null;
  }

  function loadManifest() {
    var fromScript = findDeckGlobal();
    if (fromScript) return Promise.resolve(fromScript);

    // Fall back to the JSON copy in case the script tag failed to load.
    return new Promise(function (resolve) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', 'slides/manifest.json', true);
      xhr.onload = function () {
        if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 400)) {
          try {
            resolve(JSON.parse(xhr.responseText));
            return;
          } catch (e) { /* fall through to the empty default */ }
        }
        resolve({ decks: [] });
      };
      xhr.onerror = function () { resolve({ decks: [] }); };
      xhr.send();
    });
  }

  // The lesson names the deck groups are headed with. They are read from the
  // sidebar so the groups always match the course outline, and a lesson that
  // is not in the sidebar falls back to its number.
  function lessonName(number) {
    if (!number) return 'Other material';
    const button = lessonList
      ? lessonList.querySelector('.lesson-item[data-lesson="lesson-' + number + '"]')
      : null;
    if (button) {
      const name = button.querySelector('.lesson-name');
      if (name && name.textContent.trim()) return name.textContent.trim();
    }
    return 'Lesson ' + number;
  }

  function renderDeckTabs() {
    if (!deckPicker) return;
    deckPicker.innerHTML = '';

    // The decks are grouped by the lesson they belong to. The grouping is
    // built from the flat list, so the index of a deck in `decks` stays the
    // index the click handler passes to openDeck().
    let currentLesson;
    let group = null;

    decks.forEach(function (deck, i) {
      const lesson = deck.lesson === undefined ? null : deck.lesson;

      if (!group || lesson !== currentLesson) {
        currentLesson = lesson;

        group = document.createElement('div');
        group.className = 'deck-group';

        const heading = document.createElement('div');
        heading.className = 'deck-group-title';

        const number = document.createElement('span');
        number.className = 'deck-group-number';
        number.textContent = lesson ? String(lesson) : '–';
        heading.appendChild(number);

        const name = document.createElement('span');
        name.className = 'deck-group-name';
        name.textContent = lessonName(lesson);
        heading.appendChild(name);

        group.appendChild(heading);

        const row = document.createElement('div');
        row.className = 'deck-group-tabs';
        group.appendChild(row);

        deckPicker.appendChild(group);
      }

      const row = group.querySelector('.deck-group-tabs');

      const tab = document.createElement('button');
      tab.type = 'button';
      tab.className = 'deck-tab' + (i === deckIndex ? ' active' : '');
      tab.setAttribute('role', 'tab');
      tab.setAttribute('aria-selected', i === deckIndex ? 'true' : 'false');
      tab.title = deck.file;
      // The index into the flat deck list, used by openDeck().
      tab.setAttribute('data-deck-index', String(i));

      const label = document.createElement('span');
      label.textContent = deck.title || titleFromFile(deck.file);
      tab.appendChild(label);

      const type = document.createElement('span');
      type.className = 'deck-type';
      type.textContent = deck.type || fileExtension(deck.file);
      tab.appendChild(type);

      tab.addEventListener('click', function () {
        openDeck(i);
      });

      row.appendChild(tab);
    });
  }

  function markActiveTab() {
    if (!deckPicker) return;
    Array.prototype.forEach.call(
      deckPicker.querySelectorAll('.deck-tab'),
      function (tab) {
        const index = parseInt(tab.getAttribute('data-deck-index'), 10);
        const active = index === deckIndex;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    );
  }

  /* ---------------- deck loading ---------------- */

  function openDeck(index) {
    if (!decks.length) return;
    deckIndex = index;
    activeDeck = decks[index];
    slideIndex = 0;
    slideTotal = 0;
    clearError();
    markActiveTab();

    // The stage is measured to size the slide, and a hidden element has no
    // measurable width. Make sure the section is on screen before reading it.
    ensureStageVisible();

    const type = activeType();

    if (type === 'pptx') {
      loadPptx(activeDeck);
    } else if (type === 'pdf') {
      loadPdf(activeDeck);
    } else {
      showError(
        'Unsupported file type',
        'Only .pptx and .pdf files can be shown here. "' + baseName(activeDeck.file) + '" is a .' + type + ' file.'
      );
    }
  }

  /* ---------------- binary loading ---------------- */

  // Reads a file as an ArrayBuffer. XMLHttpRequest is used instead of fetch()
  // so this keeps working when the page is opened directly from disk.
  function loadBinary(url) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('GET', url, true);
      xhr.responseType = 'arraybuffer';
      xhr.onload = function () {
        if (xhr.status === 0 || (xhr.status >= 200 && xhr.status < 400)) {
          resolve(xhr.response);
        } else {
          reject(new Error('HTTP ' + xhr.status + ' while loading ' + url));
        }
      };
      xhr.onerror = function () {
        reject(new Error('Could not read ' + url));
      };
      xhr.send();
    });
  }

  /* ---------------- PPTX ---------------- */

  function loadPptx(deck) {
    setLoading(true, 'Loading ' + baseName(deck.file) + '…');
    show(pptxHost, false);
    show(pdfHost, false);
    pptxHost.classList.remove('active');
    pdfHost.classList.remove('active');
    show(emptyState, false);
    show(thumbsPanel, false);

    if (typeof window.pptxPreview === 'undefined') {
      setLoading(false);
      showError('Viewer unavailable', 'The PPTX rendering library did not load.');
      return;
    }

    loadBinary(deck.file)
      .then(function (buffer) {
        var blob = new Blob([buffer], {
          type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
        });

        // pptx-preview appends its wrapper to the host, so the host has to be
        // emptied first — otherwise switching decks leaves the previous
        // deck's slides stacked on top of the new ones.
        pptxHost.innerHTML = '';
        pptxInstance = null;

        // pptxPreview.init() is synchronous — it returns the instance
        // directly rather than a promise.
        var instance = window.pptxPreview.init(pptxHost, { width: stageWidth() });
        pptxInstance = instance;

        return instance.load(blob).then(function () {
          // The loaded model is kept on the instance as `pptx`.
          var model = instance.pptx;
          slideTotal = model && model.slides ? model.slides.length : 0;
          setLoading(false);
          if (!slideTotal) {
            showError('No slides found', 'This deck appears to be empty.');
            return;
          }
          show(pptxHost, true);
          pptxHost.classList.add('active');
          renderSlide(0);
          buildThumbnails();
          updateCounter();
        });
      })
      .catch(function (err) {
        setLoading(false);
        showError(
          'Could not open this presentation',
          (err && err.message) ? err.message : 'The file could not be read.'
        );
      });
  }

  // Renders a single slide by index. pptx-preview keeps its own DOM, so the
  // previous slide is replaced when the next one is drawn.
  //
  // renderSingleSlide() returns nothing — it kicks off the render and the
  // DOM is populated shortly afterwards, so the follow-up work is deferred
  // to the next frame rather than chained onto a promise.
  function renderSlide(index) {
    if (!pptxInstance) return;
    if (index < 0) index = 0;
    if (slideTotal && index >= slideTotal) index = slideTotal - 1;
    slideIndex = index;

    try {
      pptxInstance.renderSingleSlide(index);
    } catch (err) {
      // A slide that fails to draw should not break the rest of the deck.
      updateCounter();
      return;
    }

    window.setTimeout(function () {
      applyZoom();
      updateCounter();
      scrollSlideIntoView();
    }, 60);
  }

  /* ---------------- PDF ---------------- */

  function loadPdf(deck) {
    setLoading(true, 'Loading ' + baseName(deck.file) + '…');
    show(pptxHost, false);
    show(pdfHost, false);
    pptxHost.classList.remove('active');
    pdfHost.classList.remove('active');
    show(emptyState, false);
    show(thumbsPanel, false);

    if (typeof window.pdfjsLib === 'undefined') {
      setLoading(false);
      showError('Viewer unavailable', 'The PDF rendering library did not load.');
      return;
    }

    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDF_WORKER;

    loadBinary(deck.file)
      .then(function (buffer) {
        var blob = new Blob([buffer], { type: 'application/pdf' });

        return blob.arrayBuffer().then(function (raw) {
          // pdf.js takes ownership of the buffer it is given, so hand it a copy.
          return window.pdfjsLib.getDocument({ data: new Uint8Array(raw) }).promise;
        }).then(function (doc) {
          pdfDocument = doc;
          slideTotal = doc.numPages;
          setLoading(false);
          if (!slideTotal) {
            showError('No pages found', 'This document appears to be empty.');
            return;
          }
          show(pdfHost, true);
          pdfHost.classList.add('active');
          renderPdfPage(0);
          buildThumbnails();
          updateCounter();
        });
      })
      .catch(function (err) {
        setLoading(false);
        showError(
          'Could not open this document',
          (err && err.message) ? err.message : 'The file could not be read.'
        );
      });
  }

  // Renders one PDF page to a canvas.
  function renderPdfPage(index) {
    if (!pdfDocument) return Promise.resolve();
    if (index < 0) index = 0;
    if (index >= pdfDocument.numPages) index = pdfDocument.numPages - 1;
    slideIndex = index;

    return pdfDocument.getPage(index + 1).then(function (page) {
      const base = page.getViewport({ scale: 1 });
      const targetWidth = stageWidth();
      const viewport = page.getViewport({ scale: targetWidth / base.width });

      // Replace the previous page.
      pdfHost.innerHTML = '';
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      pdfHost.appendChild(canvas);

      return page.render({
        canvasContext: canvas.getContext('2d'),
        viewport: viewport
      }).promise.then(function () {
        applyZoom();
        updateCounter();
        scrollSlideIntoView();
      });
    }).catch(function () {
      updateCounter();
    });
  }

  /* ---------------- navigation ---------------- */

  function goToSlide(index) {
    if (!slideTotal) return;
    if (index < 0) index = 0;
    if (index >= slideTotal) index = slideTotal - 1;
    if (index === slideIndex) return;

    if (activeType() === 'pdf') {
      renderPdfPage(index);
    } else {
      renderSlide(index);
    }
    updateThumbSelection();
  }

  function nextSlide() { goToSlide(slideIndex + 1); }
  function prevSlide() { goToSlide(slideIndex - 1); }

  function updateCounter() {
    if (currentLabel) currentLabel.textContent = String(slideTotal ? slideIndex + 1 : 0);
    if (totalLabel) totalLabel.textContent = String(slideTotal);
    if (btnPrev) btnPrev.disabled = slideIndex <= 0;
    if (btnNext) btnNext.disabled = slideTotal ? slideIndex >= slideTotal - 1 : true;
  }

  function scrollSlideIntoView() {
    const host = activeType() === 'pdf'
      ? pdfHost.querySelector('canvas')
      : pptxHost.querySelector('.pptx-preview-slide-wrapper');
    if (host && canvasWrap) {
      canvasWrap.scrollTop = Math.max(0, host.offsetTop - 12);
    }
  }

  /* ---------------- zoom ---------------- */

  function setZoom(value) {
    zoom = Math.max(ZOOM_STEPS[0], Math.min(ZOOM_STEPS[ZOOM_STEPS.length - 1], value));
    applyZoom();
  }

  function zoomIn() {
    for (let i = 0; i < ZOOM_STEPS.length; i++) {
      if (ZOOM_STEPS[i] > zoom) {
        setZoom(ZOOM_STEPS[i]);
        return;
      }
    }
    setZoom(ZOOM_STEPS[ZOOM_STEPS.length - 1]);
  }

  function zoomOut() {
    for (let i = ZOOM_STEPS.length - 1; i >= 0; i--) {
      if (ZOOM_STEPS[i] < zoom) {
        setZoom(ZOOM_STEPS[i]);
        return;
      }
    }
    setZoom(ZOOM_STEPS[0]);
  }

  function applyZoom() {
    const factor = zoom / 100;

    if (activeType() === 'pdf') {
      // PDF pages are canvas-based, so the zoom is applied with a CSS
      // transform on the canvas instead of re-rendering at a new scale.
      const canvas = pdfHost.querySelector('canvas');
      if (canvas) {
        canvas.style.transformOrigin = 'top center';
        canvas.style.transform = 'scale(' + factor + ')';
        // A scaled element keeps its layout box at the original size, so the
        // extra visual space is added back with a matching bottom margin.
        canvas.style.marginBottom = factor > 1
          ? (canvas.offsetHeight * (factor - 1)) + 'px'
          : '';
      }
    } else {
      const wrapper = pptxHost.querySelector('.pptx-preview-wrapper');
      if (wrapper) {
        wrapper.style.transform = 'scale(' + factor + ')';
        wrapper.style.marginBottom = factor > 1
          ? (wrapper.offsetHeight * (factor - 1)) + 'px'
          : '';
      }
    }

    if (zoomLabel) zoomLabel.textContent = zoom + '%';
  }

  /* ---------------- thumbnails ---------------- */

  function buildThumbnails() {
    if (!thumbsList) return;
    thumbsList.innerHTML = '';

    for (let i = 0; i < slideTotal; i++) {
      const thumb = document.createElement('button');
      thumb.type = 'button';
      thumb.className = 'thumb' + (i === slideIndex ? ' active' : '');
      thumb.setAttribute('aria-label', 'Go to slide ' + (i + 1));

      const placeholder = document.createElement('div');
      placeholder.className = 'thumb-placeholder';
      placeholder.textContent = String(i + 1);
      thumb.appendChild(placeholder);

      const num = document.createElement('span');
      num.className = 'thumb-number';
      num.textContent = String(i + 1);
      thumb.appendChild(num);

      thumb.addEventListener('click', function () {
        goToSlide(i);
      });

      thumbsList.appendChild(thumb);
    }

    // PDF thumbnails are rendered from the page itself; PPTX slides are
    // represented by their number because rasterising them would be slow.
    if (activeType() === 'pdf' && pdfDocument) {
      const count = Math.min(slideTotal, 12);
      for (let i = 0; i < count; i++) {
        renderPdfThumb(i);
      }
    }

    updateThumbSelection();
  }

  function renderPdfThumb(index) {
    const thumb = thumbsList && thumbsList.children[index];
    if (!thumb || !pdfDocument) return;

    pdfDocument.getPage(index + 1).then(function (page) {
      const base = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: 140 / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(viewport.width);
      canvas.height = Math.floor(viewport.height);
      const placeholder = thumb.querySelector('.thumb-placeholder');
      if (placeholder) placeholder.remove();
      thumb.insertBefore(canvas, thumb.firstChild);
      return page.render({ canvasContext: canvas.getContext('2d'), viewport: viewport }).promise;
    }).catch(function () { /* a missing thumbnail is not fatal */ });
  }

  function updateThumbSelection() {
    if (!thumbsList) return;
    Array.prototype.forEach.call(thumbsList.children, function (thumb, i) {
      thumb.classList.toggle('active', i === slideIndex);
    });
  }

  function toggleThumbs(force) {
    const willShow = force !== undefined ? force : thumbsPanel.hidden;
    show(thumbsPanel, willShow);
    if (btnThumbs) btnThumbs.classList.toggle('is-active', willShow);
  }

  /* ---------------- presentation mode ---------------- */

  function enterPresentation() {
    if (presenting) return;
    presenting = true;
    document.body.classList.add('presenting');
    if (btnPresent) btnPresent.classList.add('is-active');
    if (document.documentElement.requestFullscreen) {
      document.documentElement.requestFullscreen().catch(function () {
        // Fullscreen can be refused (e.g. without a user gesture) — the
        // in-page presentation layout still works without it.
      });
    }
  }

  function exitPresentation() {
    if (!presenting) return;
    presenting = false;
    document.body.classList.remove('presenting');
    if (btnPresent) btnPresent.classList.remove('is-active');
    if (document.fullscreenElement && document.exitFullscreen) {
      document.exitFullscreen().catch(function () {});
    }
  }

  /* ---------------- events ---------------- */

  if (btnPrev) btnPrev.addEventListener('click', prevSlide);
  if (btnNext) btnNext.addEventListener('click', nextSlide);
  if (btnZoomIn) btnZoomIn.addEventListener('click', zoomIn);
  if (btnZoomOut) btnZoomOut.addEventListener('click', zoomOut);
  if (btnZoomReset) btnZoomReset.addEventListener('click', function () { setZoom(100); });
  if (btnThumbs) btnThumbs.addEventListener('click', function () { toggleThumbs(); });
  if (btnPresent) btnPresent.addEventListener('click', function () {
    presenting ? exitPresentation() : enterPresentation();
  });

  if (btnBackToNotes) {
    btnBackToNotes.addEventListener('click', function () {
      buttons.forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-lesson') === 'lesson-1');
      });
      sections.forEach(function (s) { s.classList.toggle('active', s.id === 'lesson-1'); });
      history.replaceState(null, '', '#lesson-1');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
  }

  // Clicking the stage in presentation mode advances the slide.
  if (canvasWrap) {
    canvasWrap.addEventListener('click', function (e) {
      if (!presenting) return;
      if (e.target.closest('.viewer-toolbar')) return;
      if (!e.target.closest('.viewer-pptx, .viewer-pdf')) return;
      nextSlide();
    });
  }

  document.addEventListener('keydown', function (e) {
    // Only act when the viewer is on screen.
    if (!slidesSection.classList.contains('active')) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;

    const tag = (e.target.tagName || '').toLowerCase();
    if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;

    switch (e.key) {
      case 'ArrowRight':
      case 'PageDown':
        e.preventDefault();
        nextSlide();
        break;
      case 'ArrowLeft':
      case 'PageUp':
        e.preventDefault();
        prevSlide();
        break;
      case ' ':
        e.preventDefault();
        nextSlide();
        break;
      case '+':
      case '=':
        e.preventDefault();
        zoomIn();
        break;
      case '-':
      case '_':
        e.preventDefault();
        zoomOut();
        break;
      case '0':
        e.preventDefault();
        setZoom(100);
        break;
      case 't':
      case 'T':
        e.preventDefault();
        toggleThumbs();
        break;
      case 'f':
      case 'F':
        e.preventDefault();
        presenting ? exitPresentation() : enterPresentation();
        break;
      case 'Escape':
        if (presenting) {
          e.preventDefault();
          exitPresentation();
        }
        break;
      default:
        break;
    }
  });

  document.addEventListener('fullscreenchange', function () {
    if (!document.fullscreenElement && presenting) {
      // The browser left fullscreen on its own — leave presentation mode too.
      presenting = false;
      document.body.classList.remove('presenting');
      if (btnPresent) btnPresent.classList.remove('is-active');
    }
  });

  // Re-render at the new width when the window is resized, so the slide keeps
  // filling the available space instead of being clipped.
  let resizeTimer = null;
  window.addEventListener('resize', function () {
    if (!slideTotal) return;
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(function () {
      if (activeType() === 'pdf') {
        renderPdfPage(slideIndex);
      } else if (pptxInstance) {
        // pptx-preview fixes the slide size at init time, so the deck has to
        // be re-created at the new width.
        const index = deckIndex;
        const deck = activeDeck;
        openDeck(index);
      }
    }, 250);
  });

  /* ---------------- boot ---------------- */

  // Browsers refuse to read local files over file://, so the bundled decks
  // cannot be fetched when the page is opened straight from disk. Say so up
  // front and point at the hosted site instead of failing with a bare
  // network error.
  const isLocalFile = window.location.protocol === 'file:';

  loadManifest().then(function (manifest) {
    decks = (manifest && manifest.decks) ? manifest.decks : [];

    // Keep only the decks we know how to show.
    decks = decks.filter(function (deck) {
      const type = deck.type || fileExtension(deck.file);
      return type === 'pptx' || type === 'pdf';
    });

    if (!decks.length) {
      show(toolbar, false);
      show(emptyState, true);
      return;
    }

    if (isLocalFile) {
      // The deck list is known but the files cannot be read, so every deck
      // button would fail. Hide the list and say where to go instead.
      show(toolbar, false);
      show(deckPicker, false);
      setLoading(false);
      showError(
        'Slide decks are on the hosted site',
        'Browsers do not allow a page opened from disk to read the slide files, '
        + 'so the decks are only available online. Open the course at '
        + 'sheikhshakibhossain.github.io to view them.'
      );
      return;
    }

    show(toolbar, true);
    renderDeckTabs();
    openDeck(0);
  });
})();
