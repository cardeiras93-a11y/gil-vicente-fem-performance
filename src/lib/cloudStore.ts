import fs from 'fs';
import path from 'path';
import { getCloudflareContext } from '@opennextjs/cloudflare';

interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  all<T = Record<string, unknown>>(): Promise<{ results?: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<{ success?: boolean }>;
}

interface D1DatabaseLike {
  prepare(query: string): D1PreparedStatement;
  batch<T = unknown>(statements: D1PreparedStatement[]): Promise<T[]>;
}

export interface CloudEntryFilter {
  athleteId?: string | null;
  date?: string | null;
}

// Detect edge/serverless Workers runtime where local filesystem fallback wastes CPU
const IS_EDGE_WORKER =
  typeof (globalThis as any).WebSocketPair !== 'undefined' ||
  typeof (globalThis as any).EdgeRuntime !== 'undefined' ||
  process.env.NEXT_RUNTIME === 'edge';

const USE_LOCAL_FS = !IS_EDGE_WORKER && process.env.NODE_ENV === 'development';
const DATA_DIR = process.env.VERCEL ? '/tmp/data' : path.join(process.cwd(), 'data');

async function getD1(): Promise<D1DatabaseLike | null> {
  try {
    const ctx = await getCloudflareContext({ async: true });
    const db = (ctx?.env as Record<string, any> | undefined)?.DB as D1DatabaseLike | undefined;
    if (db && typeof db.prepare === 'function') {
      return db;
    }
  } catch {
    // Running outside Cloudflare Workers context (e.g. next build or local next dev)
  }
  return null;
}

function getLocalFilePath(filename: string): string {
  if (!fs.existsSync(DATA_DIR)) {
    try {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    } catch {}
  }
  return path.join(DATA_DIR, filename);
}

function readLocalFallback(filename: string): any {
  if (!USE_LOCAL_FS) {
    return filename.includes('training_sessions') ? { sessions: {}, schedule: {} } : [];
  }
  try {
    const storePath = path.join(process.cwd(), 'data_store', filename);
    if (fs.existsSync(storePath)) {
      const parsed = JSON.parse(fs.readFileSync(storePath, 'utf-8'));
      if (parsed) return parsed;
    }
    const fPath = getLocalFilePath(filename);
    if (fs.existsSync(fPath)) {
      const parsed = JSON.parse(fs.readFileSync(fPath, 'utf-8'));
      if (parsed && (Array.isArray(parsed) ? parsed.length > 0 : Object.keys(parsed).length > 0)) return parsed;
    }
    const bundledEntriesPath = path.join(process.cwd(), 'data', filename.replace('.json', '_entries.json'));
    if (fs.existsSync(bundledEntriesPath)) {
      return JSON.parse(fs.readFileSync(bundledEntriesPath, 'utf-8'));
    }
    const bundledPath = path.join(process.cwd(), 'data', filename);
    if (fs.existsSync(bundledPath)) {
      return JSON.parse(fs.readFileSync(bundledPath, 'utf-8'));
    }
  } catch {}
  return filename.includes('training_sessions') ? { sessions: {}, schedule: {} } : [];
}

function writeLocalFallback(filename: string, data: any) {
  if (!USE_LOCAL_FS) return;
  try {
    const fPath = getLocalFilePath(filename);
    fs.writeFileSync(fPath, JSON.stringify(data), 'utf-8');
  } catch {}
}

