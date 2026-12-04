const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const bcrypt = require('bcryptjs');
const session = require('express-session');
const { newDb } = require('pg-mem');
const { migrate } = require('../db/migrate');
const { createApp } = require('../server');

class MemorySessionStore extends session.Store {
  constructor() {
    super();
    this.sessions = new Map();
  }

  get(id, callback) {
    callback(null, this.sessions.get(id) || null);
  }

  set(id, value, callback) {
    this.sessions.set(id, JSON.parse(JSON.stringify(value)));
    callback?.(null);
  }

  destroy(id, callback) {
    this.sessions.delete(id);
    callback?.(null);
  }

  touch(id, value, callback) {
    this.set(id, value, callback);
  }
}

function createApiClient(origin) {
  let cookie = '';
  let csrfToken = '';

  function rememberCookie(response) {
    const cookieHeader = response.headers.get('set-cookie');
    if (cookieHeader) cookie = cookieHeader.split(';', 1)[0];
  }

  async function getToken() {
    const response = await fetch(`${origin}/api/csrf-token`, {
      headers: cookie ? { Cookie: cookie } : {}
    });
    rememberCookie(response);
    const result = await response.json();
    csrfToken = result.csrfToken;
    return csrfToken;
  }

  return {
    set csrfToken(value) {
      csrfToken = value;
    },
    async request(path, { method = 'GET', body, csrf = true } = {}) {
      const headers = {};
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && csrf) {
        headers['X-CSRF-Token'] = csrfToken || await getToken();
      }
      if (cookie) headers.Cookie = cookie;

      const response = await fetch(`${origin}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body)
      });
      rememberCookie(response);
      const result = response.status === 204 ? null : await response.json();
      return { status: response.status, data: result };
    }
  };
}

let pool;
let server;
let origin;
let adminPassword;

before(async () => {
  const database = newDb();
  const { Pool } = database.adapters.createPg();
  pool = new Pool();
  await migrate(pool);

  adminPassword = 'LocalTestAdminPassword!2026';
  await pool.query(
    `INSERT INTO users (email, password_hash, role, name)
     VALUES ($1, $2, 'admin', 'SCRAZ Test Administrator')`,
    ['admin@example.test', await bcrypt.hash(adminPassword, 4)]
  );

  const app = createApp({
    pool,
    sessionStore: new MemorySessionStore(),
    sessionSecret: 'test-secret-with-more-than-thirty-two-bytes',
    production: false
  });
  server = await new Promise(resolve => {
    const listeningServer = app.listen(0, '127.0.0.1', () => resolve(listeningServer));
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  if (pool) await pool.end();
});

test('business users can register, submit reports, and access only their own portal', async () => {
  const client = createApiClient(origin);
  const missingCsrf = await client.request('/api/community/needs', {
    method: 'POST',
    csrf: false,
    body: {}
  });
  assert.equal(missingCsrf.status, 403);

  const registration = await client.request('/api/auth/business/register', {
    method: 'POST',
    body: {
      name: 'Test Community Partner',
      email: 'PARTNER@example.test',
      password: 'BusinessPassword!2026'
    }
  });
  assert.equal(registration.status, 201);
  assert.equal(registration.data.user.email, 'partner@example.test');
  client.csrfToken = '';

  const profile = await client.request('/api/business/me');
  assert.equal(profile.status, 200);
  assert.equal(profile.data.business.name, 'Test Community Partner');
  assert.deepEqual(profile.data.submissions, []);

  const submission = await client.request('/api/business/submissions', {
    method: 'POST',
    body: {
      title: 'School library materials',
      category: 'Education',
      description: 'Books and learning resources were delivered to the community school.',
      amount: '12500.00',
      evidenceUrl: 'https://example.test/evidence'
    }
  });
  assert.equal(submission.status, 201);
  assert.equal(submission.data.submission.status, 'pending');

  const duplicate = await client.request('/api/auth/business/register', {
    method: 'POST',
    body: {
      name: 'Duplicate Partner',
      email: 'partner@example.test',
      password: 'BusinessPassword!2026'
    }
  });
  assert.equal(duplicate.status, 409);

  const invalidEvidence = await client.request('/api/business/submissions', {
    method: 'POST',
    body: {
      title: 'Invalid report',
      category: 'Education',
      description: 'Evidence links must use http or https.',
      evidenceUrl: 'javascript:alert(1)'
    }
  });
  assert.equal(invalidEvidence.status, 400);

  const admin = createApiClient(origin);
  const login = await admin.request('/api/auth/admin/login', {
    method: 'POST',
    body: { email: 'admin@example.test', password: adminPassword }
  });
  assert.equal(login.status, 200);
  admin.csrfToken = '';

  const overview = await admin.request('/api/admin/overview');
  assert.equal(overview.status, 200);
  const submittedReport = overview.data.submissions.find(item => item.title === 'School library materials');
  assert.ok(submittedReport);

  const review = await admin.request(`/api/admin/submissions/${submittedReport.id}`, {
    method: 'PATCH',
    body: { status: 'approved', adminNote: 'Evidence reviewed and approved.' }
  });
  assert.equal(review.status, 200);
  assert.equal(review.data.submission.status, 'approved');

  const dashboard = await client.request('/api/public/dashboard');
  assert.ok(dashboard.data.leaders[0], JSON.stringify(dashboard.data));
  assert.equal(dashboard.data.leaders[0].name, 'Test Community Partner');
  assert.equal(dashboard.data.leaders[0].verificationRate, 100);
});

test('community requests stay private until review and become public after approval', async () => {
  const client = createApiClient(origin);
  const request = await client.request('/api/community/needs', {
    method: 'POST',
    body: {
      title: 'Safe drinking water',
      location: 'Matero',
      category: 'Water',
      description: 'A community water point needs repair.',
      email: 'resident@example.test'
    }
  });
  assert.equal(request.status, 201);
  assert.equal(request.data.need.status, 'pending');

  const dashboardBeforeReview = await client.request('/api/public/dashboard');
  assert.equal(dashboardBeforeReview.status, 200);
  assert.equal(dashboardBeforeReview.data.stats.open_needs, 0);
  assert.equal(dashboardBeforeReview.data.openNeeds.length, 0);

  const admin = createApiClient(origin);
  const login = await admin.request('/api/auth/admin/login', {
    method: 'POST',
    body: { email: 'admin@example.test', password: adminPassword }
  });
  assert.equal(login.status, 200);
  admin.csrfToken = '';

  const overview = await admin.request('/api/admin/overview');
  assert.equal(overview.status, 200);
  const need = overview.data.needs.find(item => item.title === 'Safe drinking water');
  assert.ok(need);

  const published = await admin.request(`/api/admin/needs/${need.id}`, {
    method: 'PATCH',
    body: { status: 'open' }
  });
  assert.equal(published.status, 200);

  const dashboardAfterReview = await client.request('/api/public/dashboard');
  assert.equal(dashboardAfterReview.data.stats.open_needs, 1);
  assert.equal(dashboardAfterReview.data.openNeeds[0].title, 'Safe drinking water');

  const fulfilled = await admin.request(`/api/admin/needs/${need.id}`, {
    method: 'PATCH',
    body: { status: 'fulfilled' }
  });
  assert.equal(fulfilled.status, 200);
  const completedDashboard = await client.request('/api/public/dashboard');
  assert.equal(completedDashboard.data.stats.fulfilled_needs, 1);
  assert.equal(completedDashboard.data.fulfilledNeeds[0].title, 'Safe drinking water');
});

test('business sessions cannot access admin tools and logout expires the session', async () => {
  const business = createApiClient(origin);
  const login = await business.request('/api/auth/business/login', {
    method: 'POST',
    body: { email: 'partner@example.test', password: 'BusinessPassword!2026' }
  });
  assert.equal(login.status, 200);
  business.csrfToken = '';

  const forbidden = await business.request('/api/admin/overview');
  assert.equal(forbidden.status, 403);

  const logout = await business.request('/api/auth/logout', { method: 'POST' });
  assert.equal(logout.status, 204);
  const profile = await business.request('/api/business/me');
  assert.equal(profile.status, 401);
});

test('serves the public site and keeps server files private', async () => {
  const homepage = await fetch(`${origin}/`);
  assert.equal(homepage.status, 200);
  assert.match(homepage.headers.get('content-type'), /text\/html/);
  assert.match(await homepage.text(), /SCRAZ/);

  const frontend = await fetch(`${origin}/main.js`);
  assert.equal(frontend.status, 200);
  assert.match(frontend.headers.get('content-type'), /javascript/);

  for (const path of ['/server.js', '/.env.example', '/db/schema.sql']) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 404);
    assert.doesNotMatch(await response.text(), /DATABASE_URL|function createApp|CREATE TABLE/);
  }

  const health = await fetch(`${origin}/api/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: 'ok' });
});
