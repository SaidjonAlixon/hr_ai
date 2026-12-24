/** HR oilasi — barcha HR ichki rollari (eski `hr` = menejer bilan bir xil huquq). */
export const HR_ROLES = ["hr", "hr_direktor", "hr_auditor", "hr_menejer", "hr_kadr_rahbar"] as const;

export type HrRole = (typeof HR_ROLES)[number];

export function isHrRole(role?: string | null): boolean {
  return !!role && (HR_ROLES as readonly string[]).includes(role);
}

/** Regional menejer — bitta viloyat bo‘yicha to‘liq nazorat */
export function isRegionalManager(role?: string | null): boolean {
  return normalizeUserRole(role) === "regional_menejer";
}

/** HR direktor yoki auditor — Kuzatuv bo‘limi */
export function normalizeUserRole(role?: string | null): string {
  return (role ?? "").trim().toLowerCase();
}

export function isHrOversight(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "hr_direktor" || r === "hr_auditor";
}

export function isHrDirektor(role?: string | null): boolean {
  return normalizeUserRole(role) === "hr_direktor";
}

/**
 * HR direktor uchun yashiriladigan / yopiladigan yo‘llar:
 * Logistika, Apteka tarmog‘i, Tizim + Davomat QR / Smena / Cheklist / TX / Ma'lumotnoma /
 * Jarimalar / Qabulxona / Javob olish.
 */
const HR_DIREKTOR_BLOCKED_PREFIXES = [
  "/logistika",
  "/pharmacy-network",
  "/mijozlar-baholashi",
  "/boglanish",
  "/checklist",
  "/ehtiyoj",
  "/resepsion",
  "/javob-olish",
  "/davomat-qr",
  "/smena-filial",
  "/admin/tushuntirish-xatlari",
  "/admin/malumotnoma",
  "/admin/jarimalar",
  "/davomat/dorixona-ochilishi",
  "/admin/users",
  "/admin/boshatilganlar",
  "/admin/holat",
  "/admin/departments",
  "/admin/kirish-videolar",
  "/admin/preboarding",
  "/admin/darsliklar",
  "/admin/atestatsiya",
  "/admin/faces",
  "/admin/smena-sozlamalar",
  "/admin/davomat-qr",
  "/admin/test",
  "/admin/scanner",
  "/admin/yordamchi-ai",
  "/admin/ai-telefon",
  "/admin/api-tokens",
  "/admin/api-devor",
  "/admin/sovga",
  "/admin/qurilmalar",
  "/admin/kochma-davomat",
  "/admin/kochma-xarita",
  "/admin/kochma-live",
] as const;

export function isBlockedForHrDirektor(pathname?: string | null): boolean {
  const path = String(pathname || "").split("?")[0] || "";
  if (!path) return false;
  return HR_DIREKTOR_BLOCKED_PREFIXES.some(
    (p) => path === p || path.startsWith(`${p}/`),
  );
}

export function isHrKadrRahbar(role?: string | null): boolean {
  return normalizeUserRole(role) === "hr_kadr_rahbar";
}

/** To‘liq HR boshqaruv menyusi (direktor, auditor, kadr b/m). */
export function hasHrOversightNav(role?: string | null): boolean {
  return isHrOversight(role) || isHrKadrRahbar(role);
}

/** Xavfsizlik (SB) — operator va bo‘lim boshlig‘i */
export const SB_ROLES = ["sb", "sb_boshliq"] as const;

export function isSbRole(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "sb" || r === "sb_boshliq";
}

export const REVIZIYA_ROLES = ["revizor", "reviziya_rahbar"] as const;

export function isReviziyaRole(role?: string | null): boolean {
  return role === "revizor" || role === "reviziya_rahbar";
}

export const IT_ROLES = ["it", "it_rahbar", "it_dasturchi", "it_tarmoq"] as const;

export function isItRole(role?: string | null): boolean {
  return !!role && (IT_ROLES as readonly string[]).includes(role);
}

export function isTexnikRole(_role?: string | null): boolean {
  return false;
}

