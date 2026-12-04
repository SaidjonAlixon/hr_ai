import {
  SOVGA_CYCLE_MS,
  SOVGA_TILAK_COUNT,
  cycleTilakIndex,
  tilakAt,
  tilakLines,
} from '@/lib/sovga-tilaklar';
import { pickSovgaPromo, promoById, type SovgaPromo } from '@/lib/sovga-promokodlar';
import { reportSovgaOpen } from '@/lib/sovga-api';

export const SOVGA_STORAGE_KEY = 'vhr-sovga-v4';
export const SOVGA_DEFER_SESSION_KEY = 'vhr-sovga-deferred';

/** Har bir ochilgan sovg‘a — alohida yozuv */
export type SovgaHistoryItem = {
  id: string;
  index: number;
  wish: string;
  openedAt: number;
  /** Omadli bo‘lsa — promokod katalogidagi id */
  promoId?: string | null;
};

export type SovgaStore = {
  /** Joriy tilak ochilgan vaqt (ms). null = hali ochilmagan / muddat tugagan */
  openedAt: number | null;
  /** openedAt + 48 soat */
  expiresAt: number | null;
  index: number;
  saved: number[];
  /** Joriy ochilishdagi promo (tarix bilan sync) */
  promoId?: string | null;
  /** Barcha olingan sovg‘alar (eng yangisi birinchi) */
  history: SovgaHistoryItem[];
};

type Listener = () => void;

const listeners = new Set<Listener>();
const HISTORY_MAX = 120;

export function subscribeSovga(listener: Listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function emitSovga() {
  listeners.forEach((l) => l());
}

export function pickTilakIndex(userKey: string, salt = Date.now()): number {
  return cycleTilakIndex(userKey, salt);
}

export function emptySovgaStore(userKey: string): SovgaStore {
  return {
    openedAt: null,
    expiresAt: null,
    index: pickTilakIndex(userKey),
    saved: [],
    promoId: null,
    history: [],
  };
}

function normalizeHistory(raw: unknown): SovgaHistoryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: SovgaHistoryItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const o = item as Partial<SovgaHistoryItem>;
    if (typeof o.openedAt !== 'number' || typeof o.index !== 'number') continue;
    const index = ((o.index % SOVGA_TILAK_COUNT) + SOVGA_TILAK_COUNT) % SOVGA_TILAK_COUNT;
    const wish = typeof o.wish === 'string' && o.wish.trim() ? o.wish : tilakAt(index);
    const promoId =
      typeof o.promoId === 'string' && promoById(o.promoId) ? o.promoId : o.promoId === null ? null : undefined;
    out.push({
      id: typeof o.id === 'string' ? o.id : `g-${o.openedAt}-${index}`,
      index,
      wish,
      openedAt: o.openedAt,
      ...(promoId !== undefined ? { promoId } : {}),
    });
  }
  return out
    .sort((a, b) => b.openedAt - a.openedAt)
    .slice(0, HISTORY_MAX);
}

function normalizeStore(userKey: string, parsed: Partial<SovgaStore>): SovgaStore {
  const saved = Array.isArray(parsed.saved)
    ? parsed.saved.filter((n) => typeof n === 'number' && n >= 0 && n < SOVGA_TILAK_COUNT)
    : [];
  let history = normalizeHistory(parsed.history);
  const index =
    typeof parsed.index === 'number'
      ? ((parsed.index % SOVGA_TILAK_COUNT) + SOVGA_TILAK_COUNT) % SOVGA_TILAK_COUNT
      : pickTilakIndex(userKey);

  const openedAt = typeof parsed.openedAt === 'number' ? parsed.openedAt : null;
  const expiresAt =
    typeof parsed.expiresAt === 'number'
      ? parsed.expiresAt
      : openedAt != null
        ? openedAt + SOVGA_CYCLE_MS
        : null;

  let promoId =
    typeof parsed.promoId === 'string' && promoById(parsed.promoId)
      ? parsed.promoId
      : parsed.promoId === null
        ? null
        : undefined;

  // Ochilgan joriy sovg‘a tarixda yo‘q bo‘lsa — qo‘shib qo‘yamiz
  if (openedAt != null && !history.some((h) => h.openedAt === openedAt && h.index === index)) {
    if (promoId === undefined) {
      promoId = pickSovgaPromo(userKey, openedAt)?.id ?? null;
    }
    history = [
      {
        id: `g-${openedAt}-${index}`,
        index,
        wish: tilakAt(index),
        openedAt,
        promoId: promoId ?? null,
      },
      ...history,
    ].slice(0, HISTORY_MAX);
  } else if (openedAt != null && promoId === undefined) {
    const hit = history.find((h) => h.openedAt === openedAt && h.index === index);
    promoId = hit?.promoId ?? null;
  }

  const now = Date.now();
  // 48 soat o‘tgan bo‘lsa — yangi yopiq sovg‘a (tarix saqlanadi)
  if (expiresAt != null && now >= expiresAt) {
    return {
      openedAt: null,
      expiresAt: null,
      index: pickTilakIndex(userKey, now),
      saved,
      promoId: null,
      history,
    };
  }

  return { openedAt, expiresAt, index, saved, promoId: promoId ?? null, history };
}

