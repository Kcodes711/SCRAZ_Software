// SCRAZ Platform — shared navigation, public pages, and portal workflows.

class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

let csrfToken;

async function getCsrfToken() {
  if (csrfToken) return csrfToken;
  const response = await fetch('/api/csrf-token', { credentials: 'same-origin' });
  const result = await response.json();
  if (!response.ok) throw new ApiError(result.error || 'Unable to start a secure session.', response.status);
  csrfToken = result.csrfToken;
  return csrfToken;
}

async function apiRequest(url, options = {}) {
  const method = options.method || 'GET';
  const headers = { Accept: 'application/json', ...options.headers };
  const request = { method, headers, credentials: 'same-origin' };

  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    request.body = JSON.stringify(options.body);
  }
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    headers['X-CSRF-Token'] = await getCsrfToken();
  }

  let response;
  try {
    response = await fetch(url, request);
  } catch {
    throw new ApiError('Unable to connect to SCRAZ right now. Please try again in a moment.', 0);
  }

  if (response.status === 204) return null;
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new ApiError(result.error || 'The request could not be completed.', response.status);
  return result;
}

function showStatus(element, message, isError = false) {
  if (!element) return;
  element.textContent = message;
  element.classList.toggle('auth-alert-error', isError);
  element.classList.remove('hidden');
}

function hideStatus(element) {
  element?.classList.add('hidden');
}

function setBusy(form, busy) {
  form.querySelectorAll('button[type="submit"]').forEach(button => {
    button.disabled = busy;
    button.setAttribute('aria-busy', String(busy));
  });
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function emptyMessage(container, message) {
  container.replaceChildren(element('p', 'empty-state', message));
}

function statusBadge(status) {
  return element('span', `badge badge-status badge-${status}`, status.replaceAll('_', ' '));
}

function submissionStatusText(status) {
  return ({
    pending: 'Awaiting SCRAZ review',
    approved: 'Verified by SCRAZ',
    rejected: 'Follow-up needed'
  })[status] || status;
}

const hamburger = document.getElementById('hamburger');
const mobileMenu = document.getElementById('mobileMenu');

if (hamburger && mobileMenu) {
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

if ('IntersectionObserver' in window) {
  const revealObserver = new IntersectionObserver((entries, observer) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.style.opacity = '1';
        entry.target.style.transform = 'translateY(0)';
        observer.unobserve(entry.target);
      }
    });
  }, { threshold: 0.1 });

  document.querySelectorAll('.card, .step, .news-card, .news-list-item, .score-band, .reveal, .dash-stat, .dash-panel, .sidebar-widget').forEach(item => {
    item.style.opacity = '0';
    item.style.transform = 'translateY(20px)';
    item.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
    revealObserver.observe(item);
  });
}

const strip = document.querySelector('.strip-inner');
if (strip && !strip.dataset.duplicated) {
  strip.dataset.duplicated = 'true';
  strip.append(...Array.from(strip.cloneNode(true).childNodes));
}

const newsFilters = document.querySelectorAll('.filter-btn');
if (newsFilters.length) {
  const newsItems = document.querySelectorAll('.news-featured, .news-list-item');
  newsFilters.forEach(button => {
    const filter = button.dataset.filter || button.textContent.trim().toLowerCase();
    button.dataset.filter = filter;
    button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    button.addEventListener('click', () => {
      newsFilters.forEach(filterButton => {
        const active = filterButton === button;
        filterButton.classList.toggle('active', active);
        filterButton.setAttribute('aria-pressed', String(active));
      });
      newsItems.forEach(item => {
        const category = item.querySelector('.news-cat, .nlc')?.textContent.trim().toLowerCase();
        item.classList.toggle('hidden', filter !== 'all' && category !== filter);
      });
    });
  });
}

