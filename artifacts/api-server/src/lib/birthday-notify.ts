/**
 * Tug‘ilgan kun: har kuni 09:00 (Toshkent) dan keyin bir marta.
 * - Har bir xodimga shaxsiy Telegram tabrik.
 * - Dorixona xodimi (mudir, farmasevt, stajyor): barcha mudir, farmasevt va stajyorlarga umumiy e’lon.
 * - Ofis xodimi (koordinator va skladlar ham): barcha ofis xodimlariga bitta umumiy e’lon.
 * - Sklad xodimi: Skladlar bosh rahbariga (Omborxonada boshlig‘iga ham) eslatma.
 */
import { pool } from "@workspace/db";
import { notifyUser } from "./notify";
import { isTelegramConfigured } from "./telegram";
import { logger } from "./logger";
import { ROLE_LABEL_UZ } from "./dept-staff";
import { isOmborRole, isSkladRole, SKLADLAR_HEAD_ROLE } from "./skladlar";

const SEND_FROM_HOUR = 9;

function tashkentNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tashkent",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { ymd: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
}

function isLeapYear(y: number) {
  return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
}

/** Bugun nishonlanadigan MM-DD lar (29-fevral kabisa bo‘lmagan yilda 28-fevralda). */
export function birthdayMonthDays(ymd: string): string[] {
  const md = ymd.slice(5);
  const year = Number(ymd.slice(0, 4));
  if (md === "02-28" && !isLeapYear(year)) return ["02-28", "02-29"];
  return [md];
}

type BirthdayRow = {
  employee_id: number;
  user_id: number;
  full_name: string;
  role: string;
  position: string | null;
  location: string | null;
  birth_date: string;
};

