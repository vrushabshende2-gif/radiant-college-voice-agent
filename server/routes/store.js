import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const legacyDirectory = path.join(serverDirectory, 'data');
const defaultDatabasePath = path.join(legacyDirectory, 'voice-agent.sqlite');
const validStoreName = /^[a-z_]+$/;
let database = null;
let sqliteModule = null;
let postgres = null;
let postgresReady = false;
const memoryStore = {};

function storeName(name) {
  if (!validStoreName.test(name || '')) throw new Error('Invalid data store name.');
  return name;
}

function databasePath() {
  if (process.env.VERCEL) {
    return '/tmp/voice-agent.sqlite';
  }
  return path.resolve(process.env.DATABASE_PATH || defaultDatabasePath);
}

function usePostgres() {
  return Boolean(process.env.DATABASE_URL);
}

async function getPostgres() {
  if (!postgres) {
    const { neon } = await import('@neondatabase/serverless');
    postgres = neon(process.env.DATABASE_URL);
  }
  return postgres;
}

async function ensurePostgres() {
  if (postgresReady) return getPostgres();
  const sql = await getPostgres();
  await sql`
    CREATE TABLE IF NOT EXISTS agent_stores (
      name TEXT PRIMARY KEY,
      records TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  postgresReady = true;
  return sql;
}

async function isSqliteSupported() {
  if (process.env.VERCEL && !process.env.DATABASE_URL) {
    return false; // Skip SQLite on Vercel to avoid native C++ binary and disk write crashes
  }
  try {
    if (!sqliteModule) sqliteModule = await import('node:sqlite');
    return true;
  } catch (e) {
    return false;
  }
}

async function getDatabase() {
  if (database) return database;
  if (!sqliteModule) sqliteModule = await import('node:sqlite');
  const target = databasePath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  database = new sqliteModule.DatabaseSync(target);
  database.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;
    CREATE TABLE IF NOT EXISTS agent_stores (
      name TEXT PRIMARY KEY,
      records TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
  return database;
}

async function legacyRecords(name) {
  try {
    const raw = await fsPromises.readFile(path.join(legacyDirectory, `${name}.json`), 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw new Error(`Could not migrate legacy ${name} data: ${error.message}`);
  }
}

async function ensureStore(name) {
  const store = storeName(name);
  if (usePostgres()) {
    const sql = await ensurePostgres();
    const existing = await sql`SELECT records FROM agent_stores WHERE name = ${store}`;
    if (existing[0]) return existing[0];

    const migrated = await legacyRecords(store);
    await sql`
      INSERT INTO agent_stores (name, records, updated_at)
      VALUES (${store}, ${JSON.stringify(migrated)}, NOW())
      ON CONFLICT (name) DO NOTHING
    `;
    const created = await sql`SELECT records FROM agent_stores WHERE name = ${store}`;
    return created[0];
  }

  const db = await getDatabase();
  const existing = db.prepare('SELECT records FROM agent_stores WHERE name = ?').get(store);
  if (existing) return existing;

  const migrated = await legacyRecords(store);
  db.prepare('INSERT OR IGNORE INTO agent_stores (name, records, updated_at) VALUES (?, ?, ?)')
    .run(store, JSON.stringify(migrated), new Date().toISOString());
  return db.prepare('SELECT records FROM agent_stores WHERE name = ?').get(store);
}

export async function readStore(name) {
  const store = storeName(name);
  if (usePostgres()) {
    const row = await ensureStore(name);
    try {
      const records = JSON.parse(row.records);
      if (!Array.isArray(records)) throw new Error('Stored value is not an array.');
      return records;
    } catch (error) {
      throw new Error(`Could not read ${name} from the data store: ${error.message}`);
    }
  }

  const supported = await isSqliteSupported();
  if (!supported) {
    if (!memoryStore[store]) {
      memoryStore[store] = await legacyRecords(store);
    }
    return memoryStore[store];
  }

  const row = await ensureStore(name);
  try {
    const records = JSON.parse(row.records);
    if (!Array.isArray(records)) throw new Error('Stored value is not an array.');
    return records;
  } catch (error) {
    throw new Error(`Could not read ${name} from the data store: ${error.message}`);
  }
}

export async function writeStore(name, records) {
  const store = storeName(name);
  if (!Array.isArray(records)) throw new Error(`Cannot write non-array records to ${store}.`);
  if (usePostgres()) {
    const sql = await ensurePostgres();
    await sql`
      INSERT INTO agent_stores (name, records, updated_at)
      VALUES (${store}, ${JSON.stringify(records)}, NOW())
      ON CONFLICT(name) DO UPDATE SET records = excluded.records, updated_at = excluded.updated_at
    `;
    return;
  }

  const supported = await isSqliteSupported();
  if (!supported) {
    memoryStore[store] = records;
    return;
  }

  const db = await getDatabase();
  db.prepare(`
    INSERT INTO agent_stores (name, records, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET records = excluded.records, updated_at = excluded.updated_at
  `).run(store, JSON.stringify(records), new Date().toISOString());
}

export async function databaseHealth() {
  try {
    if (usePostgres()) {
      const sql = await ensurePostgres();
      await sql`SELECT 1`;
      return { connected: true, engine: 'postgres' };
    }
    const supported = await isSqliteSupported();
    if (!supported) {
      return { connected: true, engine: 'memory' };
    }
    const db = await getDatabase();
    const check = db.prepare('PRAGMA quick_check').get();
    return { connected: check?.quick_check === 'ok', engine: 'sqlite', path: databasePath() };
  } catch (error) {
    return { connected: false, engine: usePostgres() ? 'postgres' : 'sqlite', error: error.message };
  }
}

export const id = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