const galleryItems = Array.from(document.querySelectorAll('.gallery-item'));
if (galleryItems.length) {
  const lightbox = document.getElementById('lightbox');
  const lightboxImage = document.getElementById('lbImg');
  const visibleCount = document.getElementById('visibleCount');
  const galleryFilters = document.querySelectorAll('.f-btn');
  let visibleItems = galleryItems;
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

  function openLightbox(item) {
    currentIndex = visibleItems.indexOf(item);
    if (currentIndex < 0) return;
    previousFocus = document.activeElement;
    updateLightbox();
    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    document.getElementById('lbClose').focus();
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

  galleryItems.forEach(item => {
    item.setAttribute('role', 'button');
    item.tabIndex = 0;
    item.setAttribute('aria-label', `View image: ${item.dataset.title}`);
    item.addEventListener('click', () => openLightbox(item));
    item.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        openLightbox(item);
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

  galleryFilters.forEach(button => {
    button.setAttribute('aria-pressed', String(button.classList.contains('active')));
    button.addEventListener('click', () => {
      const filter = button.dataset.filter;
      galleryFilters.forEach(filterButton => {
        const active = filterButton === button;
        filterButton.classList.toggle('active', active);
        filterButton.setAttribute('aria-pressed', String(active));
      });
      visibleItems = galleryItems.filter(item => filter === 'all' || item.dataset.cat === filter);
      galleryItems.forEach(item => { item.style.display = visibleItems.includes(item) ? '' : 'none'; });
      visibleCount.textContent = String(visibleItems.length);
    });
  });
}

async function loadBusinessDashboard() {
  const dashboard = document.getElementById('portalDashboard');
  const guest = document.getElementById('portalGuest');
  const status = document.getElementById('portalStatus');
  const businessStatus = document.getElementById('businessStatus');
  const loginForm = document.getElementById('portalLoginForm');
  const registerForm = document.getElementById('portalRegisterForm');

  try {
    const { user } = await apiRequest('/api/auth/me');
    if (user.role !== 'business') throw new ApiError('Sign in with a business account to continue.', 403);
    const data = await apiRequest('/api/business/me');
    document.getElementById('portalUserName').textContent = user.name;
    document.getElementById('businessProfileName').textContent = `${data.business.name} · ${user.email}`;
    renderBusinessSubmissions(data.submissions);
    dashboard.classList.remove('hidden');
    guest.classList.add('hidden');
    loginForm.classList.add('hidden');
    registerForm.classList.add('hidden');
    hideStatus(status);
  } catch (error) {
    if (error.status === 401) {
      dashboard.classList.add('hidden');
      guest.classList.remove('hidden');
      loginForm.classList.remove('hidden');
      return;
    }
    if (error.status === 403) {
      showStatus(status, error.message, true);
      return;
    }
    showStatus(businessStatus, error.message, true);
  }
}

function renderBusinessSubmissions(submissions) {
  const list = document.getElementById('businessSubmissions');
  list.replaceChildren();
  if (!submissions.length) {
    emptyMessage(list, 'Your reports will appear here after you submit them.');
    return;
  }

  submissions.forEach(submission => {
    const card = element('article', 'record-card');
    const heading = element('div', 'record-heading');
    heading.append(element('h5', '', submission.title), statusBadge(submission.status));
    card.append(heading);
    card.append(element('p', 'record-meta', `${submission.category} · ${submission.created_at ? new Date(submission.created_at).toLocaleDateString() : ''}`));
    card.append(element('p', '', submission.description));
    if (Number(submission.amount) > 0) card.append(element('p', 'record-meta', `Reported value: ZMW ${Number(submission.amount).toLocaleString('en-ZM', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`));
    if (submission.evidence_url) {
      const link = element('a', 'record-link', 'View evidence link');
      link.href = submission.evidence_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      card.append(link);
    }
    if (submission.admin_note) card.append(element('p', 'record-note', `SCRAZ review: ${submission.admin_note}`));
    card.append(element('p', 'record-meta', submissionStatusText(submission.status)));
    list.append(card);
  });
}

const businessPortalPath = window.location.pathname.toLowerCase().endsWith('/business/portal.html');
if (businessPortalPath) {
  const loginForm = document.getElementById('portalLoginForm');
  const registerForm = document.getElementById('portalRegisterForm');
  const status = document.getElementById('portalStatus');
  const businessStatus = document.getElementById('businessStatus');
  const dashboard = document.getElementById('portalDashboard');
  const guest = document.getElementById('portalGuest');
  const logoutButton = document.getElementById('portalLogout');

  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.setAttribute('aria-pressed', String(tab.classList.contains('active')));
    tab.addEventListener('click', () => {
      document.querySelectorAll('.auth-tab').forEach(button => {
        const active = button === tab;
        button.classList.toggle('active', active);
        button.setAttribute('aria-pressed', String(active));
      });
      loginForm.classList.toggle('hidden', tab.dataset.target !== 'portalLoginForm');
      registerForm.classList.toggle('hidden', tab.dataset.target !== 'portalRegisterForm');
      hideStatus(status);
    });
  });

  loginForm.addEventListener('submit', async event => {
    event.preventDefault();
    setBusy(loginForm, true);
    try {
      await apiRequest('/api/auth/business/login', {
        method: 'POST',
        body: {
          email: document.getElementById('portalEmail').value,
          password: document.getElementById('portalPassword').value
        }
      });
      csrfToken = undefined;
      await loadBusinessDashboard();
    } catch (error) {
      showStatus(status, error.message, true);
    } finally {
      setBusy(loginForm, false);
    }
  });

  registerForm.addEventListener('submit', async event => {
    event.preventDefault();
    setBusy(registerForm, true);
    try {
      await apiRequest('/api/auth/business/register', {
        method: 'POST',
        body: {
          name: document.getElementById('portalName').value,
          email: document.getElementById('portalRegisterEmail').value,
          password: document.getElementById('portalRegisterPassword').value
        }
      });
      csrfToken = undefined;
      await loadBusinessDashboard();
    } catch (error) {
      showStatus(status, error.message, true);
    } finally {
      setBusy(registerForm, false);
    }
  });

  document.getElementById('submissionForm').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    setBusy(form, true);
    hideStatus(businessStatus);
    try {
      await apiRequest('/api/business/submissions', {
        method: 'POST',
        body: {
          title: document.getElementById('submissionTitle').value,
          category: document.getElementById('submissionCategory').value,
          description: document.getElementById('submissionDescription').value,
          amount: document.getElementById('submissionAmount').value,
          evidenceUrl: document.getElementById('submissionEvidence').value
        }
      });
      form.reset();
      showStatus(businessStatus, 'Your impact report has been sent to SCRAZ for review.');
      await loadBusinessDashboard();
    } catch (error) {
      showStatus(businessStatus, error.message, true);
    } finally {
      setBusy(form, false);
    }
  });

  logoutButton.addEventListener('click', async () => {
    logoutButton.disabled = true;
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
      csrfToken = undefined;
      dashboard.classList.add('hidden');
      guest.classList.remove('hidden');
      loginForm.classList.remove('hidden');
      loginForm.reset();
      registerForm.reset();
      document.getElementById('businessSubmissions').replaceChildren();
    } catch (error) {
      showStatus(businessStatus, error.message, true);
    } finally {
      logoutButton.disabled = false;
    }
  });

  loadBusinessDashboard();
}

