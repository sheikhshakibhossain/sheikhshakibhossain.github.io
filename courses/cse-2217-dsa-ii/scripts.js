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

  // A deck can be named in the URL as ?deck=<id> or #deck=<id>, where the id
  // is the file name without its extension, e.g. 08-minimum-spanning-trees.
  // A popup window uses it to open straight onto one deck.
  const DECK_PARAM = 'deck=';

  // Reads the deck name out of the query string or the fragment.
  function deckParam() {
    const search = window.location.search || '';
    if (search.indexOf(DECK_PARAM) !== -1) {
      return search.split(DECK_PARAM)[1].split('&')[0];
    }
    const hash = window.location.hash || '';
    if (hash.indexOf(DECK_PARAM) !== -1) {
      return hash.split(DECK_PARAM)[1].split('&')[0];
    }
    return '';
  }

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
      // A deck named in the URL — ?deck=... or #deck=... — is kept as it is
      // and only the lesson part of the fragment is replaced. Otherwise the
      // deep link is lost and the deck cannot be reloaded or shared.
      const hash = window.location.hash || '';
      const deckInHash = hash.indexOf('#' + DECK_PARAM) === 0
        ? hash.slice(1)
        : '';

      history.replaceState(null, '', window.location.pathname +
        window.location.search + '#' + (deckInHash || id));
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
  //
  // A hash that names a deck rather than a lesson — #deck=13-graph-searching
  // — is left alone. The slides section is shown for it and the deck is
  // opened once the manifest has loaded. Replacing it with the first
  // lesson would throw the deck away.
  function openInitial() {
    const fromHash = window.location.hash.replace('#', '');

    if (fromHash.indexOf(DECK_PARAM) !== -1) {
      showLesson('slides');
      return;
    }

    const target = sections.some(function (s) { return s.id === fromHash; })
      ? fromHash
      : (buttons.length ? buttons[0].getAttribute('data-lesson') : '');
    if (target) showLesson(target);
  }

  window.addEventListener('hashchange', function () {
    const fromHash = window.location.hash.replace('#', '');
    if (fromHash.indexOf(DECK_PARAM) !== -1) {
      showLesson('slides');
      return;
    }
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
  const overlay = document.getElementById('deck-overlay');
  const overlayTitle = document.getElementById('deck-overlay-title');
  const overlayFile = document.getElementById('deck-overlay-file');
  const btnOverlayClose = document.getElementById('deck-overlay-close');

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
  // stage is therefore measured with the section briefly made visible — see
  // measureStageWidth() — and the result is remembered here.
  var measuredStageWidth = 0;

  function stageWidth() {
    if (measuredStageWidth) return measuredStageWidth;
    return measureStageWidth();
  }

  // Makes the slides section visible just long enough to measure the stage,
  // then puts the section back the way it was.
  //
  // The section is restored because leaving it visible puts the deck tree
  // above every other lesson: the slides section comes first in the
  // document, so it would be shown on top of the lesson the page opened on.
  function measureStageWidth() {
    var hidden = slidesSection
      && !slidesSection.classList.contains('active');

    if (hidden) slidesSection.classList.add('active');

    var available = 0;
    if (canvasWrap && canvasWrap.clientWidth > 0) {
      // 32 covers the wrap's own horizontal padding.
      available = canvasWrap.clientWidth - 32;
    } else if (lessonContent) {
      available = lessonContent.clientWidth - 32;
    }
    if (!available) {
      available = window.innerWidth - 320;
    }

    if (hidden) slidesSection.classList.remove('active');

    // The cap keeps the slide readable on a wide screen: a slide rendered
    // edge to edge across a large monitor is hard to take in. The overlay
    // has more room than the lesson column, so it is allowed a larger
    // slide there.
    var cap = (overlay && !overlay.hidden) ? 1200 : 960;

    measuredStageWidth = Math.max(320, Math.min(cap, Math.floor(available)));
    return measuredStageWidth;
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

  // The lesson names, read from the sidebar so they always match the course
  // outline. A lesson that is not in the sidebar falls back to its number.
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

  // The folder name for a lesson. It is taken from the files themselves
  // rather than the lesson title, so the tree reads exactly like the
  // directory on disk — a deck named "09-shortest-path-problems.pptx" sits
  // in a "09-shortest-path" folder, not one named after the lesson.
  //
  // The shared prefix of the file names is trimmed at the last dash, so
  // "02-algorithm-analysis-asymptotic-notation" and
  // "02-algorithm-analysis-intro-to-asymptotics" share the folder
  // "02-algorithm-analysis" rather than the whole string.
  //
  // A lesson with a single deck gets no folder at all — the file stands
  // on its own, the way it would in a real directory.
  function folderName(files) {
    if (files.length < 2) return '';

    const stems = files.map(function (file) {
      return file.replace(/\.[^.]+$/, '');
    });

    let prefix = stems[0];
    for (let i = 1; i < stems.length; i++) {
      let j = 0;
      while (j < prefix.length && j < stems[i].length && prefix[j] === stems[i][j]) j++;
      prefix = prefix.slice(0, j);
    }

    // Cut the prefix back to the last dash so it ends on a whole word.
    const cut = prefix.lastIndexOf('-');
    if (cut > 0) prefix = prefix.slice(0, cut);

    return prefix;
  }

  // Builds one row of the tree.
  function treeRow(className, role) {
    const row = document.createElement('div');
    row.className = className;
    if (role) row.setAttribute('role', role);
    return row;
  }

  // The chevron that marks a folder as expandable.
  function treeChevron() {
    const chevron = document.createElement('span');
    chevron.className = 'tree-chevron';
    chevron.setAttribute('aria-hidden', 'true');
    return chevron;
  }

  // The file/folder icon.
  function treeIcon(kind) {
    const icon = document.createElement('span');
    icon.className = 'tree-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = kind === 'folder' ? '📁' : '📄';
    return icon;
  }

  function renderDeckTabs() {
    if (!deckPicker) return;
    deckPicker.innerHTML = '';

    // The decks are shown as a directory tree: the slides/ folder at the
    // root, one folder per lesson inside it, and the decks as files in
    // those folders.
    //
    // The decks are grouped first and rendered second, because the folder
    // name comes from the file names in that group and so needs all of
    // them. The order of the groups and of the files inside them follows
    // the flat deck list, so the index of a deck in `decks` stays the index
    // the click handler passes to openDeck().
    const groups = [];
    let current = null;

    decks.forEach(function (deck, i) {
      const lesson = deck.lesson === undefined ? null : deck.lesson;
      if (!current || current.lesson !== lesson) {
        current = { lesson: lesson, decks: [] };
        groups.push(current);
      }
      current.decks.push({ deck: deck, index: i });
    });

    const root = treeRow('tree-root');
    root.setAttribute('role', 'tree');
    root.setAttribute('aria-label', 'Slide deck files');

    // The label row and the branch are separate blocks, so the branch sits
    // below the root rather than beside it.
    const rootLabel = treeRow('tree-root-label');
    rootLabel.setAttribute('role', 'presentation');
    rootLabel.appendChild(treeIcon('folder'));

    const rootName = document.createElement('span');
    rootName.className = 'tree-label';
    rootName.textContent = 'slides/';
    rootLabel.appendChild(rootName);

    const count = document.createElement('span');
    count.className = 'tree-count';
    count.textContent = decks.length + (decks.length === 1 ? ' file' : ' files');
    rootLabel.appendChild(count);

    root.appendChild(rootLabel);

    deckPicker.appendChild(root);

    const branch = treeRow('tree-branch');
    branch.setAttribute('role', 'group');
    root.appendChild(branch);

    groups.forEach(function (group) {
      const names = group.decks.map(function (entry) {
        return baseName(entry.deck.file);
      });
      const name = folderName(names);

      // A lesson with a single deck has no folder to sit in — the file
      // stands on its own, the way it would in a real directory.
      if (!name) {
        group.decks.forEach(function (entry) {
          branch.appendChild(treeFileRow(entry.deck, entry.index));
        });
        return;
      }

      const folder = treeRow('tree-folder');
      folder.setAttribute('role', 'treeitem');
      folder.setAttribute('aria-expanded', 'true');

      const head = treeRow('tree-row tree-folder-head');
      head.setAttribute('role', 'presentation');
      head.appendChild(treeChevron());
      head.appendChild(treeIcon('folder'));

      const label = document.createElement('span');
      label.className = 'tree-label';
      label.textContent = name + '/';
      head.appendChild(label);

      folder.appendChild(head);

      // Clicking the folder head folds it. The folder is captured in a
      // local of its own — the shared `folder` variable is reassigned for
      // every lesson, so closing over it would make every head toggle the
      // last folder in the tree.
      head.addEventListener('click', function () {
        toggleFolder(folder);
      });

      const body = treeRow('tree-folder-body');
      body.setAttribute('role', 'group');
      folder.appendChild(body);

      group.decks.forEach(function (entry) {
        body.appendChild(treeFileRow(entry.deck, entry.index));
      });

      branch.appendChild(folder);
    });
  }

  // One file row in the tree.
  function treeFileRow(deck, index) {
    const file = document.createElement('button');
    file.type = 'button';
    file.className = 'tree-file' + (index === deckIndex ? ' active' : '');
    file.setAttribute('role', 'treeitem');
    file.setAttribute('aria-selected', index === deckIndex ? 'true' : 'false');
    file.title = deck.file;
    // The index into the flat deck list, used by openDeck().
    file.setAttribute('data-deck-index', String(index));

    const label = document.createElement('span');
    label.className = 'tree-label';
    label.textContent = baseName(deck.file);
    file.appendChild(label);

    const type = document.createElement('span');
    type.className = 'tree-type';
    type.textContent = (deck.type || fileExtension(deck.file)).toUpperCase();
    file.appendChild(type);

    // Clicking a file opens it in the overlay on this page — the slide and
    // its tools, with the browser's own file viewer nowhere in sight. The
    // browser's file viewer cannot show a .pptx at all, so the deck is
    // rendered here instead.
    file.addEventListener('click', function (event) {
      event.preventDefault();
      openDeck(index);
    });

    return file;
  }

  // Folds a folder closed or open. The click target is the chevron, so the
  // folder name itself stays a plain label.
  function toggleFolder(folder) {
    const open = folder.getAttribute('aria-expanded') === 'true';
    folder.setAttribute('aria-expanded', open ? 'false' : 'true');
  }

  function markActiveTab() {
    if (!deckPicker) return;
    Array.prototype.forEach.call(
      deckPicker.querySelectorAll('.tree-file'),
      function (tab) {
        const index = parseInt(tab.getAttribute('data-deck-index'), 10);
        const active = index === deckIndex;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
      }
    );
  }

  /* ---------------- deck loading ---------------- */

  // The deck a popup window should open on. It is named in the URL as
  // ?deck=<id> or #deck=<id> — see DECK_PARAM above.
  function deckId(deck) {
    return baseName(deck.file).replace(/\.[^.]+$/, '');
  }

  function deckFromHash() {
    const wanted = decodeURIComponent(deckParam());
    if (!wanted) return -1;
    for (let i = 0; i < decks.length; i++) {
      if (deckId(decks[i]) === wanted) return i;
    }
    return -1;
  }

  // Opens the overlay that shows the deck on top of the page.
  //
  // The deck used to open in a second browser window. A browser popup
  // always keeps an address bar and a title bar, so it could never show
  // "just the slide and its tools", and Chrome promotes a popup that is
  // larger than the screen to a full browser window. The overlay has
  // neither problem: it is part of this page, so it is exactly the slide
  // and the tools, on any screen.
  function openOverlay(deck) {
    if (!overlay) return;

    // The name of the deck goes in the bar at the top of the overlay.
    if (overlayTitle) overlayTitle.textContent = titleFromFile(deck.file);
    if (overlayFile) overlayFile.textContent = baseName(deck.file);

    show(overlay, true);
    // The page underneath must not scroll while the overlay is up.
    document.body.classList.add('overlay-open');

    // The stage has just been shown, so it can be measured now.
    measuredStageWidth = 0;
  }

  // Closes the overlay and puts the page back the way it was.
  function closeOverlay() {
    if (!overlay || overlay.hidden) return;

    // Presentation mode is a state of the whole page, so it has to be
    // left before the overlay goes.
    exitPresentation();

    show(overlay, false);
    document.body.classList.remove('overlay-open');
    measuredStageWidth = 0;
  }

  function openDeck(index) {
    if (!decks.length) return;
    deckIndex = index;
    activeDeck = decks[index];
    slideIndex = 0;
    slideTotal = 0;
    clearError();
    markActiveTab();

    // The overlay has to be up before the deck is loaded, because the stage
    // can only be measured once it is on screen.
    openOverlay(activeDeck);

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

  if (btnOverlayClose) {
    btnOverlayClose.addEventListener('click', closeOverlay);
  }

  // Clicking the backdrop — the dimmed area around the panel — closes the
  // overlay, the same way clicking outside a dialog does.
  if (overlay) {
    overlay.addEventListener('click', function (event) {
      if (event.target === overlay) closeOverlay();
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
    // The viewer is on screen when the overlay is up, and also when the
    // slides section itself is open.
    const overlayOpen = overlay && !overlay.hidden;
    if (!overlayOpen && !slidesSection.classList.contains('active')) return;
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
        // Esc leaves presentation mode first; a second Esc closes the
        // overlay. That is the order the reader expects — the overlay is
        // the bigger thing that is in the way.
        if (presenting) {
          e.preventDefault();
          exitPresentation();
        } else if (overlayOpen) {
          e.preventDefault();
          closeOverlay();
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
    // The stage width was measured when the window was this size, so it has
    // to be measured again before anything is redrawn.
    measuredStageWidth = 0;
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

    // A deck named in the URL is opened straight away, so a link to a
    // particular deck works. Otherwise nothing is opened: the tree is
    // waiting for a file to be picked, and the overlay would otherwise
    // cover the page before the reader has chosen anything.
    const wanted = deckFromHash();
    if (wanted >= 0) {
      showLesson('slides');
      openDeck(wanted);
    }
  });
})();
