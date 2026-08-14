import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const serverDirectory = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const legacyDirectory = path.join(serverDirectory, 'data');
const defaultDatabasePath = path.join(legacyDirectory, 'voice-agent.sqlite');
const validStoreName = /^[a-z_]+$/;
let database = null;

function storeName(name) {
  if (!validStoreName.test(name || '')) throw new Error('Invalid data store name.');
  return name;
}

function databasePath() {
  return path.resolve(process.env.DATABASE_PATH || defaultDatabasePath);
}

function getDatabase() {
  if (database) return database;
  const target = databasePath();
  fs.mkdirSync(path.dirname(target), { recursive: true });
  database = new DatabaseSync(target);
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
  const db = getDatabase();
  const existing = db.prepare('SELECT records FROM agent_stores WHERE name = ?').get(store);
  if (existing) return existing;

  const migrated = await legacyRecords(store);
  db.prepare('INSERT OR IGNORE INTO agent_stores (name, records, updated_at) VALUES (?, ?, ?)')
    .run(store, JSON.stringify(migrated), new Date().toISOString());
  return db.prepare('SELECT records FROM agent_stores WHERE name = ?').get(store);
}

export async function readStore(name) {
  const row = await ensureStore(name);
  try {
    const records = JSON.parse(row.records);
    if (!Array.isArray(records)) throw new Error('Stored value is not an array.');
    return records;
  } catch (error) {
    throw new Error(`Could not read ${name} from SQLite: ${error.message}`);
  }
}

export async function writeStore(name, records) {
  const store = storeName(name);
  if (!Array.isArray(records)) throw new Error(`Cannot write non-array records to ${store}.`);
  const db = getDatabase();
  db.prepare(`
    INSERT INTO agent_stores (name, records, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(name) DO UPDATE SET records = excluded.records, updated_at = excluded.updated_at
  `).run(store, JSON.stringify(records), new Date().toISOString());
}

export function databaseHealth() {
  try {
    const db = getDatabase();
    const check = db.prepare('PRAGMA quick_check').get();
    return { connected: check?.quick_check === 'ok', engine: 'sqlite', path: databasePath() };
  } catch (error) {
    return { connected: false, engine: 'sqlite', error: error.message };
  }
}

export const id = (prefix) => `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