const adminLoginPath = window.location.pathname.toLowerCase().endsWith('/admin.html');
if (adminLoginPath) {
  const form = document.getElementById('adminLoginForm');
  const status = document.getElementById('adminSignInAlert');

  apiRequest('/api/auth/me').then(({ user }) => {
    if (user.role === 'admin') window.location.assign('business/panel.html');
  }).catch(error => {
    if (error.status !== 401) showStatus(status, error.message, true);
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    setBusy(form, true);
    try {
      await apiRequest('/api/auth/admin/login', {
        method: 'POST',
        body: {
          email: document.getElementById('adminEmail').value,
          password: document.getElementById('adminPassword').value
        }
      });
      csrfToken = undefined;
      window.location.assign('business/panel.html');
    } catch (error) {
      showStatus(status, error.message, true);
    } finally {
      setBusy(form, false);
    }
  });
}

async function loadAdminOverview() {
  const status = document.getElementById('adminStatus');
  try {
    const data = await apiRequest('/api/admin/overview');
    document.getElementById('adminPendingReports').textContent = data.stats.pending_submissions;
    document.getElementById('adminPendingNeeds').textContent = data.stats.pending_needs;
    document.getElementById('adminBusinessCount').textContent = data.stats.businesses;
    renderAdminSubmissions(data.submissions);
    renderAdminNeeds(data.needs);
    hideStatus(status);
  } catch (error) {
    showStatus(status, error.message, true);
    if (error.status === 401 || error.status === 403) window.location.replace('../admin.html');
  }
}