/** AyTi / Texnik ops arizalari — zayavka (barcha rollar) */
export function canCreateOpsTicket(dept: "it" | "texnik", role?: string | null): boolean {
  if (!role) return false;
  return dept === "it";
}

/** Sahifani ochish: zayavka yozish / o‘z arizalarini ko‘rish */
export function canViewOpsDept(dept: "it" | "texnik", role?: string | null): boolean {
  return canCreateOpsTicket(dept, role);
}

/** Bo‘lim boshlig‘i — yo‘naltirish + barcha arizalar */
export function isOpsDeptHead(dept: "it" | "texnik", role?: string | null): boolean {
  if (dept !== "it" || !role) return false;
  if (hasFullPlatformAccess(role) || isDirectorRole(role)) return true;
  return role === "it_rahbar";
}

/** AyTi ariza holati / qabul / bajarish — AyTi xodimi, admin, asoschi, direktor */
export function canManageOpsDept(dept: "it" | "texnik", role?: string | null): boolean {
  if (dept !== "it") return false;
  if (hasFullPlatformAccess(role) || isDirectorRole(role)) return true;
  return isItRole(role);
}

/** Barcha arizalar doskasi — faqat rahbar */
export function canViewAllOpsTickets(dept: "it" | "texnik", role?: string | null): boolean {
  return isOpsDeptHead(dept, role);
}

export function canAssignOpsTicket(dept: "it" | "texnik", role?: string | null): boolean {
  return isOpsDeptHead(dept, role);
}

export function isPharmacyOpsRole(role?: string | null): boolean {
  return role === "mudir" || role === "farmasevt" || role === "stajyor";
}

export function canViewReviziya(role?: string | null): boolean {
  return (
    isReviziyaRole(role) ||
    hasHrOversightNav(role) ||
    hasFullPlatformAccess(role) ||
    isDirectorRole(role) ||
    role === "moliya" ||
    role === "sb" ||
    role === "sb_boshliq" ||
    role === "mudir" ||
    role === "koordinator"
  );
}

export function canViewAllReviziyaBranches(role?: string | null): boolean {
  return (
    role === "reviziya_rahbar" ||
    hasFullPlatformAccess(role) ||
    isDirectorRole(role) ||
    role === "moliya" ||
    role === "sb" ||
    role === "sb_boshliq"
  );
}

export function canAssignReviziya(role?: string | null): boolean {
  return role === "reviziya_rahbar" || hasFullPlatformAccess(role) || isDirectorRole(role);
}

/** Faqat koordinator filial uchun reviziya arizasi qoldiradi */
export function canCreateReviziyaVisit(role?: string | null): boolean {
  return role === "koordinator" || hasFullPlatformAccess(role);
}

/** Arizani qabul qilib kun/revizor belgilash */
export function canApproveReviziyaRequest(role?: string | null): boolean {
  return role === "reviziya_rahbar" || hasFullPlatformAccess(role) || isDirectorRole(role);
}

export function canOverrideRevisionSchedule(role?: string | null): boolean {
  return role === "reviziya_rahbar" || hasFullPlatformAccess(role) || isDirectorRole(role);
}

/** Direktor bilan bir xil asosiy huquq (Asoschi ham shu yerda). */
export function isDirectorRole(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "director" || r === "asoschi";
}

export function isAsoschiRole(role?: string | null): boolean {
  return normalizeUserRole(role) === "asoschi";
}

/** Davomat doskasi / hisobotlarda ko‘rinmaydi (sonlarda ham); tizimda ishlayveradi */
export const DAVOMAT_HIDDEN_ROLES = ["asoschi", "direktor_yordamchisi", "broker"] as const;

export function isHiddenFromDavomat(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return (DAVOMAT_HIDDEN_ROLES as readonly string[]).includes(r);
}

/** Maxfiy vazifa — faqat admin, asoschi, direktor, direktor yordamchisi */
export function canSetPrivateTaskVisibility(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "admin" || isDirectorRole(r) || r === "direktor_yordamchisi";
}

/**
 * Admin, asoschi yoki korxona direktori — platformadagi amallar.
 * Foydalanuvchilar bo‘limi alohida: faqat admin (canManageUsers).
 */
