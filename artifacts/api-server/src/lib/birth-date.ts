const YMD = /^\d{4}-\d{2}-\d{2}$/;

/** null — tozalash; "invalid" — noto‘g‘ri sana yoki yosh (14–86 oralig‘idan tashqari) */
export function normalizeBirthDate(raw: unknown): string | null | "invalid" {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (!YMD.test(s)) return "invalid";
  const d = new Date(`${s}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return "invalid";
  const year = Number(s.slice(0, 4));
  const nowYear = new Date().getUTCFullYear();
  if (year < 1940 || year > nowYear - 14) return "invalid";
  return s;
}

export function daysUntilBirthday(birthDate: string | null, todayYmd: string): number | null {
  if (!birthDate || !YMD.test(birthDate)) return null;
  const [ty, tm, td] = todayYmd.split("-").map(Number);
  const today = Date.UTC(ty!, tm! - 1, td!);
  const month = Number(birthDate.slice(5, 7)) - 1;
  const day = Number(birthDate.slice(8, 10));
  let next = Date.UTC(ty!, month, day);
  if (next < today) next = Date.UTC(ty! + 1, month, day);
  return Math.round((next - today) / 86_400_000);
}

export const BIRTH_DATE_INVALID_MESSAGE = "Tug‘ilgan kun noto‘g‘ri (masalan 1995-04-21)";
