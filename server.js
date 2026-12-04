require('dotenv').config();

const crypto = require('node:crypto');
const path = require('node:path');
const bcrypt = require('bcryptjs');
const connectPgSimple = require('connect-pg-simple');
const express = require('express');
const { rateLimit } = require('express-rate-limit');
const session = require('express-session');
const helmet = require('helmet');
const { Pool } = require('pg');
const { migrate } = require('./db/migrate');

const ROOT = __dirname;
const PUBLIC_DIR = path.join(ROOT, 'public');
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_MAX_BYTES = 72;
const SUBMISSION_CATEGORIES = new Set([
  'Healthcare',
  'Education',
  'Water',
  'Infrastructure',
  'Skills Training',
  'Environment',
  'Other'
]);
const NEED_CATEGORIES = SUBMISSION_CATEGORIES;

function isValidEmail(value) {
  return typeof value === 'string'
    && value.length <= 254
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function normalizeEmail(value) {
  return value.trim().toLowerCase();
}

function requiredText(value, label, maxLength) {
  if (typeof value !== 'string') return { error: `${label} is required.` };
  const normalized = value.trim();
  if (!normalized) return { error: `${label} is required.` };
  if (normalized.length > maxLength) return { error: `${label} must be ${maxLength} characters or fewer.` };
  return { value: normalized };
}

function validPassword(value) {
  return typeof value === 'string'
    && value.length >= PASSWORD_MIN_LENGTH
    && Buffer.byteLength(value, 'utf8') <= PASSWORD_MAX_BYTES;
}

function parsePositiveId(value) {
  if (!/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function validateEvidenceUrl(value) {
  if (value === undefined || value === null || value === '') return { value: null };
  if (typeof value !== 'string' || value.length > 1000) {
    return { error: 'Evidence link must be 1,000 characters or fewer.' };
  }

  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol)) return { error: 'Evidence link must use http or https.' };
    return { value: url.toString() };
  } catch {
    return { error: 'Enter a valid evidence link.' };
  }
}

function publicUser(user) {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    businessId: user.business_id
  };
}

function asyncRoute(handler) {
  return (req, res, next) => Promise.resolve(handler(req, res, next)).catch(next);
}