export function hasFullPlatformAccess(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "admin" || r === "asoschi" || r === "director";
}

export function isHrManager(role?: string | null): boolean {
  return isHrRole(role) || hasFullPlatformAccess(role);
}

/** Filial, mudir, farmasevt qo‘shish va o‘chirish — admin, direktor va HR menejer. */
export function canManagePharmacyOps(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return (
    hasFullPlatformAccess(r) ||
    r === "hr_menejer" ||
    r === "hr_direktor" ||
    r === "hr" ||
    r === "hr_kadr_rahbar"
  );
}

/** Sozlamalar: foydalanuvchilar, Face ID, kirish materiallari */
export function canManageSettings(role?: string | null): boolean {
  return hasFullPlatformAccess(role) || isDirectorRole(role);
}

/** Hujjat skaneri (Tizim → Skaner) — barcha xodimlar; o‘quvchi emas */
export function canUseDocumentScanner(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  if (!r || isStudentRole(r) || isHrDirektor(r)) return false;
  return true;
}

/** Kirish materiallari va Preboarding — HR direktor ham to‘liq ochadi */
export function canManageOnboardingContent(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return canManageSettings(r) || r === "hr_direktor";
}

/** Xodim / foydalanuvchi HOLAT (status) — faqat admin va direktor */
export function canChangeStaffStatus(role?: string | null): boolean {
  return hasFullPlatformAccess(role) || isDirectorRole(role);
}

/** Foydalanuvchilar bo‘limi — faqat admin (asoschi/direktor ko‘rmaydi) */
export function canManageUsers(role?: string | null): boolean {
  return normalizeUserRole(role) === "admin";
}

/** Foydalanuvchini o‘chirish — faqat admin */
export function canDeleteUsers(role?: string | null): boolean {
  return canManageUsers(role);
}

/** Davomat Dashboard — to‘liq umumiy ma’lumot (filtr Ofis/Dorixona/Hammasi) */
export function canViewFullDavomatDashboard(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return (
    hasFullPlatformAccess(r) ||
    isDirectorRole(r) ||
    r === "direktor_yordamchisi" ||
    r === "moliya" ||
    r === "moliya_rahbar" ||
    r === "hr_direktor" ||
    r === "hr_menejer" ||
    r === "hr" ||
    r === "hr_kadr_rahbar" ||
    r === "hr_auditor" ||
    r === "recruiter"
  );
}

/** Davomat: direktor, HR, SB, bo‘lim boshlig‘i va koordinator (koordinator faqat o‘z dorixonasi) */
export function canViewDavomat(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return (
    canViewFullDavomatDashboard(r) ||
    hasHrOversightNav(r) ||
    isSbRole(r) ||
    isDeptHeadRole(r) ||
    r === "koordinator" ||
    r === "regional_menejer" ||
    r === "tamojni"
  );
}

/** Bosh admin — `VITE_BOSH_ADMIN_LOGINS` (standart: vaksina_admin) */
export function isBoshAdmin(user?: { role?: string | null; login?: string | null } | null): boolean {
  if (normalizeUserRole(user?.role) !== "admin") return false;
  const fromEnv =
    typeof import.meta !== "undefined" ? String(import.meta.env?.VITE_BOSH_ADMIN_LOGINS || "") : "";
  const logins = (fromEnv || "vaksina_admin")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return logins.includes((user?.login ?? "").trim().toLowerCase());
}

/** Hujjatlar — default to‘liq kirish (bosh admin + direktor/asoschi). Boshqalar faqat grant orqali. */
export function hasDefaultHujjatlarAccess(
  user?: { role?: string | null; login?: string | null } | null,
): boolean {
  if (!user) return false;
  return isBoshAdmin(user) || isDirectorRole(user.role);
}

/**
 * Davomat izohlari (sababli / erta-ketish) — SB va sb_boshliq.
 * Bosh admin ham ko‘radi (o‘zi yozadi).
 */
export function canViewDavomatNotes(
  roleOrUser?: string | null | { role?: string | null; login?: string | null },
): boolean {
  if (roleOrUser && typeof roleOrUser === "object") {
    return isSbRole(roleOrUser.role) || isBoshAdmin(roleOrUser);
  }
  return isSbRole(roleOrUser as string | null | undefined);
}

