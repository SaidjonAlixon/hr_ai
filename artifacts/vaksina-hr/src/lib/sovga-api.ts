import type { SovgaHistoryItem } from '@/lib/sovga-store';
import { promoById } from '@/lib/sovga-promokodlar';

export type SovgaAdminSummary = {
  usersTotal: number;
  openedUsers: number;
  neverOpened: number;
  totalOpens: number;
  withPromo: number;
};

export type SovgaAdminUser = {
  userId: number;
  fullName: string;
  login: string;
  role: string;
  departmentName: string | null;
  openCount: number;
  lastOpenedAt: string | null;
  lastWish: string | null;
  lastPromoBrand: string | null;
  lastPromoTitle: string | null;
  lastPromoCode: string | null;
};

export type SovgaAdminNeverOpened = {
  userId: number;
  fullName: string;
  login: string;
  role: string;
  departmentName: string | null;
};

export type SovgaAdminOpen = {
  id: number;
  userId: number;
  fullName: string;
  login: string;
  role: string;
  departmentName: string | null;
  clientId: string;
  openedAt: string;
  wishIndex: number;
  wish: string;
  promoId: string | null;
  promoBrand: string | null;
  promoTitle: string | null;
  promoCode: string | null;
  promoBenefit: string | null;
};

export type SovgaAdminReport = {
  summary: SovgaAdminSummary;
  byUser: SovgaAdminUser[];
  neverOpened: SovgaAdminNeverOpened[];
  opens: SovgaAdminOpen[];
};

async function apiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...(init?.body ? { 'Content-Type': 'application/json' } : {}),
      ...init?.headers,
    },
    ...init,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((body as { error?: string }).error || `Xato (${res.status})`);
  }
  return body as T;
}

/** Lokal ochilishni serverga yuborish (xato bo‘lsa jim) */
export function reportSovgaOpen(item: SovgaHistoryItem, userKey?: string): void {
  const promo = promoById(item.promoId);
  void apiJson<{ ok: true }>('/sovga/open', {
    method: 'POST',
    body: JSON.stringify({
      clientId: item.id,
      openedAt: item.openedAt,
      wishIndex: item.index,
      wish: item.wish,
      promoId: item.promoId ?? null,
      promoBrand: promo?.brand ?? null,
      promoTitle: promo?.title ?? null,
      promoCode: promo?.code ?? null,
      promoBenefit: promo?.benefit ?? null,
      userKey: userKey || null,
    }),
  }).catch(() => {
    /* offline / eski sessiya — keyingi ochishda yoziladi */
  });
}

export function fetchSovgaAdminReport(): Promise<SovgaAdminReport> {
  return apiJson<SovgaAdminReport>('/sovga/admin');
}

export function resetSovgaAdminOpens(): Promise<{ ok: true; deleted: number }> {
  return apiJson<{ ok: true; deleted: number }>('/sovga/admin/reset', { method: 'POST' });
}