function adminActionButton(label, className, action) {
  const button = element('button', className, label);
  button.type = 'button';
  button.addEventListener('click', action);
  return button;
}

function renderAdminSubmissions(submissions) {
  const list = document.getElementById('adminSubmissions');
  list.replaceChildren();
  if (!submissions.length) {
    emptyMessage(list, 'No impact reports have been submitted yet.');
    return;
  }

  submissions.forEach(submission => {
    const card = element('article', 'record-card');
    const heading = element('div', 'record-heading');
    heading.append(element('h5', '', submission.title), statusBadge(submission.status));
    card.append(heading);
    card.append(element('p', 'record-meta', `${submission.business_name} · ${submission.business_email} · ${submission.category}`));
    card.append(element('p', '', submission.description));
    if (Number(submission.amount) > 0) card.append(element('p', 'record-meta', `Reported value: ZMW ${Number(submission.amount).toLocaleString('en-ZM', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`));
    if (submission.evidence_url) {
      const link = element('a', 'record-link', 'Open evidence link');
      link.href = submission.evidence_url;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      card.append(link);
    }
    const reviewNote = element('textarea', 'form-control review-note');
    reviewNote.rows = 2;
    reviewNote.maxLength = 1000;
    reviewNote.placeholder = 'Optional note to the business';
    reviewNote.value = submission.admin_note || '';
    card.append(reviewNote);

    if (submission.status === 'pending') {
      const actions = element('div', 'record-actions');
      actions.append(
        adminActionButton('Approve report', 'btn-primary btn-sm', () => updateAdminRecord('submissions', submission.id, 'approved', reviewNote.value)),
        adminActionButton('Request follow-up', 'btn-outline-green btn-sm', () => updateAdminRecord('submissions', submission.id, 'rejected', reviewNote.value))
      );
      card.append(actions);
    } else {
      card.append(element('p', 'record-meta', submissionStatusText(submission.status)));
    }
    list.append(card);
  });
}

function renderAdminNeeds(needs) {
  const list = document.getElementById('adminNeeds');
  list.replaceChildren();
  if (!needs.length) {
    emptyMessage(list, 'No community requests have been sent yet.');
    return;
  }

  needs.forEach(need => {
    const card = element('article', 'record-card');
    const heading = element('div', 'record-heading');
    heading.append(element('h5', '', need.title), statusBadge(need.status));
    card.append(heading);
    card.append(element('p', 'record-meta', `${need.location} · ${need.category}${need.reporter_email ? ` · ${need.reporter_email}` : ''}`));
    card.append(element('p', '', need.description));
    const actions = element('div', 'record-actions');
    if (need.status === 'pending') {
      actions.append(
        adminActionButton('Publish on dashboard', 'btn-primary btn-sm', () => updateAdminRecord('needs', need.id, 'open')),
        adminActionButton('Decline request', 'btn-outline-green btn-sm', () => updateAdminRecord('needs', need.id, 'rejected'))
      );
    } else if (need.status === 'open') {
      actions.append(adminActionButton('Mark fulfilled', 'btn-primary btn-sm', () => updateAdminRecord('needs', need.id, 'fulfilled')));
    } else if (need.status === 'fulfilled') {
      actions.append(adminActionButton('Reopen need', 'btn-outline-green btn-sm', () => updateAdminRecord('needs', need.id, 'open')));
    } else {
      actions.append(adminActionButton('Publish on dashboard', 'btn-outline-green btn-sm', () => updateAdminRecord('needs', need.id, 'open')));
    }
    card.append(actions);
    list.append(card);
  });
}