/** Davomat qo‘lda tahrirlash (vaqt) — faqat bosh admin */
export function canEditDavomatManual(
  roleOrUser?: string | null | { role?: string | null; login?: string | null },
): boolean {
  if (roleOrUser && typeof roleOrUser === "object") return isBoshAdmin(roleOrUser);
  return false;
}

/** Davomatni bekor qilish (0) — faqat bosh admin */
export function canResetDavomatManual(
  roleOrUser?: string | null | { role?: string | null; login?: string | null },
): boolean {
  if (roleOrUser && typeof roleOrUser === "object") return isBoshAdmin(roleOrUser);
  return false;
}

/** Davomatni sababli qilish (jarimasiz) — faqat bosh admin */
export function canMarkDavomatExcuse(
  roleOrUser?: string | null | { role?: string | null; login?: string | null },
): boolean {
  if (roleOrUser && typeof roleOrUser === "object") return isBoshAdmin(roleOrUser);
  return false;
}

/** Xodim smenasi va kelish-ketish vaqti — admin va korxona direktori */
export function canSetEmployeeSchedule(role?: string | null): boolean {
  return hasFullPlatformAccess(role);
}

/** Ulanganlar (Telegram bot) — faqat admin va asoschi. Korxona direktori ko‘rmaydi. */
export function canViewUlanganlar(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "admin" || r === "asoschi";
}

/** Xodimlar — to‘liq (barcha ofis bo‘limlari): admin, direktor, HR, SB, rekruter */
export function canViewEmployeesFull(role?: string | null): boolean {
  return (
    role === "admin" ||
    isDirectorRole(role) ||
    isHrRole(role) ||
    isSbRole(role) ||
    role === "recruiter"
  );
}

/** Xodimlar menyusi: to‘liq yoki bo‘lim boshlig‘i (faqat o‘z bo‘limi). Oddiy xodim / mudir / farmasevt — yo‘q. */
export function canViewEmployees(role?: string | null): boolean {
  if (!role) return false;
  if (canViewEmployeesFull(role)) return true;
  if (role === "mudir" || role === "farmasevt" || role === "stajyor" || role === "koordinator") {
    return false;
  }
  if (role === "moliya") return false;
  if (role === "tamojni") return true;
  if (isLimitedOfficeStaffRole(role)) return false;
  return isDeptHeadRole(role);
}

/**
 * Bo‘lim boshliqlari — o‘z bo‘limi xodimlarini ko‘radi,
 * lekin qo‘shish/tahrir/o‘chirish cheklangan (view-only).
 */
export const EMPLOYEE_VIEW_ONLY_ROLES = [
  "recruiter",
  "it_rahbar",
  "reviziya_rahbar",
  "moliya_rahbar",
  "taminot_rahbar",
  "rivojlantirish_rahbar",
  "mamuriy_rahbar",
  "gpp_rahbar",
  "ombor_rahbar",
  "oshpaz_rahbar",
  "marketing_rahbar",
  "qurulish_rahbar",
  "distrib_rahbar",
  "distrib_hr",
  "tamojni_rahbar",
  "tamojni",
] as const;

export function isEmployeeDirectoryViewOnly(role?: string | null): boolean {
  if (!role) return false;
  if (role === "recruiter") return true;
  if (canViewEmployeesFull(role)) return false;
  return (EMPLOYEE_VIEW_ONLY_ROLES as readonly string[]).includes(role) || isDeptHeadRole(role);
}

/** Dublikatlar — admin, asoschi va HR */
export function canViewEmployeeDuplicates(role?: string | null): boolean {
  return (
    hasFullPlatformAccess(role) ||
    role === "hr" ||
    role === "hr_direktor" ||
    role === "hr_kadr_rahbar" ||
    role === "hr_menejer" ||
    role === "hr_auditor"
  );
}

