import type { NextFunction, Request, Response } from "express";
import { pool } from "@workspace/db";
import { logger } from "./logger";

export const LATIN_NAME_MESSAGE =
  "Ism-familiya faqat lotin harflarida kiritilishi kerak (kirill va rus harflari qabul qilinmaydi).";

const NON_LATIN_NAME_CHAR = /[^\p{Script=Latin}\p{M}\s'‘’ʻʼ`.\-]/u;

/** Ism-familiyada lotin harflari, bo‘sh joy, tutuq belgisi, chiziqcha va nuqtadan boshqa belgi bo‘lsa — false */
export function isLatinPersonName(raw: unknown): boolean {
  const s = String(raw ?? "").trim();
  if (!s) return true;
  return !NON_LATIN_NAME_CHAR.test(s);
}

const nameCollator = new Intl.Collator("uz-Latn", { sensitivity: "base", ignorePunctuation: true });

/** Ism bo‘yicha alifbo tartibi */
export function sortByFullName<T extends { fullName?: string | null }>(rows: T[]): T[] {
  return rows.sort((a, b) => nameCollator.compare(String(a.fullName ?? "").trim(), String(b.fullName ?? "").trim()));
}

const NAME_KEYS = ["fullName", "full_name", "firstName", "lastName", "middleName", "patronymic"] as const;

function hasNonLatinName(value: unknown, depth: number): boolean {
  if (depth > 3 || !value || typeof value !== "object") return false;
  if (Array.isArray(value)) return value.slice(0, 200).some((v) => hasNonLatinName(v, depth + 1));
  const obj = value as Record<string, unknown>;
  for (const key of NAME_KEYS) {
    const v = obj[key];
    if (typeof v === "string" && !isLatinPersonName(v)) return true;
  }
  return Object.values(obj).some((v) => typeof v === "object" && hasNonLatinName(v, depth + 1));
}

/** POST/PUT/PATCH so‘rovlarida ism-familiya maydonlari lotin emas bo‘lsa — 400 */
export function rejectNonLatinFullName(req: Request, res: Response, next: NextFunction): void {
  if (req.method !== "POST" && req.method !== "PUT" && req.method !== "PATCH") return next();
  if (hasNonLatinName(req.body, 0)) {
    res.status(400).json({ error: LATIN_NAME_MESSAGE, code: "NAME_NOT_LATIN" });
    return;
  }
  next();
}

const PERSON_NAME_TABLES = ["users", "employees", "candidates", "dismissed_staff"] as const;

/**
 * Bazada: `latinize_person_name()` — kirill → o‘zbek lotin, harf o‘lchami («Abdug‘aniyev», «Ali Valiyev»),
 * tutuq belgilari (o‘, g‘, ’). Trigger har qanday yozuvda ismni lotinga o‘giradi.
 */
const LATINIZE_FN_SQL = String.raw`
CREATE OR REPLACE FUNCTION latinize_person_name(src text) RETURNS text
LANGUAGE plpgsql IMMUTABLE AS $fn$
DECLARE
  s text;
  words text[];
  parts text[];
  w text;
  p text;
  rebuilt text;
  result text := '';
  i int;
  j int;
BEGIN
  IF src IS NULL THEN RETURN NULL; END IF;
  s := regexp_replace(btrim(src), '\s+', ' ', 'g');
  IF s = '' THEN RETURN s; END IF;

  IF s ~ '[А-Яа-яЁёЎўҚқҒғҲҳ]' THEN
    s := regexp_replace(s, '(^|[\s\-])Е', '\1Ye', 'g');
    s := regexp_replace(s, '(^|[\s\-])е', '\1ye', 'g');
    s := regexp_replace(s, '([АЕЁИОУЎЭЮЯаеёиоуўэюяЪъЬь])Е', '\1YE', 'g');
    s := regexp_replace(s, '([АЕЁИОУЎЭЮЯаеёиоуўэюяЪъЬь])е', '\1ye', 'g');
    s := replace(s, 'Ё', 'Yo'); s := replace(s, 'ё', 'yo');
    s := replace(s, 'Ж', 'J');  s := replace(s, 'ж', 'j');
    s := replace(s, 'Ц', 'Ts'); s := replace(s, 'ц', 'ts');
    s := replace(s, 'Ч', 'Ch'); s := replace(s, 'ч', 'ch');
    s := replace(s, 'Щ', 'Sh'); s := replace(s, 'щ', 'sh');
    s := replace(s, 'Ш', 'Sh'); s := replace(s, 'ш', 'sh');
    s := replace(s, 'Ю', 'Yu'); s := replace(s, 'ю', 'yu');
    s := replace(s, 'Я', 'Ya'); s := replace(s, 'я', 'ya');
    s := replace(s, 'Ў', 'O‘'); s := replace(s, 'ў', 'o‘');
    s := replace(s, 'Ғ', 'G‘'); s := replace(s, 'ғ', 'g‘');
    s := replace(s, 'Ъ', '’');  s := replace(s, 'ъ', '’');
    s := replace(s, 'Ь', '');   s := replace(s, 'ь', '');
    s := translate(
      s,
      'АБВГДЕЗИЙКЛМНОПРСТУФХЭЫҚҲабвгдезийклмнопрстуфхэықҳ',
      'ABVGDEZIYKLMNOPRSTUFXEIQHabvgdeziyklmnoprstufxeiqh'
    );
  END IF;

  s := regexp_replace(s, '[ÓÕÒÔ]', 'O‘', 'g');
  s := regexp_replace(s, '[óõòô]', 'o‘', 'g');
  s := regexp_replace(s, '[ĞǴ]', 'G‘', 'g');
  s := regexp_replace(s, '[ğǵ]', 'g‘', 'g');
  s := regexp_replace(s, '([OoGg])[''' || chr(96) || 'ʻʼ’‘]', '\1‘', 'g');
  s := regexp_replace(s, '[''' || chr(96) || 'ʻʼ]', '’', 'g');

  s := lower(s);
  words := regexp_split_to_array(s, ' ');
  FOR i IN 1..coalesce(array_length(words, 1), 0) LOOP
    w := words[i];
    IF w NOT IN ('o‘g‘li', 'qizi') THEN
      parts := regexp_split_to_array(w, '-');
      rebuilt := '';
      FOR j IN 1..coalesce(array_length(parts, 1), 0) LOOP
        p := parts[j];
        rebuilt := rebuilt || CASE WHEN j > 1 THEN '-' ELSE '' END || upper(left(p, 1)) || substr(p, 2);
      END LOOP;
      w := rebuilt;
    END IF;
    result := result || CASE WHEN i > 1 THEN ' ' ELSE '' END || w;
  END LOOP;
  RETURN result;
END
$fn$;
`;

const TRIGGER_FN_SQL = String.raw`
CREATE OR REPLACE FUNCTION trg_latinize_full_name() RETURNS trigger
LANGUAGE plpgsql AS $fn$
BEGIN
  IF NEW.full_name IS NOT NULL THEN
    NEW.full_name := latinize_person_name(NEW.full_name);
  END IF;
  RETURN NEW;
END
$fn$;
`;

/** Fon ishlari yoqilgan serverda bir marta: funksiya, trigger va mavjud ismlarni lotinga o‘girish */
export async function ensureLatinPersonNames(): Promise<void> {
  try {
    await pool.query(LATINIZE_FN_SQL);
    await pool.query(TRIGGER_FN_SQL);
    let changed = 0;
    for (const table of PERSON_NAME_TABLES) {
      await pool.query(`DROP TRIGGER IF EXISTS latinize_full_name ON ${table}`);
      await pool.query(
        `CREATE TRIGGER latinize_full_name BEFORE INSERT OR UPDATE OF full_name ON ${table}
         FOR EACH ROW EXECUTE FUNCTION trg_latinize_full_name()`,
      );
      const r = await pool.query(
        `UPDATE ${table} SET full_name = latinize_person_name(full_name)
         WHERE full_name IS NOT NULL AND full_name IS DISTINCT FROM latinize_person_name(full_name)`,
      );
      changed += r.rowCount ?? 0;
    }
    logger.info({ changed }, "Ism-familiyalar lotinga keltirildi");
  } catch (err) {
    logger.error({ err }, "ensureLatinPersonNames");
  }
}
