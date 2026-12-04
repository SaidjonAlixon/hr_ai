/**
 * Sovg‘a ochilishlari — serverda saqlanadi (admin hisobot uchun).
 */
import { pool } from "@workspace/db";

export type SovgaOpenInput = {
  userId: number;
  clientId: string;
  openedAt: Date;
  wishIndex: number;
  wish: string;
  promoId?: string | null;
  promoBrand?: string | null;
  promoTitle?: string | null;
  promoCode?: string | null;
  promoBenefit?: string | null;
};

export type SovgaOpenRow = {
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

export type SovgaUserSummary = {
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

export type SovgaNeverOpened = {
  userId: number;
  fullName: string;
  login: string;
  role: string;
  departmentName: string | null;
};

let ready: Promise<void> | null = null;

export function ensureSovgaTable(): Promise<void> {
  ready ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS sovga_opens (
         id SERIAL PRIMARY KEY,
         user_id INT NOT NULL,
         client_id TEXT NOT NULL,
         opened_at TIMESTAMPTZ NOT NULL,
         wish_index INT NOT NULL DEFAULT 0,
         wish TEXT NOT NULL DEFAULT '',
         promo_id TEXT,
         promo_brand TEXT,
         promo_title TEXT,
         promo_code TEXT,
         promo_benefit TEXT,
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         UNIQUE (user_id, client_id)
       )`,
    )
    .then(() =>
      pool.query(`CREATE INDEX IF NOT EXISTS sovga_opens_user_idx ON sovga_opens (user_id)`),
    )
    .then(() =>
      pool.query(`CREATE INDEX IF NOT EXISTS sovga_opens_opened_at_idx ON sovga_opens (opened_at DESC)`),
    )
    .then(() => undefined)
    .catch((err) => {
      ready = null;
      throw err;
    });
  return ready;
}

/** Admin: barcha ochilishlarni 0 qilish */
export async function resetAllSovgaOpens(): Promise<{ deleted: number }> {
  await ensureSovgaTable();
  const { rowCount } = await pool.query(`DELETE FROM sovga_opens`);
  return { deleted: rowCount ?? 0 };
}

export async function recordSovgaOpen(input: SovgaOpenInput): Promise<{ id: number; created: boolean }> {
  await ensureSovgaTable();
  const clientId = String(input.clientId || "").trim().slice(0, 120);
  if (!clientId) throw new Error("clientId kerak");
  const wish = String(input.wish || "").trim().slice(0, 2000);
  const wishIndex = Number.isFinite(input.wishIndex) ? Math.max(0, Math.floor(input.wishIndex)) : 0;

  const { rows } = await pool.query<{ id: number }>(
    `INSERT INTO sovga_opens (
       user_id, client_id, opened_at, wish_index, wish,
       promo_id, promo_brand, promo_title, promo_code, promo_benefit
     ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
     ON CONFLICT (user_id, client_id) DO UPDATE SET
       wish = EXCLUDED.wish,
       wish_index = EXCLUDED.wish_index,
       promo_id = COALESCE(EXCLUDED.promo_id, sovga_opens.promo_id),
       promo_brand = COALESCE(EXCLUDED.promo_brand, sovga_opens.promo_brand),
       promo_title = COALESCE(EXCLUDED.promo_title, sovga_opens.promo_title),
       promo_code = COALESCE(EXCLUDED.promo_code, sovga_opens.promo_code),
       promo_benefit = COALESCE(EXCLUDED.promo_benefit, sovga_opens.promo_benefit)
     RETURNING id`,
    [
      input.userId,
      clientId,
      input.openedAt,
      wishIndex,
      wish,
      input.promoId ? String(input.promoId).slice(0, 80) : null,
      input.promoBrand ? String(input.promoBrand).slice(0, 120) : null,
      input.promoTitle ? String(input.promoTitle).slice(0, 240) : null,
      input.promoCode ? String(input.promoCode).slice(0, 80) : null,
      input.promoBenefit ? String(input.promoBenefit).slice(0, 240) : null,
    ],
  );
  return { id: rows[0]!.id, created: true };
}

export async function getSovgaAdminReport(): Promise<{
  summary: {
    usersTotal: number;
    openedUsers: number;
    neverOpened: number;
    totalOpens: number;
    withPromo: number;
  };
  byUser: SovgaUserSummary[];
  neverOpened: SovgaNeverOpened[];
  opens: SovgaOpenRow[];
}> {
  await ensureSovgaTable();

  const [usersRes, opensRes] = await Promise.all([
    pool.query<{
      id: number;
      full_name: string;
      login: string;
      role: string;
      department_name: string | null;
    }>(
      `SELECT u.id, u.full_name, u.login, u.role, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE COALESCE(u.status, 'active') = 'active'
         AND LOWER(TRIM(u.role)) NOT IN ('student', 'oquvchi')
       ORDER BY u.full_name ASC`,
    ),
    pool.query<{
      id: number;
      user_id: number;
      client_id: string;
      opened_at: Date;
      wish_index: number;
      wish: string;
      promo_id: string | null;
      promo_brand: string | null;
      promo_title: string | null;
      promo_code: string | null;
      promo_benefit: string | null;
      full_name: string;
      login: string;
      role: string;
      department_name: string | null;
    }>(
      `SELECT s.id, s.user_id, s.client_id, s.opened_at, s.wish_index, s.wish,
              s.promo_id, s.promo_brand, s.promo_title, s.promo_code, s.promo_benefit,
              u.full_name, u.login, u.role, d.name AS department_name
       FROM sovga_opens s
       JOIN users u ON u.id = s.user_id
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE COALESCE(u.status, 'active') = 'active'
       ORDER BY s.opened_at DESC
       LIMIT 5000`,
    ),
  ]);

  const opens: SovgaOpenRow[] = opensRes.rows.map((r) => ({
    id: r.id,
    userId: r.user_id,
    fullName: r.full_name,
    login: r.login,
    role: r.role,
    departmentName: r.department_name,
    clientId: r.client_id,
    openedAt: new Date(r.opened_at).toISOString(),
    wishIndex: r.wish_index,
    wish: r.wish,
    promoId: r.promo_id,
    promoBrand: r.promo_brand,
    promoTitle: r.promo_title,
    promoCode: r.promo_code,
    promoBenefit: r.promo_benefit,
  }));

  const openCountByUser = new Map<number, number>();
  const lastByUser = new Map<number, SovgaOpenRow>();
  for (const o of opens) {
    openCountByUser.set(o.userId, (openCountByUser.get(o.userId) || 0) + 1);
    if (!lastByUser.has(o.userId)) lastByUser.set(o.userId, o);
  }

  const byUser: SovgaUserSummary[] = [];
  const neverOpened: SovgaNeverOpened[] = [];
  for (const u of usersRes.rows) {
    const count = openCountByUser.get(u.id) || 0;
    const last = lastByUser.get(u.id);
    if (count > 0) {
      byUser.push({
        userId: u.id,
        fullName: u.full_name,
        login: u.login,
        role: u.role,
        departmentName: u.department_name,
        openCount: count,
        lastOpenedAt: last?.openedAt ?? null,
        lastWish: last?.wish ?? null,
        lastPromoBrand: last?.promoBrand ?? null,
        lastPromoTitle: last?.promoTitle ?? null,
        lastPromoCode: last?.promoCode ?? null,
      });
    } else {
      neverOpened.push({
        userId: u.id,
        fullName: u.full_name,
        login: u.login,
        role: u.role,
        departmentName: u.department_name,
      });
    }
  }
  byUser.sort((a, b) => {
    if (b.openCount !== a.openCount) return b.openCount - a.openCount;
    return (b.lastOpenedAt || "").localeCompare(a.lastOpenedAt || "");
  });

  const usersTotal = usersRes.rows.length;
  const withPromo = opens.filter((o) => Boolean(o.promoId)).length;

  return {
    summary: {
      usersTotal,
      openedUsers: byUser.length,
      neverOpened: neverOpened.length,
      totalOpens: opens.length,
      withPromo,
    },
    byUser,
    neverOpened,
    opens,
  };
}