export const DEPT_HEAD_ROLES = [
  "it_rahbar",
  "reviziya_rahbar",
  "sb_boshliq",
  "hr_direktor",
  "hr_kadr_rahbar",
  "hr_menejer",
  "distrib_rahbar",
  "distrib_hr",
  "tamojni_rahbar",
  "moliya_rahbar",
  "taminot_rahbar",
  "rivojlantirish_rahbar",
  "mamuriy_rahbar",
  "gpp_rahbar",
  "ombor_rahbar",
  "oshpaz_rahbar",
  "marketing_rahbar",
  "qurulish_rahbar",
] as const;

/** Ofis bo‘lim xodimlari — faqat Mening ishim + Davomat */
export const LIMITED_OFFICE_STAFF_ROLES = [
  "moliya_xodim",
  "taminot",
  "rivojlantirish",
  "mamuriy",
  "gpp",
  "ombor",
  "oshpaz",
  "marketing",
  "qurulish",
  "kassir",
  "yurist",
  "komunalniy",
  "farrosh",
  "mexanik",
  "broker",
  "direktor_yordamchisi",
  "resepsion",
] as const;

export function isLimitedOfficeStaffRole(role?: string | null): boolean {
  return !!role && (LIMITED_OFFICE_STAFF_ROLES as readonly string[]).includes(role);
}

/** Abet (oshxona) — ofis, distribyutsiya, ombor va boshqa ofis rollari; dorixona tarmog‘i va o‘quvchilar emas */
export function canSeeAbet(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return !!r && !["mudir", "farmasevt", "stajyor", "koordinator", "oquvchi"].includes(r);
}

export function isDistribyutsiyaRole(role?: string | null): boolean {
  return role === "distrib" || role === "distrib_hr" || role === "distrib_rahbar";
}

/** Distribyutsiya sahifasi — HR/rahbar va admin (direktor, asoschi ham). */
export function canViewDistribyutsiya(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return (
    hasFullPlatformAccess(r) ||
    isDirectorRole(r) ||
    isHrRole(r) ||
    r === "distrib_rahbar" ||
    r === "distrib_hr" ||
    r === "tamojni_rahbar"
  );
}

/**
 * Direktor, asoschi, rahbariyat (direktor yordamchisi), HR oilasi, admin.
 * Logistika / Omborxona ko‘rish / Ko‘chma / Qurilmalar / Hisobot.
 */
export function canViewLeadershipModules(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return (
    hasFullPlatformAccess(r) ||
    isDirectorRole(r) ||
    r === "direktor_yordamchisi" ||
    isHrRole(r)
  );
}

/**
 * VaksinaMed Logistika (GPS) — admin + rahbariyat + HR.
 */
export function canViewLogistika(role?: string | null): boolean {
  if (isHrDirektor(role)) return false;
  return canViewLeadershipModules(role);
}

/** Qurilmalar + Ko‘chma — ko‘rish (admin + rahbariyat + HR) */
export function canViewKochmaAdmin(role?: string | null): boolean {
  if (isHrDirektor(role)) return false;
  return canViewLeadershipModules(role);
}

/** Qurilmalar + Ko‘chma — o‘zgartirish: admin va korxona direktori */
export function canManageKochmaAdmin(role?: string | null): boolean {
  return hasFullPlatformAccess(role);
}

export function canManageDistribyutsiya(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return (
    canManageSettings(r) ||
    isHrRole(r) ||
    r === "distrib_rahbar" ||
    r === "distrib_hr" ||
    r === "tamojni_rahbar"
  );
}

/** Tug‘ilgan kunlar sahifasi — admin, direktor, asoschi va HR */
export function canManageBirthdays(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "admin" || isDirectorRole(r) || isHrRole(r);
}

/** Skladlar (Tamojni sklad + Omborxona) — bosh rahbar, Distribyutsiya HR, HR, admin/direktor */
export function canViewSkladlar(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "tamojni_rahbar" || r === "distrib_hr" || r === "admin" || isDirectorRole(r) || isHrRole(r);
}

export function canManageTamojni(role?: string | null): boolean {
  return canManageDistribyutsiya(role);
}

/** Omborxona bo‘limi — xodim yoki boshliq */
export function isOmborxonaRole(role?: string | null): boolean {
  return role === "ombor" || role === "ombor_rahbar";
}