let schemaReady: Promise<void> | null = null;
function ensureLog(): Promise<void> {
  if (!schemaReady) {
    schemaReady = pool
      .query(
        `CREATE TABLE IF NOT EXISTS birthday_notify_log (slot TEXT PRIMARY KEY, info JSONB, sent_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`,
      )
      .then(() => undefined)
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

async function headUserIds(role: string): Promise<number[]> {
  const roles = [SKLADLAR_HEAD_ROLE, ...(isOmborRole(role) ? ["ombor_rahbar"] : [])];
  const r = await pool.query<{ id: number }>(
    `SELECT id FROM users WHERE status = 'active' AND role = ANY($1::text[])`,
    [roles],
  );
  return r.rows.map((x) => x.id);
}

/** Tug‘ilgan kuni bir-biriga e’lon qilinadigan dorixona rollari */
const PHARMACY_ROLES = ["mudir", "farmasevt", "stajyor"];
/** Umumiy ofis e’loni olmaydigan akkauntlar */
const NON_OFFICE_ROLES = [...PHARMACY_ROLES, "oquvchi", "admin"];

export function isOfficeBirthdayRole(role?: string | null): boolean {
  return !NON_OFFICE_ROLES.includes(String(role || "").trim().toLowerCase());
}

export function isPharmacyBirthdayRole(role?: string | null): boolean {
  return PHARMACY_ROLES.includes(String(role || "").trim().toLowerCase());
}

async function officeRecipientIds(): Promise<number[]> {
  const r = await pool.query<{ id: number }>(
    `SELECT id FROM users WHERE status = 'active' AND NOT (lower(role) = ANY($1::text[]))`,
    [NON_OFFICE_ROLES],
  );
  return r.rows.map((x) => x.id);
}

async function pharmacyRecipientIds(): Promise<number[]> {
  const r = await pool.query<{ id: number }>(
    `SELECT id FROM users WHERE status = 'active' AND lower(role) = ANY($1::text[])`,
    [PHARMACY_ROLES],
  );
  return r.rows.map((x) => x.id);
}

const PHARMACY_ROLE_LABEL: Record<string, string> = {
  mudir: "Filial mudiri",
  farmasevt: "Farmasevt",
  stajyor: "Stajyor",
};

function pharmacyLabel(b: BirthdayRow): string {
  const role = PHARMACY_ROLE_LABEL[b.role.toLowerCase()] || b.position || b.role;
  const branch = String(b.location || "").replace(/\s*\|\s*gps:.*$/i, "").trim();
  return branch ? `${b.full_name} (${role}, ${branch})` : `${b.full_name} (${role})`;
}

export async function sendBirthdayNotifications(
  ymd: string,
): Promise<{ birthdays: number; headNotices: number; officeNotices: number; pharmacyNotices: number }> {
  const r = await pool.query<BirthdayRow>(
    `SELECT e.id AS employee_id, u.id AS user_id, u.full_name, u.role, e.position, e.location, e.birth_date
       FROM employees e
       JOIN users u ON u.id = e.user_id
      WHERE u.status = 'active'
        AND COALESCE(e.employment_status, 'working') <> 'dismissed'
        AND e.birth_date ~ '^\\d{4}-\\d{2}-\\d{2}$'
        AND substring(e.birth_date from 6 for 5) = ANY($1::text[])`,
    [birthdayMonthDays(ymd)],
  );
  const year = Number(ymd.slice(0, 4));
  let headNotices = 0;
  const officeBirthdays: BirthdayRow[] = [];
  const pharmacyBirthdays: BirthdayRow[] = [];
  const headNotified = new Set<string>();
  for (const row of r.rows) {
    if (isOfficeBirthdayRole(row.role)) officeBirthdays.push(row);
    if (isPharmacyBirthdayRole(row.role)) pharmacyBirthdays.push(row);
    const age = year - Number(row.birth_date.slice(0, 4));
    await notifyUser({
      userId: row.user_id,
      title: "Tug‘ilgan kuningiz muborak!",
      text: `🎉 Hurmatli ${row.full_name}! Bugun tug‘ilgan kuningiz bilan chin qalbimizdan tabriklaymiz. Sizga sihat-salomatlik, baxt va ishlaringizda omad tilaymiz! — VAKSINA MED jamoasi`,
      type: "birthday",
      linkUrl: "/dashboard",
    });
    if (!isSkladRole(row.role)) continue;
    const sklad = isOmborRole(row.role) ? "Omborxona" : "Tamojni sklad";
    const position = row.position || ROLE_LABEL_UZ[row.role] || row.role;
    for (const headId of await headUserIds(row.role)) {
      if (headId === row.user_id) continue;
      await notifyUser({
        userId: headId,
        title: "Xodimning tug‘ilgan kuni",
        text: `🎂 Bugun ${row.full_name} (${position}, ${sklad}) tug‘ilgan kuni — ${age} yosh. Tabriklashni unutmang!`,
        type: "birthday_head",
        linkUrl: "/skladlar",
      });
      headNotified.add(`${headId}:${row.user_id}`);
      headNotices += 1;
    }
  }

  let officeNotices = 0;
  if (officeBirthdays.length) {
    const recipients = await officeRecipientIds();
    for (const recipientId of recipients) {
      const others = officeBirthdays.filter(
        (b) => b.user_id !== recipientId && !headNotified.has(`${recipientId}:${b.user_id}`),
      );
      if (!others.length) continue;
      const names = others
        .map((b) => `${b.full_name} (${b.position || ROLE_LABEL_UZ[b.role] || b.role})`)
        .join(", ");
      await notifyUser({
        userId: recipientId,
        title: "Bugun tug‘ilgan kun!",
        text:
          others.length === 1
            ? `🎉 Bugun hamkasbimiz ${names} tug‘ilgan kuni! Keling, birga tabriklaymiz.`
            : `🎉 Bugun hamkasblarimiz ${names} tug‘ilgan kuni! Keling, birga tabriklaymiz.`,
        type: "birthday_office",
        linkUrl: "/dashboard",
      });
      officeNotices += 1;
    }
  }

  let pharmacyNotices = 0;
  if (pharmacyBirthdays.length) {
    for (const recipientId of await pharmacyRecipientIds()) {
      const others = pharmacyBirthdays.filter((b) => b.user_id !== recipientId);
      if (!others.length) continue;
      const names = others.map(pharmacyLabel).join(", ");
      await notifyUser({
        userId: recipientId,
        title: "Bugun tug‘ilgan kun!",
        text:
          others.length === 1
            ? `🎉 Bugun hamkasbimiz ${names} tug‘ilgan kuni! Keling, birga tabriklaymiz.`
            : `🎉 Bugun hamkasblarimiz ${names} tug‘ilgan kuni! Keling, birga tabriklaymiz.`,
        type: "birthday_pharmacy",
        linkUrl: "/dashboard",
      });
      pharmacyNotices += 1;
    }
  }
  return { birthdays: r.rows.length, headNotices, officeNotices, pharmacyNotices };
}

let running = false;

/** Har daqiqada chaqiriladi; kuniga bir marta yuboradi */
export async function birthdayTick(): Promise<void> {
  if (!isTelegramConfigured() || running) return;
  const { ymd, hour } = tashkentNow();
  if (hour < SEND_FROM_HOUR) return;
  running = true;
  try {
    await ensureLog();
    const slot = `birthday:${ymd}`;
    const claim = await pool.query(`INSERT INTO birthday_notify_log (slot) VALUES ($1) ON CONFLICT (slot) DO NOTHING`, [slot]);
    if (!claim.rowCount) return;
    try {
      const info = await sendBirthdayNotifications(ymd);
      await pool.query(`UPDATE birthday_notify_log SET info = $2, sent_at = NOW() WHERE slot = $1`, [slot, JSON.stringify(info)]);
      logger.info({ slot, info }, "Tug‘ilgan kun tabriklari yuborildi");
    } catch (err) {
      await pool.query(`DELETE FROM birthday_notify_log WHERE slot = $1`, [slot]).catch(() => undefined);
      throw err;
    }
  } finally {
    running = false;
  }
}