function computeEntryKey(filename: string, entry: any): string {
  const aid = entry?.athleteId ? String(entry.athleteId) : '';
  const dt = entry?.date ? String(entry.date) : '';
  if (aid && dt) {
    if (filename === 'rpe.json') {
      const sType = entry.sessionType || (entry.id && String(entry.id).includes('gym_lower') ? 'gym_lower' : 'field');
      return `${aid}_${dt}_${sType}`;
    }
    return `${aid}_${dt}`;
  }
  return entry?.id ? String(entry.id) : `row_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function matchesEntry(e: any, target: any, filename: string): boolean {
  if (e.id && target.id && e.id === target.id) return true;
  if (e.date === target.date && e.athleteId === target.athleteId) {
    if (filename === 'rpe.json') {
      const eType = e.sessionType || (e.id && e.id.includes('gym_lower') ? 'gym_lower' : 'field');
      const targetType = target.sessionType || (target.id && target.id.includes('gym_lower') ? 'gym_lower' : 'field');
      return eType === targetType;
    }
    return true;
  }
  return false;
}

export async function getCloudEntries(filename: string, filter?: CloudEntryFilter): Promise<any[]> {
  const db = await getD1();
  if (db) {
    try {
      const athleteId = filter?.athleteId || null;
      const date = filter?.date || null;

      let stmt: D1PreparedStatement;
      if (athleteId && date) {
        stmt = db
          .prepare('SELECT payload FROM entries WHERE collection = ? AND athlete_id = ? AND entry_date = ?')
          .bind(filename, athleteId, date);
      } else if (athleteId) {
        stmt = db
          .prepare('SELECT payload FROM entries WHERE collection = ? AND athlete_id = ?')
          .bind(filename, athleteId);
      } else if (date) {
        stmt = db
          .prepare('SELECT payload FROM entries WHERE collection = ? AND entry_date = ?')
          .bind(filename, date);
      } else {
        stmt = db.prepare('SELECT payload FROM entries WHERE collection = ?').bind(filename);
      }

      const res = await stmt.all<{ payload: string }>();
      const rows = Array.isArray(res?.results) ? res.results : [];
      const entries: any[] = [];
      for (const row of rows) {
        if (row?.payload) {
          try {
            entries.push(JSON.parse(row.payload));
          } catch {}
        }
      }
      return entries;
    } catch (err) {
      console.error(`[CloudStore/D1] Erro ao ler ${filename}:`, err);
    }
  }

  const fallback = readLocalFallback(filename);
  if (!Array.isArray(fallback)) return [];
  return fallback.filter((e: any) => {
    if (filter?.athleteId && e?.athleteId !== filter.athleteId) return false;
    if (filter?.date && e?.date !== filter.date) return false;
    return true;
  });
}

export async function saveCloudEntry(filename: string, entry: any): Promise<boolean> {
  const db = await getD1();
  if (db) {
    try {
      const entryKey = computeEntryKey(filename, entry);
      const nowIso = new Date().toISOString();

      // Merge with existing row if present so partial updates never drop fields
      const existingRow = await db
        .prepare('SELECT payload FROM entries WHERE collection = ? AND entry_key = ?')
        .bind(filename, entryKey)
        .first<{ payload: string }>();

      let merged = entry;
      if (existingRow?.payload) {
        try {
          const parsed = JSON.parse(existingRow.payload);
          if (parsed && typeof parsed === 'object') {
            merged = { ...parsed, ...entry };
          }
        } catch {}
      }

      const payload = JSON.stringify(merged);
      const athleteId = merged?.athleteId ? String(merged.athleteId) : null;
      const entryDate = merged?.date ? String(merged.date) : null;

      await db
        .prepare(
          `INSERT INTO entries (collection, entry_key, athlete_id, entry_date, payload, updated_at)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(collection, entry_key) DO UPDATE SET
             athlete_id = excluded.athlete_id,
             entry_date = excluded.entry_date,
             payload = excluded.payload,
             updated_at = excluded.updated_at`
        )
        .bind(filename, entryKey, athleteId, entryDate, payload, nowIso)
        .run();

      return true;
    } catch (err) {
      console.error(`[CloudStore/D1] Erro ao gravar ${filename}:`, err);
      return false;
    }
  }

  // Local dev fallback
  try {
    const baseEntries = Array.isArray(readLocalFallback(filename)) ? readLocalFallback(filename) : [];
    const localIdx = baseEntries.findIndex((e: any) => matchesEntry(e, entry, filename));
    if (localIdx !== -1) {
      baseEntries[localIdx] = { ...baseEntries[localIdx], ...entry };
    } else {
      baseEntries.unshift(entry);
    }
    writeLocalFallback(filename, baseEntries);
    return true;
  } catch (err) {
    console.error(`[CloudStore/Local] Erro ao gravar ${filename}:`, err);
    return false;
  }
}

export async function deleteCloudEntry(filename: string, id: string): Promise<boolean> {
  const db = await getD1();
  if (db) {
    try {
      await db
        .prepare("DELETE FROM entries WHERE collection = ? AND (entry_key = ? OR json_extract(payload, '$.id') = ?)")
        .bind(filename, id, id)
        .run();
      return true;
    } catch (err) {
      console.error(`[CloudStore/D1] Erro ao apagar ${id} em ${filename}:`, err);
      return false;
    }
  }

  try {
    const baseEntries = Array.isArray(readLocalFallback(filename)) ? readLocalFallback(filename) : [];
    const filtered = baseEntries.filter((e: any) => e?.id !== id);
    writeLocalFallback(filename, filtered);
    return true;
  } catch {
    return false;
  }
}

const KV_CHUNK_SIZE = 50000;

export async function getCloudObject(filename: string): Promise<Record<string, any>> {
  const db = await getD1();
  if (db) {
    try {
      const res = await db
        .prepare('SELECT store_key, payload FROM kv_store WHERE store_key = ? OR store_key LIKE ?')
        .bind(filename, `${filename}#%`)
        .all<{ store_key: string; payload: string }>();

      const rows = Array.isArray(res?.results) ? res.results : [];
      const rootRow = rows.find((r) => r.store_key === filename);
      if (rootRow?.payload) {
        const parsed = JSON.parse(rootRow.payload);
        if (parsed && parsed.__chunked__ && typeof parsed.chunks === 'number') {
          const chunkMap = new Map<number, string>();
          for (const r of rows) {
            if (r.store_key.startsWith(`${filename}#`)) {
              const idx = Number(r.store_key.slice(filename.length + 1));
              if (!Number.isNaN(idx)) chunkMap.set(idx, r.payload);
            }
          }
          let fullPayload = '';
          for (let i = 0; i < parsed.chunks; i++) {
            const part = chunkMap.get(i);
            if (part === undefined) {
              throw new Error(`Missing KV chunk ${i} for ${filename}`);
            }
            fullPayload += part;
          }
          const reassembled = JSON.parse(fullPayload);
          if (reassembled && typeof reassembled === 'object' && !Array.isArray(reassembled)) {
            return reassembled;
          }
        } else if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          return parsed;
        }
      }
      return {};
    } catch (err) {
      console.error(`[CloudStore/D1] Erro ao ler objeto ${filename}:`, err);
    }
  }

  const local = readLocalFallback(filename);
  return local && typeof local === 'object' && !Array.isArray(local) ? local : {};
}

