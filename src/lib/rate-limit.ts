interface AttemptRecord {
  count: number;
  firstAt: number;
}

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
const store = new Map<string, AttemptRecord>();

const MAX_STORE_KEYS = 5000;

function cleanup(now: number) {
  if (store.size < 200) return;
  for (const [k, v] of store.entries()) {
    if (now - v.firstAt > WINDOW_MS) store.delete(k);
  }
  if (store.size > MAX_STORE_KEYS) {
    const excess = store.size - MAX_STORE_KEYS;
    let removed = 0;
    for (const k of store.keys()) {
      store.delete(k);
      removed += 1;
      if (removed >= excess) break;
    }
  }
}

export function checkLoginRateLimit(key: string): { blocked: boolean; retryAfterSec: number } {
  const now = Date.now();
  cleanup(now);
  const rec = store.get(key);
  if (!rec) return { blocked: false, retryAfterSec: 0 };
  if (now - rec.firstAt > WINDOW_MS) {
    store.delete(key);
    return { blocked: false, retryAfterSec: 0 };
  }
  if (rec.count >= MAX_ATTEMPTS) {
    const retryAfterSec = Math.max(1, Math.ceil((rec.firstAt + WINDOW_MS - now) / 1000));
    return { blocked: true, retryAfterSec };
  }
  return { blocked: false, retryAfterSec: 0 };
}

export function recordLoginFailure(key: string): { blocked: boolean; remaining: number } {
  const now = Date.now();
  cleanup(now);
  const rec = store.get(key);
  if (!rec || now - rec.firstAt > WINDOW_MS) {
    store.set(key, { count: 1, firstAt: now });
    return { blocked: false, remaining: MAX_ATTEMPTS - 1 };
  }
  rec.count += 1;
  store.set(key, rec);
  return { blocked: rec.count >= MAX_ATTEMPTS, remaining: Math.max(0, MAX_ATTEMPTS - rec.count) };
}

export function clearLoginFailure(key: string) {
  store.delete(key);
}
