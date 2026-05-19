// SCRAZ Platform — Main JavaScript

// Mobile menu toggle
const hamburger = document.getElementById('hamburger');
const mobileMenu = document.getElementById('mobileMenu');

if (hamburger && mobileMenu) {
  hamburger.addEventListener('click', () => {
    mobileMenu.classList.toggle('open');
  });
}

// Scroll reveal animation
const observer = new IntersectionObserver((entries) => {
  entries.forEach(entry => {
    if (entry.isIntersecting) {
      entry.target.style.opacity = '1';
      entry.target.style.transform = 'translateY(0)';
    }
  });
}, { threshold: 0.1 });

document.querySelectorAll('.card, .step, .news-card, .score-band').forEach(el => {
  el.style.opacity = '0';
  el.style.transform = 'translateY(20px)';
  el.style.transition = 'opacity 0.5s ease, transform 0.5s ease';
  observer.observe(el);
});

// Duplicate marquee strip for seamless loop
const strip = document.querySelector('.strip-inner');
if (strip) {
  strip.innerHTML += strip.innerHTML;
}

// Authentication helpers for static portal pages
const pageUrl = window.location.href;
const isBusinessPortal = pageUrl.includes('business/portal.html');
const isAdminLoginPage = pageUrl.includes('/admin.html') || pageUrl.endsWith('admin.html');
const isAdminPanelPage = pageUrl.includes('business/panel.html');

const authStore = {
  businessKey: 'scrazBusinessAuth',
  businessNameKey: 'scrazBusinessName',
  adminKey: 'scrazAdminAuth',
  isBusinessLoggedIn() {
    return localStorage.getItem(this.businessKey) === 'true';
  },
  getBusinessName() {
    return localStorage.getItem(this.businessNameKey) || 'Business Partner';
  },
  signInBusiness(name) {
    localStorage.setItem(this.businessKey, 'true');
    localStorage.setItem(this.businessNameKey, name);
  },
  signOutBusiness() {
    localStorage.removeItem(this.businessKey);
    localStorage.removeItem(this.businessNameKey);
  },
  isAdminLoggedIn() {
    return localStorage.getItem(this.adminKey) === 'true';
  },
  signInAdmin() {
    localStorage.setItem(this.adminKey, 'true');
  },
  signOutAdmin() {
    localStorage.removeItem(this.adminKey);
  }
};

function showElement(element) {
  if (element) element.classList.remove('hidden');
}

function hideElement(element) {
  if (element) element.classList.add('hidden');
}

function setTabActive(targetId) {
  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.classList.toggle('active', tab.dataset.target === targetId);
  });
  document.querySelectorAll('.auth-form').forEach(form => {
    form.classList.toggle('hidden', form.id !== targetId);
  });
}

function showAdminRedirect(message) {
  const alertBox = document.getElementById('adminSignInAlert');
  if (alertBox) {
    alertBox.textContent = message;
    showElement(alertBox);
  }
  setTimeout(() => {
    window.location.href = 'business/panel.html';
  }, 1200);
}

if (isAdminLoginPage) {
  const adminLoginForm = document.getElementById('adminLoginForm');
  const adminAlert = document.getElementById('adminSignInAlert');

  if (authStore.isAdminLoggedIn()) {
    if (adminAlert) {
      adminAlert.textContent = 'Already signed in. Redirecting to the admin panel...';
      showElement(adminAlert);
    }
    setTimeout(() => {
      window.location.href = 'business/panel.html';
    }, 1200);
  }

  if (adminLoginForm) {
    adminLoginForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const username = document.getElementById('adminUsername')?.value.trim();
      const password = document.getElementById('adminPassword')?.value.trim();
      if (username === 'admin' && password === 'SCRAZ2025!') {
        authStore.signInAdmin();
        showAdminRedirect('Admin access granted. Redirecting...');
      } else {
        if (adminAlert) {
          adminAlert.textContent = 'Invalid administrator credentials. Please try again.';
          showElement(adminAlert);
        }
      }
    });
  }
}

if (isAdminPanelPage) {
  if (!authStore.isAdminLoggedIn()) {
    window.location.href = '../admin.html';
  }
  const logoutButton = document.getElementById('adminLogout');
  if (logoutButton) {
    logoutButton.addEventListener('click', () => {
      authStore.signOutAdmin();
      window.location.href = '../admin.html';
    });
  }
}

if (isBusinessPortal) {
  const loginForm = document.getElementById('portalLoginForm');
  const registerForm = document.getElementById('portalRegisterForm');
  const portalStatus = document.getElementById('portalStatus');
  const userNameElement = document.getElementById('portalUserName');
  const dashboardSection = document.getElementById('portalDashboard');
  const guestSection = document.getElementById('portalGuest');
  const logoutButton = document.getElementById('portalLogout');

  function showDashboard() {
    if (userNameElement) userNameElement.textContent = authStore.getBusinessName();
    showElement(dashboardSection);
    hideElement(guestSection);
    hideElement(portalStatus);
  }

  function showPortalEntry() {
    hideElement(dashboardSection);
    showElement(guestSection);
    hideElement(portalStatus);
  }

  document.querySelectorAll('.auth-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      setTabActive(tab.dataset.target);
      hideElement(portalStatus);
    });
  });

  if (authStore.isBusinessLoggedIn()) {
    showDashboard();
    setTabActive('portalLoginForm');
  } else {
    showPortalEntry();
  }

  if (loginForm) {
    loginForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const email = document.getElementById('portalEmail')?.value.trim();
      const name = email?.split('@')[0] || 'Partner';
      if (email && email.includes('@')) {
        authStore.signInBusiness(name);
        if (portalStatus) {
          portalStatus.textContent = 'Welcome back. Signing you in...';
          showElement(portalStatus);
        }
        showDashboard();
      } else if (portalStatus) {
        portalStatus.textContent = 'Please enter a valid business email address.';
        showElement(portalStatus);
      }
    });
  }

  if (registerForm) {
    registerForm.addEventListener('submit', (event) => {
      event.preventDefault();
      const name = document.getElementById('portalName')?.value.trim();
      const email = document.getElementById('portalRegisterEmail')?.value.trim();
      const password = document.getElementById('portalRegisterPassword')?.value.trim();
      if (name && email && email.includes('@') && password.length >= 6) {
        authStore.signInBusiness(name);
        if (portalStatus) {
          portalStatus.textContent = 'Account created. You are now signed in.';
          showElement(portalStatus);
        }
        showDashboard();
      } else if (portalStatus) {
        portalStatus.textContent = 'Please complete all fields and choose a password of 6+ characters.';
        showElement(portalStatus);
      }
    });
  }

  if (logoutButton) {
    logoutButton.addEventListener('click', () => {
      authStore.signOutBusiness();
      showPortalEntry();
      setTabActive('portalLoginForm');
    });
  }
}