export async function saveCloudObject(filename: string, obj: Record<string, any>): Promise<boolean> {
  const db = await getD1();
  if (db) {
    try {
      const payload = JSON.stringify(obj);
      const nowIso = new Date().toISOString();

      if (payload.length <= KV_CHUNK_SIZE) {
        await db.batch([
          db.prepare('DELETE FROM kv_store WHERE store_key LIKE ?').bind(`${filename}#%`),
          db
            .prepare(
              `INSERT INTO kv_store (store_key, payload, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(store_key) DO UPDATE SET
                 payload = excluded.payload,
                 updated_at = excluded.updated_at`
            )
            .bind(filename, payload, nowIso),
        ]);
        return true;
      }

      const chunks: string[] = [];
      for (let i = 0; i < payload.length; i += KV_CHUNK_SIZE) {
        chunks.push(payload.slice(i, i + KV_CHUNK_SIZE));
      }

      const stmts: D1PreparedStatement[] = [
        db.prepare('DELETE FROM kv_store WHERE store_key LIKE ?').bind(`${filename}#%`),
        db
          .prepare(
            `INSERT INTO kv_store (store_key, payload, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(store_key) DO UPDATE SET
               payload = excluded.payload,
               updated_at = excluded.updated_at`
          )
          .bind(filename, JSON.stringify({ __chunked__: true, chunks: chunks.length }), nowIso),
      ];

      chunks.forEach((chunk, idx) => {
        stmts.push(
          db
            .prepare(
              `INSERT INTO kv_store (store_key, payload, updated_at)
               VALUES (?, ?, ?)
               ON CONFLICT(store_key) DO UPDATE SET
                 payload = excluded.payload,
                 updated_at = excluded.updated_at`
            )
            .bind(`${filename}#${idx}`, chunk, nowIso)
        );
      });

      await db.batch(stmts);
      return true;
    } catch (err) {
      console.error(`[CloudStore/D1] Erro ao gravar objeto ${filename}:`, err);
      return false;
    }
  }

  try {
    writeLocalFallback(filename, obj);
    return true;
  } catch {
    return false;
  }
}