async function updateAdminRecord(type, id, status, adminNote) {
  const feedback = document.getElementById('adminStatus');
  try {
    await apiRequest(`/api/admin/${type}/${id}`, {
      method: 'PATCH',
      body: { status, adminNote }
    });
    showStatus(feedback, 'Review decision saved.');
    await loadAdminOverview();
  } catch (error) {
    showStatus(feedback, error.message, true);
  }
}

const adminPanelPath = window.location.pathname.toLowerCase().endsWith('/business/panel.html');
if (adminPanelPath) {
  document.getElementById('adminLogout').addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
      csrfToken = undefined;
      window.location.assign('../admin.html');
    } catch (error) {
      showStatus(document.getElementById('adminStatus'), error.message, true);
      button.disabled = false;
    }
  });
  loadAdminOverview();
}

async function loadPublicDashboard() {
  const status = document.getElementById('publicDashboardStatus');
  try {
    const data = await apiRequest('/api/public/dashboard');
    document.getElementById('statBusinesses').textContent = data.stats.businesses;
    document.getElementById('statOpenNeeds').textContent = data.stats.open_needs;
    document.getElementById('statFulfilledNeeds').textContent = data.stats.fulfilled_needs;
    document.getElementById('statVerifiedReports').textContent = data.stats.verified_reports;
    renderLeaderboard('complianceLeaders', data.leaders, 'No businesses have verified reports yet. Share a report and help set a positive example.');
    renderLeaderboard('buildingMomentum', data.buildingMomentum, 'Verified progress will appear here as businesses build a record of community impact.');
    renderPublicNeeds('openCommunityNeeds', data.openNeeds, 'There are no published community needs right now. Have a need to share? Contact SCRAZ.');
    renderPublicNeeds('fulfilledCommunityNeeds', data.fulfilledNeeds, 'Completed community needs will be celebrated here once verified by SCRAZ.');
  } catch (error) {
    showStatus(status, error.message, true);
  }
}

function renderLeaderboard(id, businesses, emptyText) {
  const list = document.getElementById(id);
  list.replaceChildren();
  if (!businesses.length) {
    emptyMessage(list, emptyText);
    return;
  }
  businesses.forEach((business, index) => {
    const row = element('div', 'wall-item');
    row.append(element('span', `wall-rank ${index < 3 ? 'gold-rank' : ''}`, String(index + 1)));
    const name = element('div', 'wall-biz');
    name.append(element('strong', '', business.name));
    name.append(element('span', '', `${business.verified_reports} of ${business.reports} reports verified`));
    row.append(name);
    const score = element('div', 'wall-score-display');
    score.append(element('span', 'wall-pct', `${business.verificationRate}%`));
    score.append(element('span', 'record-meta', 'verified'));
    row.append(score);
    list.append(row);
  });
}

function renderPublicNeeds(id, needs, emptyText) {
  const list = document.getElementById(id);
  list.replaceChildren();
  if (!needs.length) {
    emptyMessage(list, emptyText);
    return;
  }
  needs.forEach(need => {
    const item = element('article', 'need-item');
    item.append(element('h4', '', need.title));
    item.append(element('p', '', `${need.location} · ${need.description}`));
    const meta = element('div', 'need-meta');
    meta.append(element('span', 'badge badge-gray', need.category));
    meta.append(statusBadge(need.status));
    item.append(meta);
    list.append(item);
  });
}

if (window.location.pathname.toLowerCase().endsWith('/dashboard.html')) loadPublicDashboard();

const communityNeedForm = document.getElementById('communityNeedForm');
if (communityNeedForm) {
  const status = document.getElementById('communityNeedStatus');
  communityNeedForm.addEventListener('submit', async event => {
    event.preventDefault();
    setBusy(communityNeedForm, true);
    hideStatus(status);
    try {
      const result = await apiRequest('/api/community/needs', {
        method: 'POST',
        body: {
          title: document.getElementById('needTitle').value,
          location: document.getElementById('needLocation').value,
          category: document.getElementById('needCategory').value,
          email: document.getElementById('needEmail').value,
          description: document.getElementById('needDescription').value
        }
      });
      communityNeedForm.reset();
      showStatus(status, result.message);
    } catch (error) {
      showStatus(status, error.message, true);
    } finally {
      setBusy(communityNeedForm, false);
    }
  });
}