/** Omborxona_ish — ombor xodim/boshliq + rahbariyat/HR */
export function canViewOmborxona(role?: string | null): boolean {
  return isOmborxonaRole(role) || canViewLeadershipModules(role) || canManageSettings(role);
}

/** Smena yaratish / xodim ajratish — ombor boshliq, admin va korxona direktori */
export function canManageOmborxona(role?: string | null): boolean {
  return role === "ombor_rahbar" || hasFullPlatformAccess(role);
}

export function isDeptHeadRole(role?: string | null): boolean {
  return !!role && (DEPT_HEAD_ROLES as readonly string[]).includes(role);
}

/** /dashboard da to‘liq yoki bo‘limga mos davomat analytics ko‘rsatish */
export function usesDavomatDashboardHome(role?: string | null): boolean {
  // AyTi rahbar — asosiy sahifa AyTi bo‘limi (/it), davomat dashboard emas
  if (role === "it_rahbar") return false;
  // Reviziya — asosiy sahifa /reviziya
  if (isReviziyaRole(role)) return false;
  return canViewFullDavomatDashboard(role) || isDeptHeadRole(role);
}

/**
 * Tasdiqlangan belgi (galochka): asoschi, direktor va yordamchisi, HR direktor/menejer,
 * bo‘lim boshliqlari. Distribyutsiya HR — boshliq emas.
 * master — «PRO xodim»: rol bo‘yicha emas, faqat admin beradi.
 */
export type VerifiedTier = "founder" | "director" | "hr" | "lead" | "master";

const VERIFIED_EXCLUDED = new Set<string>(["distrib_hr"]);
const VERIFIED_HR = new Set<string>(["hr_direktor", "hr_menejer", "hr_kadr_rahbar"]);

export function verifiedTier(role?: string | null): VerifiedTier | null {
  const r = normalizeUserRole(role);
  if (!r) return null;
  if (r === "asoschi") return "founder";
  if (r === "director" || r === "direktor_yordamchisi") return "director";
  if (VERIFIED_HR.has(r)) return "hr";
  if (isDeptHeadRole(r) && !VERIFIED_EXCLUDED.has(r)) return "lead";
  return null;
}

/** Bo‘lim boshlig‘i, lekin xodim qo‘sha/o‘chira olmaydi — xodimlarni HR boshqaradi */
const NO_STAFF_MANAGE_HEAD_ROLES = new Set<string>(["tamojni_rahbar"]);

export function canAddDeptStaff(role?: string | null): boolean {
  return isDeptHeadRole(role) && !NO_STAFF_MANAGE_HEAD_ROLES.has(String(role));
}

/** Cheklist holati (dashboard, tashriflar, qamrov): admin, direktor, HR, rekruter, auditor */
export function canViewChecklistStatus(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  if (isHrDirektor(r)) return false;
  return (
    r === "admin" ||
    isDirectorRole(r) ||
    hasHrOversightNav(r) ||
    r === "hr_menejer" ||
    r === "hr" ||
    r === "hr_auditor" ||
    r === "recruiter" ||
    r === "moliya" ||
    r === "regional_menejer"
  );
}

/** Koordinatorlar reytingi — HR + koordinatorlar (faqat reyting) */
export function canViewCoordinatorRanking(role?: string | null): boolean {
  return canViewChecklistStatus(role) || role === "koordinator" || isRegionalManager(role);
}

/** Excel eksport — barcha tashriflar: admin, direktor, HR rahbariyat, auditor, rekruter */
export function canExportChecklistStatus(role?: string | null): boolean {
  return (
    role === "admin" ||
    isDirectorRole(role) ||
    role === "hr_direktor" ||
    role === "hr_menejer" ||
    role === "hr" ||
    role === "hr_auditor" ||
    role === "hr_kadr_rahbar" ||
    role === "recruiter"
  );
}

/** Ish o‘rni muddatini cho‘zish — HR menejer, HR direktor, direktor */
export function canExtendVacancy(role?: string | null): boolean {
  return (
    role === "admin" ||
    isDirectorRole(role) ||
    role === "hr_direktor" ||
    role === "hr_menejer" ||
    role === "hr"
  );
}