/** Eski v3 saqlanganlarni tarixga ko‘chirish (bir marta). */
function migrateFromV3(userKey: string): Partial<SovgaStore> | null {
  try {
    const raw = localStorage.getItem(`vhr-sovga-v3:${userKey}`);
    if (!raw) return null;
    const old = JSON.parse(raw) as Partial<SovgaStore> & { openedAt?: number; index?: number };
    const history: SovgaHistoryItem[] = [];
    if (typeof old.openedAt === 'number' && typeof old.index === 'number') {
      history.push({
        id: `migrated-${old.openedAt}`,
        index: old.index,
        wish: tilakAt(old.index),
        openedAt: old.openedAt,
      });
    }
    return { ...old, history };
  } catch {
    return null;
  }
}

export function loadSovgaStore(userKey: string): SovgaStore {
  try {
    const raw = localStorage.getItem(`${SOVGA_STORAGE_KEY}:${userKey}`);
    if (raw) return normalizeStore(userKey, JSON.parse(raw) as Partial<SovgaStore>);
    const migrated = migrateFromV3(userKey);
    if (migrated) {
      const store = normalizeStore(userKey, migrated);
      saveSovgaStore(userKey, store);
      return store;
    }
    return emptySovgaStore(userKey);
  } catch {
    return emptySovgaStore(userKey);
  }
}

export function saveSovgaStore(userKey: string, store: SovgaStore) {
  try {
    localStorage.setItem(`${SOVGA_STORAGE_KEY}:${userKey}`, JSON.stringify(store));
    emitSovga();
  } catch {
    /* ignore */
  }
}

export function isSovgaAvailable(store: SovgaStore, now = Date.now()): boolean {
  if (store.openedAt == null) return true;
  if (store.expiresAt == null) return true;
  return now >= store.expiresAt;
}

export function isSovgaOpenedActive(store: SovgaStore, now = Date.now()): boolean {
  return store.openedAt != null && store.expiresAt != null && now < store.expiresAt;
}

/** Ochish — shu sekunddan 48 soat; tarixga alohida yozuv qo‘shiladi.
 *  Sovg‘a (tilak) hammaga; promokod — random omad (~28%). */
export function openSovgaGift(userKey: string, store: SovgaStore): SovgaStore {
  const openedAt = Date.now();
  const wish = tilakAt(store.index);
  const promo = pickSovgaPromo(userKey, openedAt);
  const promoId = promo?.id ?? null;
  const entry: SovgaHistoryItem = {
    id: `g-${openedAt}-${store.index}`,
    index: store.index,
    wish,
    openedAt,
    promoId,
  };
  const history = [entry, ...store.history.filter((h) => h.id !== entry.id)].slice(0, HISTORY_MAX);
  const next: SovgaStore = {
    ...store,
    openedAt,
    expiresAt: openedAt + SOVGA_CYCLE_MS,
    promoId,
    history,
  };
  saveSovgaStore(userKey, next);
  reportSovgaOpen(entry, userKey);
  try {
    sessionStorage.removeItem(SOVGA_DEFER_SESSION_KEY);
  } catch {
    /* ignore */
  }
  return next;
}

export function currentPromo(store: SovgaStore): SovgaPromo | null {
  return promoById(store.promoId);
}

export function historyPromo(item: SovgaHistoryItem): SovgaPromo | null {
  return promoById(item.promoId);
}

export function toggleSovgaSaved(userKey: string, store: SovgaStore): SovgaStore {
  const has = store.saved.includes(store.index);
  const saved = has ? store.saved.filter((i) => i !== store.index) : [...store.saved, store.index];
  const next = { ...store, saved };
  saveSovgaStore(userKey, next);
  return next;
}

export function isSovgaDeferred(): boolean {
  try {
    return sessionStorage.getItem(SOVGA_DEFER_SESSION_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSovgaDeferred(deferred: boolean) {
  try {
    if (deferred) sessionStorage.setItem(SOVGA_DEFER_SESSION_KEY, '1');
    else sessionStorage.removeItem(SOVGA_DEFER_SESSION_KEY);
  } catch {
    /* ignore */
  }
  emitSovga();
}

export function currentWish(store: SovgaStore): string {
  return tilakAt(store.index);
}

export function currentWishLines(store: SovgaStore) {
  return tilakLines(store.index);
}

export function formatSovgaOpenedAt(ms: number): string {
  return new Intl.DateTimeFormat('uz-UZ', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(new Date(ms));
}

/** Overlay ochiq — pastki qorbobolarni yashirish */
export function setSovgaOverlayOpen(open: boolean) {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('sovga-overlay-open', open);
}
