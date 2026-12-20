import { Capacitor } from '@capacitor/core';
import type { DataIndex, Offer, StoreFile } from '../../../shared/offer';

/**
 * Endereço público dos dados (ex.: https://<utilizador>.github.io/cesto/data/), definido na
 * compilação da app Android com `--define CESTO_DATA_URL="'...'"`. Na versão web fica vazio
 * e os dados vêm do próprio site (data/).
 */
declare const CESTO_DATA_URL: string;
export const REMOTE_DATA_URL: string = typeof CESTO_DATA_URL !== 'undefined' ? CESTO_DATA_URL : '';

export const isNativeApp = (): boolean => Capacitor.isNativePlatform();

export interface Snapshot {
  index: DataIndex;
  offers: Record<string, Offer[]>;
  failed: string[];
  /** 'online' = acabado de descarregar; 'guardado' = cópia no telemóvel; 'incluido' = dados que vieram com a app. */
  source: 'online' | 'guardado' | 'incluido';
}

/** Descarrega o índice e os ficheiros das lojas a partir de uma base (relativa ou absoluta). */
export async function fetchSnapshot(base: string, cache: RequestCache, source: Snapshot['source']): Promise<Snapshot> {
  const r = await fetch(`${base}index.json`, { cache });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const index = (await r.json()) as DataIndex;
  const failed: string[] = [];
  const offers: Record<string, Offer[]> = {};
  await Promise.all(
    index.stores
      .filter((s) => s.file)
      .map(async (s) => {
        try {
          const rs = await fetch(`${base}${s.file}`, { cache });
          if (!rs.ok) throw new Error(String(rs.status));
          offers[s.id] = ((await rs.json()) as StoreFile).offers;
        } catch {
          failed.push(s.id);
        }
      }),
  );
  if (Object.keys(offers).length === 0) throw new Error('sem ficheiros de lojas');
  return { index, offers, failed, source };
}

// ---------- cópia no telemóvel (IndexedDB; ~6 MB não cabem no localStorage) ----------

const DB = 'cesto';
const STORE = 'kv';
const KEY = 'dados';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSnapshot(s: Snapshot): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put({ index: s.index, offers: s.offers, failed: s.failed }, KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function readSnapshot(): Promise<Snapshot | null> {
  try {
    const db = await openDb();
    const v = await new Promise<Omit<Snapshot, 'source'> | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(KEY);
      req.onsuccess = () => resolve(req.result as Omit<Snapshot, 'source'> | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return v ? { ...v, source: 'guardado' } : null;
  } catch {
    return null;
  }
}

/** Guardar/ler outros dados no mesmo IndexedDB (ex.: combustíveis para usar offline). */
export async function kvSet(key: string, value: unknown): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

export async function kvGet<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb();
    const v = await new Promise<T | undefined>((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      req.onsuccess = () => resolve(req.result as T | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return v ?? null;
  } catch {
    return null;
  }
}
