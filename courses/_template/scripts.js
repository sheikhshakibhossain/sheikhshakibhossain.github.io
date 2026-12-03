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

  // The placeholder is only shown while a course has no lessons at all.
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
})();
