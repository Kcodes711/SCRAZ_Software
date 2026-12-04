require('dotenv').config();

const fs = require('node:fs/promises');
const path = require('node:path');
const { Pool } = require('pg');

async function migrate(pool) {
  const schema = await fs.readFile(path.join(__dirname, 'schema.sql'), 'utf8');
  const connection = await pool.connect();

  try {
    await connection.query('BEGIN');
    await connection.query(schema);
    await connection.query(
      'INSERT INTO schema_migrations (version) VALUES ($1) ON CONFLICT (version) DO NOTHING',
      [1]
    );
    await connection.query('COMMIT');
  } catch (error) {
    await connection.query('ROLLBACK');
    throw error;
  } finally {
    connection.release();
  }
}

if (require.main === module) {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is required to run database migrations.');
    process.exitCode = 1;
  } else {
    const pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined
    });

    migrate(pool)
      .then(() => console.log('Database schema is up to date.'))
      .catch(error => {
        console.error('Database migration failed:', error);
        process.exitCode = 1;
      })
      .finally(() => pool.end());
  }
}

module.exports = { migrate };
