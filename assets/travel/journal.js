(() => {
  const journal = document.querySelector('.journey');
  if (!journal) return;
  const chapters = [...journal.querySelectorAll('.journey-chapter')];
  const stopLinks = [...journal.querySelectorAll('[data-stop-link]')];
  const previews = [...journal.querySelectorAll('[data-preview]')];
  const notes = journal.querySelector('#field-notes');
  let activeId = null;

  function previewCity(id) {
    for (const preview of previews) preview.hidden = preview.dataset.preview !== id;
    for (const link of stopLinks) {
      if (link.dataset.stopLink === id) link.setAttribute('aria-current', 'location');
      else link.removeAttribute('aria-current');
    }
    document.dispatchEvent(new CustomEvent('travel:active', {detail: id}));
  }

  function markChapter(id) {
    if (id === activeId) return;
    activeId = id;
    if (id) previewCity(id);
  }

  document.addEventListener('travel:select', event => {
    if (chapters.some(item => item.id === event.detail)) previewCity(event.detail);
  });
  for (const link of stopLinks) link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    const id = link.dataset.stopLink;
    previewCity(id);
    document.dispatchEvent(new CustomEvent('travel:focus', {detail: id}));
  });
  previewCity(previews.find(preview => !preview.hidden).dataset.preview);
  function syncChapter() {
    const line = Math.min(innerHeight * .42, 320);
    const current = notes.getBoundingClientRect().top <= line
      ? chapters.filter(item => item.getBoundingClientRect().top <= line).pop() || chapters[0]
      : null;
    markChapter(current?.id ?? null);
  }
  let scheduled = false;
  window.addEventListener('scroll', () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => { scheduled = false; syncChapter(); });
  }, {passive:true});
  window.addEventListener('resize', syncChapter);
  syncChapter();

  const dialog = journal.querySelector('dialog');
  const links = [...journal.querySelectorAll('[data-photo]')];
  if (typeof dialog.showModal !== 'function') return;
  const image = dialog.querySelector('.viewer-image');
  const close = dialog.querySelector('.viewer-close');
  let index = 0;
  function displayPhoto(position) {
    index = (position + links.length) % links.length;
    const link = links[index];
    image.src = link.href;
    image.alt = link.querySelector('img').alt;
    dialog.querySelector('.viewer-caption').textContent = link.dataset.caption;
    dialog.querySelector('.viewer-place').textContent = link.dataset.place;
    dialog.querySelector('.viewer-meta').textContent = link.dataset.date + ' · ' + (index + 1) + ' / ' + links.length;
  }
  links.forEach((link, position) => link.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    displayPhoto(position);
    dialog.showModal();
    close.focus();
  }));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => {
    if (event.target === dialog && !event.target.matches(':hover')) dialog.close();
    const step = event.target.closest('[data-step]');
    if (step) displayPhoto(index + Number(step.dataset.step));
  });
  dialog.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') displayPhoto(index - 1);
    if (event.key === 'ArrowRight') displayPhoto(index + 1);
  });
})();