/** O‘quvchi — faqat Kirish kursi; xodim emas */
export const STUDENT_ROLE = "oquvchi";

export function isStudentRole(role?: string | null): boolean {
  return (role ?? "").trim().toLowerCase() === STUDENT_ROLE;
}

/** O‘quvchilar ro‘yxati, qo‘shish/o‘chirish, statistika */
export function canManageStudents(role?: string | null): boolean {
  return canManageSettings(role) || role === "trainer";
}

/** Kirish darslari kontenti (video, slayd, test, yangi dars) */
export function canManageKirishContent(role?: string | null): boolean {
  return canManageOnboardingContent(role) || role === "trainer";
}

/** Kirish o‘quv bo‘limi — stajyor va o‘quvchi (+ admin/asoschi ko‘rishi mumkin) */
export function canAccessKirish(role?: string | null): boolean {
  return role === "stajyor" || isStudentRole(role) || hasFullPlatformAccess(role);
}

/** Darsliklar — o‘quvchi (har lavozimning alohida kursi) */
export function canLearnDarsliklar(role?: string | null): boolean {
  return role === "stajyor" || role === "farmasevt" || role === "mudir";
}

/** Darslik joylash — admin, direktor va trener */
export function canManageDarsliklar(role?: string | null): boolean {
  return canManageSettings(role) || role === "trainer";
}

/** Online taqdimot — farmasevt, mudir, stajyor */
export function canLearnOnlineTaqdimot(role?: string | null): boolean {
  return role === "stajyor" || role === "farmasevt" || role === "mudir";
}

/** Online taqdimot joylash, e’lon va hisobot — admin, asoschi, direktor */
export function canManageOnlineTaqdimot(role?: string | null): boolean {
  return canManageSettings(role);
}

export function isStajyor(role?: string | null): boolean {
  return role === "stajyor";
}

/** Tarmoq Holat (koordinator→stajyor + bo‘limlar) */
export function canViewHolat(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  if (isHrDirektor(r)) return false;
  return (
    canViewLeadershipModules(r) ||
    r === "koordinator" ||
    r === "regional_menejer" ||
    r === "mudir"
  );
}

export function canViewHolatFull(role?: string | null): boolean {
  return canViewLeadershipModules(role);
}

/** Apteka filiali — mudir, farmasevt, stajyor */
export function isPharmacyBranchRole(role?: string | null): boolean {
  return role === "mudir" || role === "farmasevt" || role === "stajyor";
}

/** Qurilma xavfsizligi + Face ID majburiy (dorixona xodimlari). Koordinator cheklist uchun Face majburiy emas. */
export function isPharmacyDeviceStaff(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  return r === "mudir" || r === "farmasevt" || r === "stajyor";
}

/**
 * Ofis xodimi (dorixona/SB/ombor/admin emas) — Face ID bir martalik enroll majburiy.
 * Backend `isOfisStaffEmp` bilan mos.
 */
export function isOfisStaffRole(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  if (!r) return false;
  if (r === "admin" || r === "oquvchi") return false;
  if (isHiddenFromDavomat(r)) return false;
  if (r === "mudir" || r === "farmasevt" || r === "stajyor" || r === "koordinator") return false;
  if (r === "sb" || r === "sb_boshliq") return false;
  if (r === "ombor" || r === "ombor_rahbar") return false;
  return true;
}

/** Face ID ro‘yxatdan o‘tish majburiy: dorixona yoki ofis (resepsion / davomatdan yashirin rollar istisno) */
export function requiresMandatoryFaceEnroll(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  if (r === "resepsion" || isHiddenFromDavomat(r)) return false;
  return isPharmacyDeviceStaff(role) || isOfisStaffRole(role);
}

/** Filial reytingi (cheklist ball) — o‘z filiali */
export function canViewPharmacyReyting(role?: string | null): boolean {
  return isPharmacyBranchRole(role);
}

/** Bog‘lanish (filial telefon / telegram) — mudir, koordinator, admin/asoschi */
export function canAccessBoglanish(role?: string | null): boolean {
  return role === "mudir" || role === "koordinator" || hasFullPlatformAccess(role) || isDirectorRole(role);
}

