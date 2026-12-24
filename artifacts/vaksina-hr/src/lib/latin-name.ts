export const LATIN_NAME_MESSAGE = "Ism-familiya faqat lotin harflarida yozilsin (kirill va rus harflari qabul qilinmaydi).";

const NON_LATIN_NAME_CHAR = /[^\p{Script=Latin}\p{M}\s'‘’ʻʼ`.\-]/u;

export function isLatinPersonName(raw: unknown): boolean {
  const s = String(raw ?? "").trim();
  if (!s) return true;
  return !NON_LATIN_NAME_CHAR.test(s);
}

const collator = new Intl.Collator("uz-Latn", { sensitivity: "base", ignorePunctuation: true });

/** Ism bo‘yicha alifbo tartibi (o‘zbek lotin) */
export function compareNames(a: string | null | undefined, b: string | null | undefined): number {
  return collator.compare(String(a ?? "").trim(), String(b ?? "").trim());
}

export function sortByName<T>(items: readonly T[], pick: (item: T) => string | null | undefined): T[] {
  return [...items].sort((x, y) => compareNames(pick(x), pick(y)));
}
