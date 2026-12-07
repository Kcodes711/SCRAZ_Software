function setupNavigation() {
  const hamburger = document.getElementById('hamburger');
  const mobileMenu = document.getElementById('mobileMenu');
  if (!hamburger || !mobileMenu) return;

  hamburger.setAttribute('aria-label', 'Open navigation menu');
  hamburger.setAttribute('aria-expanded', 'false');
  hamburger.setAttribute('aria-controls', 'mobileMenu');

  const closeMenu = () => {
    mobileMenu.classList.remove('open');
    hamburger.setAttribute('aria-expanded', 'false');
    hamburger.setAttribute('aria-label', 'Open navigation menu');
  };

  hamburger.addEventListener('click', () => {
    const isOpen = mobileMenu.classList.toggle('open');
    hamburger.setAttribute('aria-expanded', String(isOpen));
    hamburger.setAttribute('aria-label', isOpen ? 'Close navigation menu' : 'Open navigation menu');
  });
  mobileMenu.querySelectorAll('a').forEach(link => link.addEventListener('click', closeMenu));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && mobileMenu.classList.contains('open')) {
      closeMenu();
      hamburger.focus();
    }
  });
}

function setupNewsFilters() {
  const buttons = document.querySelectorAll('.filter-btn');
  if (!buttons.length) return;
  const items = document.querySelectorAll('.news-featured, .news-list-item');

  buttons.forEach(button => {
    const filter = button.dataset.filter || button.textContent.trim().toLowerCase();
    button.dataset.filter = filter;
    button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    button.addEventListener('click', () => {
      buttons.forEach(filterButton => {
        const active = filterButton === button;
        filterButton.classList.toggle('active', active);
        filterButton.setAttribute('aria-pressed', String(active));
      });
      items.forEach(item => {
        const category = item.querySelector('.news-cat, .nlc')?.textContent.trim().toLowerCase();
        item.classList.toggle('hidden', filter !== 'all' && category !== filter);
      });
    });
  });
}

function setupGallery() {
  const items = Array.from(document.querySelectorAll('.gallery-item'));
  if (!items.length) return;

  const lightbox = document.getElementById('lightbox');
  const lightboxImage = document.getElementById('lbImg');
  const visibleCount = document.getElementById('visibleCount');
  const filters = document.querySelectorAll('.f-btn');
  let visibleItems = items;
  let currentIndex = 0;
  let previousFocus;

  function updateLightbox() {
    const item = visibleItems[currentIndex];
    if (!item) return;
    const image = item.querySelector('img');
    lightboxImage.src = image.src;
    lightboxImage.alt = image.alt;
    document.getElementById('lbTitle').textContent = item.dataset.title;
    document.getElementById('lbDesc').textContent = item.dataset.desc;
    document.getElementById('lbCounter').textContent = `${currentIndex + 1} / ${visibleItems.length}`;
  }

  function closeLightbox() {
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    previousFocus?.focus();
  }

  function moveLightbox(direction) {
    currentIndex = (currentIndex + direction + visibleItems.length) % visibleItems.length;
    updateLightbox();
  }

  items.forEach(item => {
    item.setAttribute('role', 'button');
    item.tabIndex = 0;
    item.setAttribute('aria-label', `View image: ${item.dataset.title}`);
    item.addEventListener('click', () => {
      currentIndex = visibleItems.indexOf(item);
      if (currentIndex < 0) return;
      previousFocus = document.activeElement;
      updateLightbox();
      lightbox.classList.add('open');
      lightbox.setAttribute('aria-hidden', 'false');
      document.body.style.overflow = 'hidden';
      document.getElementById('lbClose').focus();
    });
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        item.click();
      }
    });
  });

  document.getElementById('lbClose').addEventListener('click', closeLightbox);
  lightbox.addEventListener('click', event => {
    if (event.target === lightbox) closeLightbox();
  });
  document.getElementById('lbNext').addEventListener('click', () => moveLightbox(1));
  document.getElementById('lbPrev').addEventListener('click', () => moveLightbox(-1));
  document.addEventListener('keydown', event => {
    if (!lightbox.classList.contains('open')) return;
    if (event.key === 'ArrowRight') moveLightbox(1);
    if (event.key === 'ArrowLeft') moveLightbox(-1);
    if (event.key === 'Escape') closeLightbox();
  });

  filters.forEach(button => {
    button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    button.addEventListener('click', () => {
      const filter = button.dataset.filter;
      filters.forEach(filterButton => {
        const active = filterButton === button;
        filterButton.classList.toggle('active', active);
        filterButton.setAttribute('aria-pressed', String(active));
      });
      visibleItems = items.filter(item => filter === 'all' || item.dataset.cat === filter);
      items.forEach(item => { item.style.display = visibleItems.includes(item) ? '' : 'none'; });
      visibleCount.textContent = String(visibleItems.length);
    });
  });
}

setupNavigation();
setupNewsFilters();
setupGallery();
