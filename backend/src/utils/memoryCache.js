import { createHash } from "node:crypto";

export function sha256Key(...parts) {
  const hash = createHash("sha256");
  for (const part of parts) {
    if (Buffer.isBuffer(part)) {
      hash.update(part);
    } else if (part instanceof Uint8Array) {
      hash.update(Buffer.from(part.buffer, part.byteOffset, part.byteLength));
    } else {
      hash.update(String(part ?? ""), "utf8");
    }
    hash.update("\x00", "utf8");
  }
  return hash.digest("hex");
}

/**
 * Bounded in-memory LRU cache with strict TTL and entry cap.
 * Designed for short-lived deduplication without persisting sensitive user data.
 */
export function createBoundedCache({ maxEntries = 100, ttlMs = 10 * 60_000 } = {}) {
  const store = new Map();

  function pruneExpired(now = Date.now()) {
    for (const [key, entry] of store.entries()) {
      if (entry.expiresAt <= now) {
        store.delete(key);
      }
    }
  }

  return {
    get(key) {
      const entry = store.get(key);
      if (!entry) return undefined;
      const now = Date.now();
      if (entry.expiresAt <= now) {
        store.delete(key);
        return undefined;
      }
      // Refresh LRU position
      store.delete(key);
      store.set(key, entry);
      return entry.value;
    },

    set(key, value) {
      const now = Date.now();
      if (store.has(key)) {
        store.delete(key);
      } else if (store.size >= maxEntries) {
        pruneExpired(now);
        while (store.size >= maxEntries) {
          const oldestKey = store.keys().next().value;
          if (oldestKey === undefined) break;
          store.delete(oldestKey);
        }
      }
      store.set(key, {
        value,
        expiresAt: now + ttlMs,
      });
    },

    clear() {
      store.clear();
    },

    get size() {
      return store.size;
    },
  };
}
