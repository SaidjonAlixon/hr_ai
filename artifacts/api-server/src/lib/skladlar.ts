/**
 * Skladlar — Tamojni sklad va Omborxona (o‘zimizning sklad).
 * Ikkalasining bosh rahbari `tamojni_rahbar`; Omborxona boshlig‘i (`ombor_rahbar`) o‘z bo‘limida qoladi.
 * Javob olish: Skladlar bosh rahbari → Distribyutsiya HR.
 */
export const SKLADLAR_HEAD_ROLE = "tamojni_rahbar";
export const SKLADLAR_HEAD_TITLE = "Skladlar bosh rahbari (Tamojni sklad va Omborxona)";

export const OMBORXONA_DEPARTMENT_NAME = "Omborxona";
export const OMBOR_ROLES = ["ombor", "ombor_rahbar"] as const;
export const TAMOJNI_ROLES = ["tamojni", "tamojni_rahbar"] as const;
export const SKLAD_ROLES = [...TAMOJNI_ROLES, ...OMBOR_ROLES] as const;

export function isOmborRole(role?: string | null): boolean {
  return (OMBOR_ROLES as readonly string[]).includes(String(role || "").trim());
}

export function isSkladRole(role?: string | null): boolean {
  return (SKLAD_ROLES as readonly string[]).includes(String(role || "").trim());
}

export function isSkladlarHead(role?: string | null): boolean {
  return String(role || "").trim() === SKLADLAR_HEAD_ROLE;
}

/** Javob olishda yakuniy qaror Distribyutsiya HR da bo‘ladigan rollar */
export function isDistribFamilyRole(role?: string | null): boolean {
  const r = String(role || "").trim();
  return r === "distrib" || r === "distrib_rahbar" || r === "distrib_hr" || isSkladRole(r);
}

/** Distribyutsiya oilasida birinchi bosqich boshliq roli */
export function distribFamilyHeadRole(role?: string | null): string {
  return isSkladRole(role) ? SKLADLAR_HEAD_ROLE : "distrib_rahbar";
}