/** Ish o‘rinlari, nomzod, suhbat, stajirovka — faqat HR oilasi + admin/rekruter/trener */
export const HR_RECRUITMENT_PATHS = [
  "/vacancies",
  "/candidates",
  "/interviews",
  "/internships",
] as const;

export function canSeeHrRecruitment(role?: string | null): boolean {
  return (
    isHrRole(role) ||
    hasFullPlatformAccess(role) ||
    isDirectorRole(role) ||
    role === "recruiter" ||
    role === "trainer"
  );
}

export function isHrRecruitmentPath(pathname: string): boolean {
  return HR_RECRUITMENT_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

export const HR_ROLE_LABELS: Record<string, string> = {
  hr: "HR",
  hr_direktor: "HR Direktor",
  hr_auditor: "HR Auditor",
  hr_menejer: "HR Menejer",
  hr_kadr_rahbar: "HR kadr b/m",
};

/** Foydalanuvchi rollari — Farmasevt va Stajyor alohida */
export const USER_ROLE_LABELS: Record<string, string> = {
  admin: "",
  ...HR_ROLE_LABELS,
  resepsion: "Qabulxona",
  recruiter: "Rekruter",
  trainer: "Trener",
  director: "Direktor",
  asoschi: "Asoschi",
  mudir: "Mudir",
  koordinator: "Koordinator",
  regional_menejer: "Regional menejer",
  it: "AyTi mutaxassisi",
  it_rahbar: "AyTi bo‘lim boshlig‘i",
  it_dasturchi: "Dasturchi",
  it_tarmoq: "Tarmoq administratori",
  qurulish_rahbar: "Qurulish bo‘lim boshlig‘i",
  qurulish: "Qurulish xodimi",
  ombor: "Omborxona xodimi",
  ombor_rahbar: "Omborxona bo‘lim boshlig‘i",
  sb: "SB operatori",
  sb_boshliq: "SB bo‘limi boshlig‘i",
  farmasevt: "Farmasevt",
  stajyor: "Stajyor",
  oquvchi: "O‘quvchi",
  moliya: "Moliyachi",
  moliya_rahbar: "Moliya bo‘lim boshlig‘i",
  moliya_xodim: "Moliya xodimi",
  taminot_rahbar: "Ta’minot bo‘lim boshlig‘i",
  taminot: "Ta’minot xodimi",
  rivojlantirish_rahbar: "Rivojlantirish bo‘lim boshlig‘i",
  rivojlantirish: "Rivojlantirish xodimi",
  mamuriy_rahbar: "Ma’muriy-xo‘jalik bo‘lim boshlig‘i",
  mamuriy: "Ma’muriy-xo‘jalik xodimi",
  gpp_rahbar: "GPP bo‘lim boshlig‘i",
  gpp: "GPP xodimi",
  oshpaz_rahbar: "Bosh oshpaz",
  oshpaz: "Oshpaz",
  marketing_rahbar: "Marketing bo‘lim boshlig‘i",
  marketing: "Marketing xodimi",
  revizor: "Revizor-yig‘uvchi",
  reviziya_rahbar: "Reviziya bo‘limi rahbari",
  distrib: "Distribyutsiya xodimi",
  distrib_hr: "Distribyutsiya HR",
  distrib_rahbar: "Distribyutsiya rahbari",
  tamojni: "Tamojni sklad xodimi",
  tamojni_rahbar: "Skladlar bosh rahbari",
  kassir: "Kassir",
  yurist: "Yurist",
  komunalniy: "Kommunal",
  farrosh: "Farrosh",
  mexanik: "Mexanik",
  broker: "Broker",
  direktor_yordamchisi: "Direktor yordamchisi",
};

export function userRoleLabel(role?: string | null): string {
  if (!role) return "";
  return USER_ROLE_LABELS[role] || role;
}

/** Smena va filial rotatsiyasi boshqaruvi — faqat HR menejer va Admin */
export function canManageSmenaFilial(role?: string | null): boolean {
  const r = normalizeUserRole(role);
  if (isHrDirektor(r)) return false;
  return hasFullPlatformAccess(r) || isHrRole(r);
}

