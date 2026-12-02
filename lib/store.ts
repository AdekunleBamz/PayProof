// Tiny key-value store: Upstash Redis (REST) when configured, otherwise a local JSON file.
import { promises as fs } from 'fs';
import path from 'path';
import type { Invoice } from './types';

const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL || '';
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN || '';
const useRedis = Boolean(REDIS_URL && REDIS_TOKEN);

// ---------- Redis (REST) ----------
async function redis(command: (string | number)[]): Promise<any> {
  const res = await fetch(REDIS_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${REDIS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Storage error ${res.status}`);
  const json = await res.json();
  if (json.error) throw new Error(`Storage error: ${json.error}`);
  return json.result;
}

// ---------- File fallback ----------
type FileDb = { kv: Record<string, string>; sets: Record<string, string[]> };
const DATA_DIR = process.env.VERCEL ? '/tmp' : path.join(process.cwd(), '.data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
let queue: Promise<any> = Promise.resolve();

async function readDb(): Promise<FileDb> {
  try {
    return JSON.parse(await fs.readFile(DB_FILE, 'utf8'));
  } catch {
    return { kv: {}, sets: {} };
  }
}
async function writeDb(db: FileDb) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(DB_FILE, JSON.stringify(db, null, 2));
}
function withDb<T>(fn: (db: FileDb) => T | Promise<T>, write = false): Promise<T> {
  const run = queue.then(async () => {
    const db = await readDb();
    const result = await fn(db);
    if (write) await writeDb(db);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

// ---------- Generic ops ----------
async function get(key: string): Promise<string | null> {
  if (useRedis) return (await redis(['GET', key])) ?? null;
  return withDb((db) => db.kv[key] ?? null);
}
async function set(key: string, value: string): Promise<void> {
  if (useRedis) {
    await redis(['SET', key, value]);
    return;
  }
  await withDb((db) => {
    db.kv[key] = value;
  }, true);
}
async function sadd(key: string, member: string): Promise<void> {
  if (useRedis) {
    await redis(['SADD', key, member]);
    return;
  }
  await withDb((db) => {
    const s = new Set(db.sets[key] || []);
    s.add(member);
    db.sets[key] = Array.from(s);
  }, true);
}
async function smembers(key: string): Promise<string[]> {
  if (useRedis) return (await redis(['SMEMBERS', key])) || [];
  return withDb((db) => db.sets[key] || []);
}
async function incr(key: string): Promise<number> {
  if (useRedis) return Number(await redis(['INCR', key]));
  return withDb((db) => {
    const n = Number(db.kv[key] || '0') + 1;
    db.kv[key] = String(n);
    return n;
  }, true);
}

// ---------- Invoice helpers ----------
export async function saveInvoice(inv: Invoice): Promise<void> {
  await set(`invoice:${inv.id}`, JSON.stringify(inv));
  await sadd(`wallet:${inv.payee}`, inv.id);
}

export async function getInvoice(id: string): Promise<Invoice | null> {
  if (!/^[a-zA-Z0-9_-]{6,40}$/.test(id)) return null;
  const raw = await get(`invoice:${id}`);
  return raw ? (JSON.parse(raw) as Invoice) : null;
}

export async function listInvoices(wallet: string): Promise<Invoice[]> {
  const ids = await smembers(`wallet:${wallet}`);
  const items = await Promise.all(ids.map((id) => getInvoice(id)));
  return items
    .filter((x): x is Invoice => Boolean(x))
    .sort((a, b) => (b.createdAt > a.createdAt ? 1 : -1));
}

export async function nextInvoiceNumber(wallet: string): Promise<string> {
  const n = await incr(`counter:${wallet}`);
  return `INV-${String(n).padStart(4, '0')}`;
}

export const storageMode = useRedis ? 'redis' : 'file';
