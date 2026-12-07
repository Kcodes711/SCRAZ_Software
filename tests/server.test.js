const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { after, before, test } = require('node:test');
const app = require('../server');

let server;
let origin;

before(async () => {
  server = await new Promise(resolve => {
    const listeningServer = app.listen(0, '127.0.0.1', () => resolve(listeningServer));
  });
  origin = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolve, reject) => {
    server.close(error => error ? reject(error) : resolve());
  });
});

test('serves the public website with embedded Google Forms', async () => {
  const homepage = await fetch(`${origin}/`);
  assert.equal(homepage.status, 200);
  assert.match(homepage.headers.get('content-type'), /text\/html/);
  assert.match(await homepage.text(), /Share a Business Impact Update/);

  const businessPage = await fetch(`${origin}/business/portal.html`);
  assert.equal(businessPage.status, 200);
  const businessHtml = await businessPage.text();
  assert.match(businessHtml, /No account is needed/);
  assert.match(businessHtml, /1FAIpQLSfhZ8ydGJzPNkipltKlf2fb3t0y3B5gSB7F1eiYPGbmeWlABQ\/viewform\?embedded=true/);
  assert.match(businessHtml, /title="SCRAZ Business Community Impact Report"/);

  const communityPage = await fetch(`${origin}/contact.html`);
  assert.equal(communityPage.status, 200);
  const communityHtml = await communityPage.text();
  assert.match(communityHtml, /1FAIpQLSexJY5ttKkZUFJ2AMcKIzsGr19OjaF3qtAI33qpWgMU3oaaNQ\/viewform\?embedded=true/);
  assert.match(communityHtml, /title="SCRAZ Community Need and Support Request"/);

  const csp = businessPage.headers.get('content-security-policy');
  assert.match(csp, /frame-src[^;]*https:\/\/docs\.google\.com/);
  assert.match(businessHtml, /mailto:scraz\.org@gmail\.com/);
  assert.match(communityHtml, /mailto:scraz\.org@gmail\.com/);
});

test('does not expose application files or obsolete login APIs', async () => {
  for (const path of ['/server.js', '/package.json', '/.env.example', '/db/schema.sql', '/api/auth/me']) {
    const response = await fetch(`${origin}${path}`);
    assert.equal(response.status, 404, `${path} should not be publicly available`);
  }
});

test('displays both official phone numbers consistently across public pages', async () => {
  for (const page of [
    '/index.html',
    '/about.html',
    '/news.html',
    '/images.html',
    '/dashboard.html',
    '/contact.html',
    '/admin.html',
    '/business/portal.html'
  ]) {
    const response = await fetch(`${origin}${page}`);
    assert.equal(response.status, 200, `${page} should be available`);
    const html = await response.text();
    assert.match(html, /href="tel:\+260977933722">\+260 977 933 722/, `${page} should include the first official number`);
    assert.match(html, /href="tel:\+260979613331">\+260 979 613 331/, `${page} should include the second official number`);
    assert.doesNotMatch(html, /\+260 XXX XXX XXX/, `${page} should not contain a placeholder number`);
  }
});

test('public dashboard does not present unverified live metrics', async () => {
  const response = await fetch(`${origin}/dashboard.html`);
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /not published automatically/);
  assert.match(html, /No public updates have been posted/);
  assert.doesNotMatch(html, /statBusinesses|statVerifiedReports|\/api\/public\/dashboard/);
  assert.match(html, /Cholera outbreak response: SCRAZ mobilizes with the Ministry of Health/);
  assert.match(html, /Prevent infection/);
  assert.match(html, /Know the symptoms/);
  assert.match(html, /What to do now/);
  assert.match(html, /seek care at the nearest health facility/i);
  assert.match(html, /www\.who\.int\/news-room\/fact-sheets\/detail\/cholera/);
  assert.match(html, /www\.moh\.gov\.zm/);
});

test('GitHub Pages root mirrors the tested public site', async () => {
  const root = path.resolve(__dirname, '..');
  assert.equal(fs.readFileSync(path.join(root, 'CNAME'), 'utf8').trim(), 'www.scraz.org');
  for (const relativePath of [
    'index.html',
    'contact.html',
    'business/portal.html',
    'dashboard.html',
    'main.js',
    'css/style.css'
  ]) {
    const publicFile = fs.readFileSync(path.join(root, 'public', relativePath));
    const pagesFile = fs.readFileSync(path.join(root, relativePath));
    assert.deepEqual(pagesFile, publicFile, `${relativePath} must be synchronized for GitHub Pages`);
  }
});