function createApp({ pool, sessionStore, sessionSecret, production = process.env.NODE_ENV === 'production' }) {
  if (!pool || !sessionStore) throw new Error('A database pool and PostgreSQL session store are required.');
  if (!sessionSecret || Buffer.byteLength(sessionSecret, 'utf8') < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 bytes.');
  }

  const app = express();
  app.disable('x-powered-by');
  if (production) app.set('trust proxy', 1);

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        connectSrc: ["'self'"],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        formAction: ["'self'", 'mailto:'],
        frameAncestors: ["'self'"],
        imgSrc: ["'self'", 'data:'],
        objectSrc: ["'none'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        upgradeInsecureRequests: production ? [] : null
      }
    },
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' }
  }));
  app.use(express.json({ limit: '32kb', strict: true }));
  app.use(session({
    name: 'scraz.sid',
    secret: sessionSecret,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: production,
      maxAge: SESSION_TTL_MS
    }
  }));

  const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' }
  });
  const publicFormLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 10,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: { error: 'Too many requests. Please try again later.' }
  });

  app.get('/api/health', asyncRoute(async (req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ok' });
  }));

  app.get('/api/csrf-token', (req, res) => {
    if (!req.session.csrfToken) req.session.csrfToken = crypto.randomBytes(32).toString('hex');
    res.set('Cache-Control', 'no-store');
    res.json({ csrfToken: req.session.csrfToken });
  });

  app.use('/api', (req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();

    const token = req.get('x-csrf-token');
    const expectedToken = req.session.csrfToken;
    if (typeof token !== 'string' || typeof expectedToken !== 'string') {
      return res.status(403).json({ error: 'Your security token is missing or expired. Refresh the page and try again.' });
    }

    const supplied = Buffer.from(token);
    const expected = Buffer.from(expectedToken);
    if (supplied.length !== expected.length || !crypto.timingSafeEqual(supplied, expected)) {
      return res.status(403).json({ error: 'Your security token is invalid. Refresh the page and try again.' });
    }
    next();
  });

  app.post('/api/auth/business/register', authLimiter, asyncRoute(async (req, res) => {
    const name = requiredText(req.body?.name, 'Company name', 120);
    const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';
    const password = req.body?.password;

    if (name.error) return res.status(400).json({ error: name.error });
    if (!isValidEmail(email)) return res.status(400).json({ error: 'Enter a valid business email address.' });
    if (!validPassword(password)) {
      return res.status(400).json({ error: 'Password must be at least 8 characters and no more than 72 UTF-8 bytes.' });
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const connection = await pool.connect();
    let user;

    try {
      await connection.query('BEGIN');
      const businessResult = await connection.query(
        'INSERT INTO businesses (name) VALUES ($1) RETURNING id, name',
        [name.value]
      );
      const accountResult = await connection.query(
        `INSERT INTO users (email, password_hash, role, name, business_id)
         VALUES ($1, $2, 'business', $3, $4)
         RETURNING id, email, name, role, business_id`,
        [email, passwordHash, name.value, businessResult.rows[0].id]
      );
      user = accountResult.rows[0];
      await connection.query('COMMIT');
    } catch (error) {
      await connection.query('ROLLBACK');
      if (error.code === '23505') return res.status(409).json({ error: 'An account already exists for that email. Please sign in instead.' });
      throw error;
    } finally {
      connection.release();
    }

    await establishSession(req, user);
    res.status(201).json({ user: publicUser(user) });
  }));

  app.post('/api/auth/business/login', authLimiter, asyncRoute(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';
    const password = req.body?.password;
    if (!isValidEmail(email) || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Enter your email and password.' });
    }

    const result = await pool.query(
      `SELECT id, email, password_hash, role, name, business_id
       FROM users WHERE email = $1 AND role = 'business'`,
      [email]
    );
    const user = result.rows[0];
    if (!user || !await bcrypt.compare(password, user.password_hash)) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    await establishSession(req, user);
    res.json({ user: publicUser(user) });
  }));

  app.post('/api/auth/admin/login', authLimiter, asyncRoute(async (req, res) => {
    const email = typeof req.body?.email === 'string' ? normalizeEmail(req.body.email) : '';
    const password = req.body?.password;
    if (!isValidEmail(email) || typeof password !== 'string' || !password) {
      return res.status(400).json({ error: 'Enter your administrator email and password.' });
    }

    const result = await pool.query(
      `SELECT id, email, password_hash, role, name, business_id
       FROM users WHERE email = $1 AND role = 'admin'`,
      [email]
    );
    const user = result.rows[0];
    if (!user || !await bcrypt.compare(password, user.password_hash)) {
      return res.status(401).json({ error: 'Email or password is incorrect.' });
    }

    await establishSession(req, user);
    res.json({ user: publicUser(user) });
  }));

  app.get('/api/auth/me', (req, res) => {
    if (!req.session.user) return res.status(401).json({ error: 'Sign in to continue.' });
    res.json({ user: req.session.user });
  });

  app.post('/api/auth/logout', asyncRoute(async (req, res) => {
    await destroySession(req);
    res.clearCookie('scraz.sid', {
      httpOnly: true,
      sameSite: 'lax',
      secure: production,
      path: '/'
    });
    res.status(204).end();
  }));

  app.get('/api/business/me', requireRole('business'), asyncRoute(async (req, res) => {
    const business = await pool.query(
      `SELECT b.id, b.name, b.created_at
       FROM businesses b WHERE b.id = $1`,
      [req.session.user.businessId]
    );
    if (!business.rows[0]) return res.status(404).json({ error: 'Business profile not found.' });

    const submissions = await pool.query(
      `SELECT id, title, category, description, amount, evidence_url, status, admin_note, created_at, reviewed_at
       FROM csr_submissions WHERE business_id = $1 ORDER BY created_at DESC LIMIT 100`,
      [req.session.user.businessId]
    );
    res.json({ business: business.rows[0], submissions: submissions.rows });
  }));

  app.post('/api/business/submissions', requireRole('business'), asyncRoute(async (req, res) => {
    const title = requiredText(req.body?.title, 'Report title', 160);
    const description = requiredText(req.body?.description, 'Description', 3000);
    const category = req.body?.category;
    const amount = req.body?.amount === '' || req.body?.amount === undefined ? 0 : Number(req.body.amount);
    const evidence = validateEvidenceUrl(req.body?.evidenceUrl);

    if (title.error) return res.status(400).json({ error: title.error });
    if (description.error) return res.status(400).json({ error: description.error });
    if (!SUBMISSION_CATEGORIES.has(category)) return res.status(400).json({ error: 'Select a valid report category.' });
    if (!Number.isFinite(amount) || amount < 0 || amount > 999999999999.99) {
      return res.status(400).json({ error: 'Enter a valid non-negative contribution amount in ZMW.' });
    }
    if (evidence.error) return res.status(400).json({ error: evidence.error });

    const result = await pool.query(
      `INSERT INTO csr_submissions (business_id, title, category, description, amount, evidence_url)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, title, category, description, amount, evidence_url, status, admin_note, created_at, reviewed_at`,
      [req.session.user.businessId, title.value, category, description.value, amount, evidence.value]
    );
    res.status(201).json({ submission: result.rows[0] });
  }));

  app.post('/api/community/needs', publicFormLimiter, asyncRoute(async (req, res) => {
    const title = requiredText(req.body?.title, 'Need title', 160);
    const location = requiredText(req.body?.location, 'Community or location', 160);
    const description = requiredText(req.body?.description, 'Description', 3000);
    const category = req.body?.category;
    const reporterEmail = req.body?.email === undefined || req.body?.email === ''
      ? null
      : (typeof req.body.email === 'string' ? normalizeEmail(req.body.email) : '');

    if (title.error) return res.status(400).json({ error: title.error });
    if (location.error) return res.status(400).json({ error: location.error });
    if (description.error) return res.status(400).json({ error: description.error });
    if (!NEED_CATEGORIES.has(category)) return res.status(400).json({ error: 'Select a valid community need category.' });
    if (reporterEmail && !isValidEmail(reporterEmail)) return res.status(400).json({ error: 'Enter a valid email address or leave it blank.' });

    const result = await pool.query(
      `INSERT INTO community_needs (title, location, category, description, reporter_email)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, title, location, category, description, status, submitted_at`,
      [title.value, location.value, category, description.value, reporterEmail]
    );
    res.status(201).json({
      need: result.rows[0],
      message: 'Thanks for sharing this need. The SCRAZ team will review it before it appears on the public dashboard.'
    });
  }));

  app.get('/api/public/dashboard', asyncRoute(async (req, res) => {
    const [statsResult, leaderboardResult, openNeedsResult, fulfilledNeedsResult] = await Promise.all([
      pool.query(
        `SELECT
           (SELECT COUNT(*) FROM businesses)::int AS businesses,
           (SELECT COUNT(*) FROM community_needs WHERE status = 'open')::int AS open_needs,
           (SELECT COUNT(*) FROM community_needs WHERE status = 'fulfilled')::int AS fulfilled_needs,
           (SELECT COUNT(*) FROM csr_submissions WHERE status = 'approved')::int AS verified_reports,
           (SELECT COUNT(DISTINCT business_id) FROM csr_submissions WHERE status = 'approved')::int AS active_businesses`
      ),
      pool.query(
        `SELECT b.name,
                COUNT(s.id)::int AS reports,
                COUNT(s.id) FILTER (WHERE s.status = 'approved')::int AS verified_reports,
                COALESCE(SUM(s.amount) FILTER (WHERE s.status = 'approved'), 0)::numeric(14, 2) AS verified_amount,
                100.0 * COUNT(s.id) FILTER (WHERE s.status = 'approved') / COUNT(s.id) AS verification_rate
         FROM businesses b
         JOIN csr_submissions s ON s.business_id = b.id
         GROUP BY b.id, b.name
         ORDER BY verification_rate DESC, verified_amount DESC, b.name ASC`
      ),
      pool.query(
        `SELECT id, title, location, category, description, submitted_at
         FROM community_needs WHERE status = 'open' ORDER BY submitted_at DESC LIMIT 100`
      ),
      pool.query(
        `SELECT id, title, location, category, description, reviewed_at
         FROM community_needs WHERE status = 'fulfilled' ORDER BY reviewed_at DESC NULLS LAST LIMIT 20`
      )
    ]);

    const leaderboard = leaderboardResult.rows.map(row => ({
      ...row,
      verifiedAmount: Number(row.verified_amount),
      verificationRate: Math.round(Number(row.verification_rate) * 10) / 10
    }));

    res.set('Cache-Control', 'public, max-age=30, stale-while-revalidate=60');
    res.json({
      stats: statsResult.rows[0],
      leaders: leaderboard.filter(row => row.verificationRate >= 50).slice(0, 10),
      buildingMomentum: leaderboard.filter(row => row.verificationRate < 50).slice(0, 10),
      openNeeds: openNeedsResult.rows,
      fulfilledNeeds: fulfilledNeedsResult.rows
    });
  }));

  app.get('/api/admin/overview', requireRole('admin'), asyncRoute(async (req, res) => {
    const [statsResult, submissionsResult, needsResult] = await Promise.all([
      pool.query(
        `SELECT
           (SELECT COUNT(*) FROM businesses)::int AS businesses,
           (SELECT COUNT(*) FROM csr_submissions WHERE status = 'pending')::int AS pending_submissions,
           (SELECT COUNT(*) FROM community_needs WHERE status = 'pending')::int AS pending_needs,
           (SELECT COUNT(*) FROM csr_submissions WHERE status = 'approved')::int AS approved_submissions`
      ),
      pool.query(
        `SELECT s.id, s.title, s.category, s.description, s.amount, s.evidence_url, s.status,
                s.admin_note, s.created_at, b.name AS business_name, u.email AS business_email
         FROM csr_submissions s
         JOIN businesses b ON b.id = s.business_id
         JOIN users u ON u.business_id = b.id AND u.role = 'business'
         ORDER BY (s.status = 'pending') DESC, s.created_at DESC
         LIMIT 200`
      ),
      pool.query(
        `SELECT id, title, location, category, description, reporter_email, status, submitted_at
         FROM community_needs
         ORDER BY (status = 'pending') DESC, submitted_at DESC
         LIMIT 200`
      )
    ]);
    res.json({
      stats: statsResult.rows[0],
      submissions: submissionsResult.rows,
      needs: needsResult.rows
    });
  }));

  app.patch('/api/admin/submissions/:id', requireRole('admin'), asyncRoute(async (req, res) => {
    const id = parsePositiveId(req.params.id);
    const status = req.body?.status;
    const note = req.body?.adminNote === undefined ? null : req.body.adminNote;
    if (!id) return res.status(400).json({ error: 'Invalid report ID.' });
    if (!['approved', 'rejected'].includes(status)) return res.status(400).json({ error: 'Choose approved or rejected.' });
    if (note !== null && (typeof note !== 'string' || note.trim().length > 1000)) {
      return res.status(400).json({ error: 'Review note must be 1,000 characters or fewer.' });
    }

    const result = await pool.query(
      `UPDATE csr_submissions
       SET status = $1, admin_note = $2, reviewed_at = NOW(), reviewed_by = $3
       WHERE id = $4
       RETURNING id, status, admin_note, reviewed_at`,
      [status, note?.trim() || null, req.session.user.id, id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Report not found.' });
    res.json({ submission: result.rows[0] });
  }));

  app.patch('/api/admin/needs/:id', requireRole('admin'), asyncRoute(async (req, res) => {
    const id = parsePositiveId(req.params.id);
    const status = req.body?.status;
    if (!id) return res.status(400).json({ error: 'Invalid community need ID.' });
    if (!['open', 'fulfilled', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Choose open, fulfilled, or rejected.' });
    }

    const result = await pool.query(
      `UPDATE community_needs
       SET status = $1, reviewed_at = NOW(), reviewed_by = $2
       WHERE id = $3
       RETURNING id, status, reviewed_at`,
      [status, req.session.user.id, id]
    );
    if (!result.rows[0]) return res.status(404).json({ error: 'Community need not found.' });
    res.json({ need: result.rows[0] });
  }));

  app.use(express.static(PUBLIC_DIR, {
    dotfiles: 'deny',
    index: 'index.html',
    maxAge: production ? '1h' : 0,
    setHeaders(res, filePath) {
      if (filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
    }
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
  app.use((req, res) => res.status(404).sendFile(path.join(PUBLIC_DIR, 'index.html')));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    console.error('Request failed:', error);
    const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
      ? error.status
      : 500;
    res.status(status).json({
      error: status === 500
        ? 'The request could not be completed. Please try again later.'
        : error.message
    });
  });

  return app;
}

function requireRole(role) {
  return (req, res, next) => {
    if (!req.session.user) return res.status(401).json({ error: 'Sign in to continue.' });
    if (req.session.user.role !== role) return res.status(403).json({ error: 'You do not have permission to access this resource.' });
    next();
  };
}

function establishSession(req, user) {
  return new Promise((resolve, reject) => {
    req.session.regenerate(error => {
      if (error) return reject(error);
      req.session.user = publicUser(user);
      req.session.csrfToken = crypto.randomBytes(32).toString('hex');
      req.session.save(saveError => {
        if (saveError) return reject(saveError);
        resolve();
      });
    });
  });
}

function destroySession(req) {
  return new Promise((resolve, reject) => {
    req.session.destroy(error => error ? reject(error) : resolve());
  });
}

function validateEnvironment() {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
  if (!process.env.SESSION_SECRET || Buffer.byteLength(process.env.SESSION_SECRET, 'utf8') < 32) {
    throw new Error('SESSION_SECRET must contain at least 32 bytes.');
  }
  if (!isValidEmail(process.env.ADMIN_EMAIL)) throw new Error('ADMIN_EMAIL must be a valid email address.');
  if (typeof process.env.ADMIN_PASSWORD !== 'string' || process.env.ADMIN_PASSWORD.length < 12
    || Buffer.byteLength(process.env.ADMIN_PASSWORD, 'utf8') > PASSWORD_MAX_BYTES) {
    throw new Error('ADMIN_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes.');
  }
}

async function seedAdmin(pool) {
  const email = normalizeEmail(process.env.ADMIN_EMAIL);
  const passwordHash = await bcrypt.hash(process.env.ADMIN_PASSWORD, 12);
  const connection = await pool.connect();

  try {
    await connection.query('BEGIN');
    const existing = await connection.query('SELECT id, role FROM users WHERE email = $1 FOR UPDATE', [email]);
    if (existing.rows[0]?.role === 'business') {
      throw new Error('ADMIN_EMAIL is already used by a business account. Choose a separate administrator email.');
    }
    if (existing.rows[0]) {
      await connection.query(
        `UPDATE users SET password_hash = $1, name = 'SCRAZ Administrator'
         WHERE id = $2`,
        [passwordHash, existing.rows[0].id]
      );
    } else {
      await connection.query(
        `INSERT INTO users (email, password_hash, role, name)
         VALUES ($1, $2, 'admin', 'SCRAZ Administrator')`,
        [email, passwordHash]
      );
    }
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}

async function start() {
  validateEnvironment();

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000
  });
  pool.on('error', error => console.error('Unexpected PostgreSQL pool error:', error.message));

  await migrate(pool);
  await seedAdmin(pool);

  const PgSessionStore = connectPgSimple(session);
  const sessionStore = new PgSessionStore({
    pool,
    tableName: 'user_sessions',
    createTableIfMissing: false,
    pruneSessionInterval: 15 * 60
  });
  const app = createApp({
    pool,
    sessionStore,
    sessionSecret: process.env.SESSION_SECRET,
    production: process.env.NODE_ENV === 'production'
  });
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be a valid TCP port.');

  const server = app.listen(port, '0.0.0.0', () => {
    console.log(`SCRAZ is listening on port ${port}.`);
  });

  const shutdown = signal => {
    console.log(`${signal} received. Shutting down gracefully.`);
    server.close(async error => {
      if (error) console.error('HTTP server shutdown failed:', error);
      await sessionStore.close();
      await pool.end();
      process.exitCode = error ? 1 : 0;
    });
  };
  process.once('SIGTERM', () => shutdown('SIGTERM'));
  process.once('SIGINT', () => shutdown('SIGINT'));
}

if (require.main === module) {
  start().catch(error => {
    console.error('SCRAZ startup failed:', error);
    process.exitCode = 1;
  });
}

module.exports = {
  createApp,
  isValidEmail,
  normalizeEmail,
  parsePositiveId,
  requiredText,
  validPassword,
  validateEvidenceUrl
};
