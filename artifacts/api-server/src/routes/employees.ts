import { Router, type IRouter } from "express";
import { asc, eq, inArray } from "drizzle-orm";
import ExcelJS from "exceljs";
import {
  db,
  employeesTable,
  departmentsTable,
  usersTable,
  candidatesTable,
  faceProfilesTable,
} from "@workspace/db";
import type { AuthRequest } from "../middlewares/auth";
import { requireAuth } from "../middlewares/auth";
import { syncStaffingAlertForEmployee } from "../lib/staffing-alert";
import { HR_ROLES, isHrManager, canViewEmployees, canViewEmployeesFull, canChangeStaffStatus, isEmployeeDirectoryViewOnly } from "../lib/roles";
import { saveManagerBranchLocation } from "../lib/branch-gps";
import { listDuplicateGroups, dedupeSimilarEmployees, removeDuplicatePair } from "../lib/dedupe-employees";
import {
  isPharmacyStaffRow,
  loadStaffFromUsers,
  loadVacantBranchRows,
  userStatusFromEmployment,
  normalizeUserStatus,
  type StaffRow,
} from "../lib/staff-directory";
import { archiveAndDeleteUser } from "../lib/dismiss-user";
import { formatPersonName } from "../lib/person-name";
import { getActorDepartmentId, isDeptHeadRole, resolveDeptHeadContext } from "../lib/dept-staff";
import {
  ensureTamojniSkladDepartmentId,
  isTamojniDepartmentMember,
  isTamojniRole,
  TAMOJNI_SKLAD_DEPARTMENT_NAME,
} from "../lib/tamojni-sklad";
import { ensureDepartmentByName } from "../lib/role-departments";
import { sortByFullName } from "../lib/latin-name";
import { isSkladlarHead, OMBORXONA_DEPARTMENT_NAME, SKLAD_ROLES } from "../lib/skladlar";
import { displayBranchName } from "../lib/geo-location";
import { scriptIncludes } from "../lib/script-search";

const router: IRouter = Router();

const VALID_EMP_STATUS = new Set([
  "working",
  "new",
  "dismissed",
  "on_leave",
  "need_hire",
  "searching",
  "no_manager",
  "closed",
]);

const BRANCH_STAFF_ROLES = new Set(["pharmacist", "intern", "supervisor"]);

async function pharmacyEditDenied(
  role: string,
  actorUserId: number | undefined,
  target: typeof employeesTable.$inferSelect,
): Promise<string | null> {
  if (role !== "mudir" && role !== "koordinator") return null;
  if (!actorUserId) return "Ruxsat yo‘q";

  const mine = await db
    .select({
      id: employeesTable.id,
      orgRole: employeesTable.orgRole,
      userId: employeesTable.userId,
      reportsToId: employeesTable.reportsToId,
    })
    .from(employeesTable)
    .where(eq(employeesTable.userId, actorUserId));

  if (role === "mudir") {
    const myBranch =
      target.orgRole === "manager" && target.userId === actorUserId
        ? target
        : mine.find((e) => e.orgRole === "manager");
    const ok =
      myBranch &&
      (target.id === myBranch.id ||
        (BRANCH_STAFF_ROLES.has(target.orgRole || "") && target.reportsToId === myBranch.id));
    return ok ? null : "Faqat o‘z filialingizdagi mudir va xodimlarni tahrirlashingiz mumkin";
  }

  const coord = mine.find((e) => e.orgRole === "coordinator") ?? mine[0];
  if (!coord) return "Koordinator kartasi topilmadi";
  if (target.orgRole === "manager" && target.reportsToId === coord.id) return null;
  if (BRANCH_STAFF_ROLES.has(target.orgRole || "") && target.reportsToId != null) {
    const [mgr] = await db
      .select({ id: employeesTable.id, reportsToId: employeesTable.reportsToId })
      .from(employeesTable)
      .where(eq(employeesTable.id, target.reportsToId));
    if (mgr?.reportsToId === coord.id) return null;
  }
  return "Faqat o‘z tarmog‘ingizdagi mudir va xodimlarni tahrirlashingiz mumkin";
}

const ORG_ROLE_UZ: Record<string, string> = {
  coordinator: "Koordinator",
  manager: "Mudir",
  pharmacist: "Farmasevt",
  intern: "Stajyor",
  supervisor: "Nazoratchi",
};

const USER_ROLE_UZ: Record<string, string> = {
  admin: "Admin",
  recruiter: "Rekruter",
  hr: "HR",
  hr_direktor: "HR Direktor",
  hr_kadr_rahbar: "HR kadr b/m",
  hr_auditor: "HR Auditor",
  hr_menejer: "HR Menejer",
  trainer: "Trener",
  director: "Direktor",
  asoschi: "Asoschi",
  mudir: "Mudir",
  koordinator: "Koordinator",
  it: "AyTi mutaxassisi",
  it_rahbar: "AyTi bo‘lim boshlig‘i",
  it_dasturchi: "Dasturchi",
  it_tarmoq: "Tarmoq administratori",
  ombor: "Ombor",
  ombor_rahbar: "Omborxona bo‘lim boshlig‘i",
  sb: "SB operatori",
  sb_boshliq: "SB bo‘limi boshlig‘i",
  farmasevt: "Farmasevt",
  stajyor: "Stajyor",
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
  kassir: "Kassir",
  yurist: "Yurist",
  komunalniy: "Kommunal",
  farrosh: "Farrosh",
  mexanik: "Mexanik",
  broker: "Broker",
  direktor_yordamchisi: "Direktor yordamchisi",
};

const STATUS_UZ: Record<string, string> = {
  working: "Ishlayapti",
  new: "Yangi",
  dismissed: "Bo‘shatilgan",
  on_leave: "Ta’tilda",
  need_hire: "Yollash kerak",
  searching: "Qidiruvda",
  no_manager: "Mudir yo‘q",
  closed: "Yopilgan",
};

const SHIFT_UZ: Record<string, string> = {
  one: "1 smena",
  two: "2 smena",
  custom: "Maxsus",
};

function staffRoleLabelForExcel(e: {
  userRole?: string | null;
  orgRole?: string | null;
}): string {
  if (e.userRole && USER_ROLE_UZ[e.userRole]) return USER_ROLE_UZ[e.userRole];
  if (e.userRole) return e.userRole;
  if (e.orgRole && ORG_ROLE_UZ[e.orgRole]) return ORG_ROLE_UZ[e.orgRole];
  return e.orgRole || "—";
}

function formatPhoneForExcel(raw: string | null | undefined): string {
  const p = String(raw || "").trim();
  return p || "—";
}

function formatHiredForExcel(raw: string | null | undefined): string {
  const s = String(raw || "").trim();
  if (!s) return "—";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return `${m[3]}.${m[2]}.${m[1]}`;
  return s;
}

type EmpRow = StaffRow;

type EmpEnriched = EmpRow & {
  departmentName: string | null;
  mentorName: string | null;
};

const EMP_LIST_SELECT = {
  id: employeesTable.id,
  fullName: employeesTable.fullName,
  position: employeesTable.position,
  departmentId: employeesTable.departmentId,
  mentorId: employeesTable.mentorId,
  hiredAt: employeesTable.hiredAt,
  candidateId: employeesTable.candidateId,
  orgRole: employeesTable.orgRole,
  reportsToId: employeesTable.reportsToId,
  location: employeesTable.location,
  latitude: employeesTable.latitude,
  longitude: employeesTable.longitude,
  shiftType: employeesTable.shiftType,
  shiftLabel: employeesTable.shiftLabel,
  employmentStatus: employeesTable.employmentStatus,
  userId: employeesTable.userId,
  photoUrl: employeesTable.photoUrl,
  createdAt: employeesTable.createdAt,
  updatedAt: employeesTable.updatedAt,
};

const EMP_CORE_SELECT = {
  id: employeesTable.id,
  fullName: employeesTable.fullName,
  position: employeesTable.position,
  departmentId: employeesTable.departmentId,
  mentorId: employeesTable.mentorId,
  hiredAt: employeesTable.hiredAt,
  candidateId: employeesTable.candidateId,
  createdAt: employeesTable.createdAt,
  updatedAt: employeesTable.updatedAt,
};

/** Bo‘lim boshlig‘i scope. Distribyutsiya HR/rahbar — Tamojni skladni ham ko‘radi. */
async function scopeDeptHeadStaff(
  enriched: EmpEnriched[],
  userId: number,
  role: string,
): Promise<EmpEnriched[]> {
  const ctx = await resolveDeptHeadContext(userId, role);
  const actorDeptId = ctx?.departmentId ?? (await getActorDepartmentId(userId));
  const deptNameNorm = (ctx?.departmentName || "")
    .trim()
    .toLocaleLowerCase("uz")
    .replace(/[\u2018\u2019\u02BB\u02BC'\u0060\u00B4']/g, "'");
  const allowedRoles = new Set(ctx?.creatableRoles ?? []);
  allowedRoles.add(role);

  const isDistribHead =
    role === "distrib_hr" ||
    role === "distrib_rahbar" ||
    deptNameNorm === "distribyutsiya";

  let tamojniDeptId: number | null = null;
  if (isDistribHead) {
    tamojniDeptId = await ensureTamojniSkladDepartmentId();
    allowedRoles.add("tamojni");
    allowedRoles.add("tamojni_rahbar");
  }

  let omborxonaDeptId: number | null = null;
  if (isSkladlarHead(role)) {
    omborxonaDeptId = await ensureDepartmentByName(OMBORXONA_DEPARTMENT_NAME).catch(() => null);
    for (const r of SKLAD_ROLES) allowedRoles.add(r);
  }

  const tamojniNameNorm = TAMOJNI_SKLAD_DEPARTMENT_NAME.toLocaleLowerCase("uz");

  return enriched.filter((e) => {
    if (actorDeptId && e.departmentId === actorDeptId) return true;
    if (tamojniDeptId != null && e.departmentId === tamojniDeptId) return true;
    if (omborxonaDeptId != null && e.departmentId === omborxonaDeptId) return true;
    const eName = (e.departmentName || "")
      .trim()
      .toLocaleLowerCase("uz")
      .replace(/[\u2018\u2019\u02BB\u02BC'\u0060\u00B4']/g, "'");
    if (deptNameNorm && eName && eName === deptNameNorm) return true;
    if (isDistribHead && eName && eName === tamojniNameNorm) return true;
    if (isDistribHead && isTamojniRole(e.userRole)) return true;
    if (e.userRole && allowedRoles.has(e.userRole)) return true;
    return false;
  });
}

async function enrichMany(rows: EmpRow[]): Promise<EmpEnriched[]> {
  if (!rows.length) return [];
  const deptIds = [...new Set(rows.map((r) => r.departmentId).filter((id): id is number => id != null))];
  const mentorIds = [...new Set(rows.map((r) => r.mentorId).filter((id): id is number => id != null))];

  const [depts, mentors] = await Promise.all([
    deptIds.length
      ? db
          .select({ id: departmentsTable.id, name: departmentsTable.name })
          .from(departmentsTable)
          .where(inArray(departmentsTable.id, deptIds))
      : Promise.resolve([] as { id: number; name: string }[]),
    mentorIds.length
      ? db
          .select({ id: usersTable.id, fullName: usersTable.fullName })
          .from(usersTable)
          .where(inArray(usersTable.id, mentorIds))
      : Promise.resolve([] as { id: number; fullName: string }[]),
  ]);

  const deptMap = new Map(depts.map((d) => [d.id, d.name]));
  const mentorMap = new Map(mentors.map((m) => [m.id, m.fullName]));

  return rows.map((r) => ({
    ...r,
    departmentName: deptMap.get(r.departmentId) ?? null,
    mentorName: r.mentorId != null ? mentorMap.get(r.mentorId) ?? null : null,
  }));
}

async function hydrateEmployeeRow(row: EmpRow): Promise<EmpRow> {
  if (!row.userId) return row;
  const [user] = await db
    .select({
      fullName: usersTable.fullName,
      phone: usersTable.phone,
      login: usersTable.login,
      status: usersTable.status,
      role: usersTable.role,
    })
    .from(usersTable)
    .where(eq(usersTable.id, row.userId))
    .limit(1);
  const [face] = await db
    .select({ photoUrl: faceProfilesTable.photoUrl })
    .from(faceProfilesTable)
    .where(eq(faceProfilesTable.userId, row.userId))
    .limit(1);
  return {
    ...row,
    fullName: formatPersonName(user?.fullName?.trim() || row.fullName),
    phone: user?.phone ?? row.phone,
    login: user?.login ?? row.login,
    userStatus: normalizeUserStatus(user?.status ?? row.userStatus),
    userRole: user?.role ?? row.userRole,
    photoUrl: face?.photoUrl?.trim()
      ? `/api/staff/${row.userId}/avatar`
      : row.photoUrl,
  };
}

async function enrichEmployee(r: EmpRow | typeof employeesTable.$inferSelect) {
  const hydrated = await hydrateEmployeeRow(r as EmpRow);
  const [enriched] = await enrichMany([hydrated]);
  return enriched;
}

function isMudirFarmasevtStajyor(e: {
  userRole?: string | null;
  orgRole?: string | null;
  position?: string | null;
}): boolean {
  return (
    matchesStaffRoleFilter(e, "mudir") ||
    matchesStaffRoleFilter(e, "farmasevt") ||
    matchesStaffRoleFilter(e, "stajyor")
  );
}

type ExportLinkRow = {
  id: number;
  fullName: string;
  orgRole: string | null;
  userRole: string | null;
  reportsToId: number | null;
  location: string | null;
};

async function loadExportLinkMap(seed: EmpEnriched[]): Promise<Map<number, ExportLinkRow>> {
  const map = new Map<number, ExportLinkRow>();
  for (const e of seed) {
    map.set(e.id, {
      id: e.id,
      fullName: e.fullName,
      orgRole: e.orgRole ?? null,
      userRole: e.userRole ?? null,
      reportsToId: e.reportsToId ?? null,
      location: e.location ?? null,
    });
  }

  let pending = [...new Set(seed.map((e) => e.reportsToId).filter((id): id is number => id != null && !map.has(id)))];
  for (let hop = 0; hop < 3 && pending.length; hop++) {
    const rows = await db
      .select({
        id: employeesTable.id,
        fullName: employeesTable.fullName,
        orgRole: employeesTable.orgRole,
        reportsToId: employeesTable.reportsToId,
        location: employeesTable.location,
        userId: employeesTable.userId,
      })
      .from(employeesTable)
      .where(inArray(employeesTable.id, pending));

    const userIds = [...new Set(rows.map((r) => r.userId).filter((id): id is number => id != null))];
    const roleByUser = new Map<number, string>();
    if (userIds.length) {
      const users = await db
        .select({ id: usersTable.id, role: usersTable.role })
        .from(usersTable)
        .where(inArray(usersTable.id, userIds));
      for (const u of users) roleByUser.set(u.id, u.role);
    }

    const next: number[] = [];
    for (const r of rows) {
      const link: ExportLinkRow = {
        id: r.id,
        fullName: formatPersonName(r.fullName) || r.fullName,
        orgRole: r.orgRole,
        userRole: r.userId != null ? roleByUser.get(r.userId) ?? null : null,
        reportsToId: r.reportsToId,
        location: r.location,
      };
      map.set(r.id, link);
      if (r.reportsToId != null && !map.has(r.reportsToId)) next.push(r.reportsToId);
    }
    pending = [...new Set(next)];
  }

  return map;
}

function excelPlaceName(e: EmpEnriched, links: Map<number, ExportLinkRow>): string {
  if (!isPharmacyStaffRow(e)) return "Asosiy ofis";

  const own = displayBranchName(e.location).trim();
  if (own) return own;

  // Farmasevt / stajyor — mudir filialidan
  let cursor = e.reportsToId != null ? links.get(e.reportsToId) : undefined;
  for (let i = 0; i < 3 && cursor; i++) {
    const loc = displayBranchName(cursor.location).trim();
    if (loc) return loc;
    cursor = cursor.reportsToId != null ? links.get(cursor.reportsToId) : undefined;
  }
  return "—";
}

function excelCoordinatorName(e: EmpEnriched, links: Map<number, ExportLinkRow>): string {
  if (!isMudirFarmasevtStajyor(e)) return "—";

  let cursor = e.reportsToId != null ? links.get(e.reportsToId) : undefined;
  for (let i = 0; i < 4 && cursor; i++) {
    const ur = String(cursor.userRole || "").toLowerCase();
    const org = String(cursor.orgRole || "").toLowerCase();
    if (ur === "koordinator" || org === "coordinator") {
      return formatPersonName(cursor.fullName) || cursor.fullName || "—";
    }
    cursor = cursor.reportsToId != null ? links.get(cursor.reportsToId) : undefined;
  }
  return "—";
}

function matchesStaffRoleFilter(
  e: {
    userRole?: string | null;
    orgRole?: string | null;
    position?: string | null;
  },
  roleKey?: string,
): boolean {
  if (!roleKey || roleKey === "all") return true;
  const ur = String(e.userRole || "").toLowerCase().trim();
  const org = String(e.orgRole || "").toLowerCase().trim();
  const pos = String(e.position || "").toLowerCase().trim();
  const key = roleKey.toLowerCase().trim();
  if (key === "mudir") {
    return ur === "mudir" || org === "manager" || /filial\s*mudir/.test(pos) || pos === "mudir";
  }
  if (key === "farmasevt") {
    return ur === "farmasevt" || org === "pharmacist" || pos.includes("farmasevt");
  }
  if (key === "stajyor" || key === "stajor") {
    return ur === "stajyor" || ur === "stajor" || org === "intern" || pos.includes("stajyor");
  }
  if (key === "koordinator") {
    return ur === "koordinator" || org === "coordinator" || pos.includes("koordinator");
  }
  return ur === key || org === key || pos === key;
}

function isPharmacyRoleKey(roleKey?: string): boolean {
  const key = String(roleKey || "").toLowerCase().trim();
  return key === "mudir" || key === "farmasevt" || key === "stajyor" || key === "stajor" || key === "koordinator";
}

function scopeEmployees(
  rows: EmpRow[],
  role: string,
  userId: number | undefined,
  filters: { departmentId?: string; mentorId?: string; search?: string },
): EmpRow[] {
  let filtered = rows.filter((r) => {
    if (filters.departmentId && r.departmentId !== parseInt(filters.departmentId, 10)) return false;
    if (filters.mentorId && r.mentorId !== parseInt(filters.mentorId, 10)) return false;
    if (
      filters.search &&
      !scriptIncludes(
        [r.fullName, r.position, r.location, r.phone, r.login].filter(Boolean).join(" "),
        filters.search,
      )
    ) {
      return false;
    }
    return true;
  });

  if (role === "mudir" && userId) {
    const myBranch = filtered.find((e) => e.orgRole === "manager" && e.userId === userId);
    if (!myBranch) return [];
    filtered = filtered.filter(
      (e) =>
        e.id === myBranch.id ||
        ((e.orgRole === "pharmacist" || e.orgRole === "intern" || e.orgRole === "supervisor") &&
          e.reportsToId === myBranch.id) ||
        (e.orgRole === "coordinator" &&
          myBranch.reportsToId != null &&
          e.id === myBranch.reportsToId),
    );
  } else if (role === "koordinator" && userId) {
    const myCoord = filtered.find((e) => e.orgRole === "coordinator" && e.userId === userId);
    if (!myCoord) return [];
    const myManagerIds = new Set(
      filtered.filter((e) => e.orgRole === "manager" && e.reportsToId === myCoord.id).map((e) => e.id),
    );
    filtered = filtered.filter(
      (e) =>
        e.id === myCoord.id ||
        myManagerIds.has(e.id) ||
        ((e.orgRole === "pharmacist" || e.orgRole === "intern" || e.orgRole === "supervisor") &&
          e.reportsToId != null &&
          myManagerIds.has(e.reportsToId)),
    );
  }

  return filtered;
}

async function scopeRegionalPharmacyEmployees(
  rows: EmpRow[],
  userId: number,
): Promise<EmpRow[]> {
  const { employeeIdsForRegionalManager } = await import("../lib/pharmacy-region-scope");
  const allowed = await employeeIdsForRegionalManager(userId);
  if (!allowed.size) return [];
  return rows.filter((e) => allowed.has(e.id));
}

router.get("/employees", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    const role = req.userRole ?? "";
    const { departmentId, mentorId, search, group, workplace, role: roleFilter, status } =
      req.query as Record<string, string>;
    const pharmacyNetworkRole =
      role === "mudir" ||
      role === "koordinator" ||
      role === "regional_menejer" ||
      role === "farmasevt" ||
      role === "stajyor";
    // Ofis katalogi yoki apteka tarmog‘i (mudir/koordinator/regional)
    if (!canViewEmployees(role) && !pharmacyNetworkRole) {
      res.status(403).json({ error: "Xodimlar ro‘yxatini ko‘rish ruxsati yo‘q" });
      return;
    }
    const userId = req.userId;
    const staffGroup = group === "other" ? "other" : "active";
    const deptHeadScoped = isDeptHeadRole(role) && !!userId && !canViewEmployeesFull(role);
    const fullAccess = canViewEmployeesFull(role);
    // Default ofis; dorixona/all — to‘liq ruxsat; apteka rollari — doim dorixona
    let workplaceMode: "ofis" | "dorixona" | "all" = "ofis";
    if (pharmacyNetworkRole) {
      workplaceMode = "dorixona";
    } else if (isPharmacyRoleKey(roleFilter)) {
      workplaceMode = "all";
    } else if (fullAccess && !deptHeadScoped) {
      if (workplace === "dorixona" || workplace === "all") workplaceMode = workplace;
      else workplaceMode = "ofis";
    }

    let rows = await loadStaffFromUsers(staffGroup);
    const wantVacantBranches =
      String(req.query.includeVacantBranches || "") === "1" &&
      staffGroup === "active" &&
      workplaceMode !== "ofis" &&
      !deptHeadScoped &&
      (role === "koordinator" || role === "regional_menejer" || fullAccess);
    if (wantVacantBranches) {
      const known = new Set(rows.map((r) => r.id));
      rows = [...rows, ...(await loadVacantBranchRows()).filter((r) => !known.has(r.id))];
    }
    // Bo‘lim boshlig‘i uchun query departmentId qo‘llanmaydi — server o‘zi scope qiladi
    let filtered = scopeEmployees(rows, role, userId, {
      departmentId: deptHeadScoped ? undefined : departmentId,
      mentorId,
      search,
    });
    if (role === "regional_menejer" && userId) {
      filtered = await scopeRegionalPharmacyEmployees(filtered, userId);
    }

    if (workplaceMode === "ofis") {
      filtered = filtered.filter((e) => !isPharmacyStaffRow(e));
    } else if (workplaceMode === "dorixona") {
      filtered = filtered.filter((e) => isPharmacyStaffRow(e));
    }
    // workplaceMode === "all" — filtr yo‘q

    if (roleFilter && roleFilter !== "all") {
      filtered = filtered.filter((e) => matchesStaffRoleFilter(e, roleFilter));
    }
    if (status && status !== "all") {
      filtered = filtered.filter((e) => (e.employmentStatus || "working") === status);
    }
    // Bo‘lim boshliqlari — faqat o‘z bo‘limi (id yoki nom bo‘yicha) + o‘zi yaratgan rollar
    // Distribyutsiya HR/rahbar — Tamojni sklad xodimlarini ham ko‘radi
    if (deptHeadScoped) {
      const enriched = await enrichMany(filtered);
      res.json(sortByFullName(await scopeDeptHeadStaff(enriched, userId!, role)));
      return;
    }
    const enriched = await enrichMany(filtered);
    if (role === "tamojni") {
      const tamojniDeptId = await ensureTamojniSkladDepartmentId();
      res.json(sortByFullName(enriched.filter((e) => isTamojniDepartmentMember(e, tamojniDeptId))));
      return;
    }
    res.json(sortByFullName(enriched));
  } catch (err) {
    console.error("GET /employees error:", err);
    res.status(503).json({ error: "Xodimlar ro‘yxati yuklanmadi — birozdan keyin qayta urinib ko‘ring" });
  }
});

/** Xodimlar to‘liq ro‘yxati — Excel */
router.get("/employees/export", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
  if (!canViewEmployees(req.userRole)) {
    res.status(403).json({ error: "Ruxsat yo‘q" });
    return;
  }
  const role = req.userRole ?? "";
  const userId = req.userId;
  const { departmentId, mentorId, search, group, workplace, role: roleFilter, status } =
    req.query as Record<string, string>;
  const staffGroup = group === "other" ? "other" : "active";
  const deptHeadScoped = isDeptHeadRole(role) && !!userId && !canViewEmployeesFull(role);
  const fullAccess = canViewEmployeesFull(role);
  let workplaceMode: "ofis" | "dorixona" | "all" = "ofis";
  if (isPharmacyRoleKey(roleFilter)) {
    workplaceMode = "all";
  } else if (fullAccess && !deptHeadScoped) {
    if (workplace === "dorixona" || workplace === "all") workplaceMode = workplace;
    else workplaceMode = "ofis";
  }

  const rows = await loadStaffFromUsers(staffGroup);
  let filtered = scopeEmployees(rows, role, userId, {
    departmentId: deptHeadScoped ? undefined : departmentId,
    mentorId,
    search,
  });
  if (workplaceMode === "ofis") {
    filtered = filtered.filter((e) => !isPharmacyStaffRow(e));
  } else if (workplaceMode === "dorixona") {
    filtered = filtered.filter((e) => isPharmacyStaffRow(e));
  }

  if (roleFilter && roleFilter !== "all") {
    filtered = filtered.filter((e) => matchesStaffRoleFilter(e, roleFilter));
  }
  if (status && status !== "all") {
    filtered = filtered.filter((e) => (e.employmentStatus || "working") === status);
  }

  let enriched = await enrichMany(filtered);
  if (deptHeadScoped && userId) {
    enriched = await scopeDeptHeadStaff(enriched, userId, role);
  }
  if (role === "tamojni") {
    const tamojniDeptId = await ensureTamojniSkladDepartmentId();
    enriched = enriched.filter((e) => isTamojniDepartmentMember(e, tamojniDeptId));
  }

  const userIds = [...new Set(enriched.map((e) => e.userId).filter((id): id is number => id != null))];
  const userMap = new Map<number, { phone: string | null; login: string }>();
  if (userIds.length) {
    const users = await db
      .select({ id: usersTable.id, phone: usersTable.phone, login: usersTable.login })
      .from(usersTable)
      .where(inArray(usersTable.id, userIds));
    for (const u of users) {
      userMap.set(u.id, { phone: u.phone, login: u.login });
    }
  }

  enriched.sort((a, b) =>
    String(a.fullName || "").localeCompare(String(b.fullName || ""), "uz", {
      sensitivity: "base",
    }),
  );

  const linkMap = await loadExportLinkMap(enriched);

  type ExportRow = {
    n: number;
    fullName: string;
    position: string;
    role: string;
    department: string;
    status: string;
    shift: string;
    hiredAt: string;
    phone: string;
    place: string;
    coordinator: string;
  };

  const exportRows: ExportRow[] = enriched.map((e, idx) => {
    const linked = e.userId != null ? userMap.get(e.userId) : undefined;
    const shift =
      e.shiftType === "custom" && e.shiftLabel
        ? e.shiftLabel
        : SHIFT_UZ[e.shiftType || ""] || e.shiftType || "—";
    return {
      n: idx + 1,
      fullName: formatPersonName(e.fullName) || e.fullName || "—",
      position: e.position || "—",
      role: staffRoleLabelForExcel(e),
      department: e.departmentName || "—",
      status: STATUS_UZ[e.employmentStatus || ""] || e.employmentStatus || "—",
      shift,
      hiredAt: formatHiredForExcel(e.hiredAt),
      phone: formatPhoneForExcel(e.phone || linked?.phone),
      place: excelPlaceName(e, linkMap),
      coordinator: excelCoordinatorName(e, linkMap),
    };
  });

  const stamp = new Date().toISOString().slice(0, 10);
  const filterMeta = {
    group: staffGroup,
    workplace: workplaceMode,
    role: roleFilter || "all",
    status: status || "all",
    search: search || "",
  };

  if (String(req.query.format || "").toLowerCase() === "json") {
    res.setHeader("Cache-Control", "no-store");
    res.json({
      title: "VAKSINA MED — Xodimlar ro‘yxati",
      generatedAt: new Date().toISOString(),
      stamp,
      total: exportRows.length,
      filters: filterMeta,
      headers: [
        "№",
        "F.I.Sh.",
        "Lavozim",
        "Rol",
        "Bo‘lim",
        "Holat",
        "Smena",
        "Ishga olingan",
        "Telefon",
        "Joy / filial",
        "Koordinator",
      ],
      rows: exportRows,
    });
    return;
  }

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "VAKSINA MED HR";
  workbook.created = new Date();

  const colCount = 11;
  const lastCol = "K";
  const sheet = workbook.addWorksheet("Xodimlar", {
    views: [{ state: "frozen", ySplit: 2, xSplit: 2 }],
    properties: { defaultRowHeight: 22 },
  });

  sheet.mergeCells(`A1:${lastCol}1`);
  const title = sheet.getCell("A1");
  title.value = "VAKSINA MED — Xodimlar ro‘yxati";
  title.font = { name: "Calibri", size: 15, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B3A5C" } };
  title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  sheet.getRow(1).height = 34;

  const headers = [
    "№",
    "F.I.Sh.",
    "Lavozim",
    "Rol",
    "Bo‘lim",
    "Holat",
    "Smena",
    "Ishga olingan",
    "Telefon",
    "Joy / filial",
    "Koordinator",
  ];
  const headerRow = sheet.getRow(2);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: i === 9 ? "FF0F766E" : i === 10 ? "FF7C3AED" : "FF1A5F8A",
      },
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF0B3A5C" } },
      left: { style: "thin", color: { argb: "FF0B3A5C" } },
      bottom: { style: "thin", color: { argb: "FF0B3A5C" } },
      right: { style: "thin", color: { argb: "FF0B3A5C" } },
    };
  });
  headerRow.height = 26;

  sheet.columns = [
    { key: "n", width: 5 },
    { key: "fullName", width: 30 },
    { key: "position", width: 20 },
    { key: "role", width: 18 },
    { key: "department", width: 18 },
    { key: "status", width: 14 },
    { key: "shift", width: 12 },
    { key: "hiredAt", width: 14 },
    { key: "phone", width: 16 },
    { key: "place", width: 42 },
    { key: "coordinator", width: 28 },
  ];

  exportRows.forEach((rowData, idx) => {
    const row = sheet.addRow(rowData);
    const zebra = idx % 2 === 0 ? "FFF7FAFC" : "FFFFFFFF";
    const place = rowData.place;
    row.eachCell((cell, colNumber) => {
      const isPhone = colNumber === 9;
      const isPlace = colNumber === 10;
      const isCoord = colNumber === 11;
      cell.font = {
        name: "Calibri",
        size: 11,
        bold: colNumber === 2 || isPhone || isPlace,
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: isPhone ? "FFECFDF5" : isPlace ? "FFEFF6FF" : isCoord ? "FFF5F3FF" : zebra,
        },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal:
          colNumber === 1 || colNumber === 6 || colNumber === 7 || colNumber === 8
            ? "center"
            : "left",
        wrapText: isPlace,
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
      if (isPhone) {
        cell.numFmt = "@";
        cell.value = rowData.phone;
      }
    });
    row.height = place.length > 36 ? 32 : 22;
  });

  const dataEnd = 2 + exportRows.length;
  if (exportRows.length > 0) {
    sheet.autoFilter = { from: { row: 2, column: 1 }, to: { row: dataEnd, column: colCount } };
  }

  const footerRow = sheet.addRow([]);
  sheet.mergeCells(`A${footerRow.number}:${lastCol}${footerRow.number}`);
  const footer = sheet.getCell(`A${footerRow.number}`);
  footer.value = `Jami: ${exportRows.length} ta xodim · Yuklab olingan: ${new Date().toLocaleString("uz-UZ")} · Ofis = Asosiy ofis · Filial nomi bazadagidek · Mudir/Farmasevt/Stajyor — koordinator`;
  footer.font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF64748B" } };
  footer.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  sheet.getRow(footerRow.number).height = 22;

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader("Content-Disposition", `attachment; filename="xodimlar_${stamp}.xlsx"`);
  res.setHeader("Cache-Control", "no-store");
  res.send(buffer);
  } catch (err) {
    console.error("GET /employees/export error:", err);
    res.status(503).json({ error: "Excel yuklanmadi — birozdan keyin qayta urinib ko‘ring" });
  }
});

router.get("/employees/duplicates", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!isHrManager(req.userRole)) {
    res.status(403).json({ error: "Ruxsat yo‘q" });
    return;
  }
  try {
    const groups = await listDuplicateGroups();
    res.json({
      groups,
      groupCount: groups.length,
      extraCount: groups.reduce((n, g) => n + Math.max(0, g.members.length - 1), 0),
    });
  } catch (err) {
    console.error("GET /employees/duplicates error:", err);
    res.status(500).json({ error: "Dublikatlar yuklanmadi" });
  }
});

router.post("/employees/cleanup-duplicates", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!isHrManager(req.userRole)) {
    res.status(403).json({ error: "Ruxsat yo‘q" });
    return;
  }
  try {
    const keepId = Number(req.body?.keepId);
    const dropId = Number(req.body?.dropId);
    if (Number.isFinite(keepId) && Number.isFinite(dropId) && keepId > 0 && dropId > 0) {
      const removed = await removeDuplicatePair(keepId, dropId);
      res.json({ ok: true, groups: 1, kept: 1, removedCount: 1, removed: [removed] });
      return;
    }
    const result = await dedupeSimilarEmployees();
    res.json({
      ok: true,
      groups: result.groups,
      kept: result.kept,
      removedCount: result.removed.length,
      removed: result.removed,
    });
  } catch (err) {
    console.error("POST /employees/cleanup-duplicates error:", err);
    res.status(500).json({ error: (err as Error).message || "Dublikatlarni tozalashda xatolik" });
  }
});

router.post("/employees", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (isEmployeeDirectoryViewOnly(req.userRole)) {
    res.status(403).json({ error: "Xodim qo‘shish ruxsati yo‘q — faqat ko‘rish" });
    return;
  }
  const {
    fullName,
    position,
    departmentId,
    mentorId,
    hiredAt,
    candidateId,
    orgRole,
    reportsToId,
    location,
    shiftType,
    shiftLabel,
    photoUrl,
    employmentStatus,
    userId,
  } = req.body ?? {};

  if (!fullName || !position || !departmentId || !hiredAt) {
    res.status(400).json({ error: "Majburiy maydonlar to'ldirilmagan" });
    return;
  }

  const status =
    employmentStatus && VALID_EMP_STATUS.has(employmentStatus) ? employmentStatus : "working";

  const normalizedName = formatPersonName(String(fullName));

  const [created] = await db
    .insert(employeesTable)
    .values({
      fullName: normalizedName,
      position,
      departmentId: parseInt(departmentId, 10),
      mentorId: mentorId ? parseInt(mentorId, 10) : null,
      hiredAt,
      candidateId: candidateId ? parseInt(candidateId, 10) : null,
      orgRole: orgRole ?? null,
      reportsToId: reportsToId ? parseInt(reportsToId, 10) : null,
      location: location ?? null,
      shiftType: shiftType ?? "one",
      shiftLabel: shiftLabel ?? null,
      photoUrl: photoUrl ?? null,
      employmentStatus: status,
      userId: userId ? parseInt(String(userId), 10) : null,
      createdById: req.userId ?? null,
    })
    .returning();

  if (candidateId) {
    await db
      .update(candidatesTable)
      .set({ stage: "internship", status: "active" })
      .where(eq(candidatesTable.id, parseInt(candidateId, 10)));
  }

  res.status(201).json(await enrichEmployee(created));
});

router.get("/employees/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [row] = await db.select().from(employeesTable).where(eq(employeesTable.id, id));
  if (!row) {
    res.status(404).json({ error: "Topilmadi" });
    return;
  }
  res.json(await enrichEmployee(row));
});

router.patch("/employees/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [before] = await db.select().from(employeesTable).where(eq(employeesTable.id, id));
  if (!before) {
    res.status(404).json({ error: "Topilmadi" });
    return;
  }

  const role = req.userRole ?? "";
  if (isEmployeeDirectoryViewOnly(role)) {
    res.status(403).json({ error: "Xodimlarni tahrirlash ruxsati yo‘q — faqat ko‘rish" });
    return;
  }

  const coordinates = String(req.body?.coordinates || "").trim();
  if (coordinates && req.userId) {
    const gps = await saveManagerBranchLocation({
      actorRole: req.userRole ?? "",
      actorUserId: req.userId,
      employeeId: id,
      coordinates,
    });
    if (!gps.ok) {
      res.status(gps.status).json({ error: gps.error });
      return;
    }
    const [row] = await db.select().from(employeesTable).where(eq(employeesTable.id, id));
    res.json(await enrichEmployee(row ?? before));
    return;
  }

  const canEditShift = [
    ...HR_ROLES,
    "director", "asoschi",
    "admin",
    "mudir",
    "koordinator",
    "department_head",
  ].includes(role);
  const canEditStatus = canChangeStaffStatus(role);
  const canEditIdentity = canEditStatus;

  const scopeErr = await pharmacyEditDenied(role, req.userId, before);
  if (scopeErr) {
    res.status(403).json({ error: scopeErr });
    return;
  }

  if (canEditIdentity) {
    const fn = String(req.body.firstName ?? "").trim();
    const ln = String(req.body.lastName ?? "").trim();
    if (req.body.fullName === undefined && (fn || ln)) {
      req.body.fullName = `${fn} ${ln}`.replace(/\s+/g, " ").trim();
    }
  }

  const allowed = [
    "fullName",
    "position",
    "departmentId",
    "mentorId",
    "orgRole",
    "reportsToId",
    "location",
    "latitude",
    "longitude",
    "shiftType",
    "shiftLabel",
    "photoUrl",
    "employmentStatus",
    "userId",
  ];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (req.body[key] === undefined) continue;
    if (key === "fullName" && !canEditIdentity) continue;
    if ((key === "shiftType" || key === "shiftLabel") && !canEditShift) continue;
    if (key === "employmentStatus") {
      if (!canEditStatus) continue;
      if (!VALID_EMP_STATUS.has(req.body[key])) {
        res.status(400).json({ error: "Noto‘g‘ri xodim holati" });
        return;
      }
      if (req.body[key] === "no_manager") {
        if (!canChangeStaffStatus(role)) {
          res.status(403).json({ error: "Mudir yo‘q holatini faqat admin yoki direktor belgilaydi" });
          return;
        }
        if (before.orgRole !== "manager") {
          res.status(400).json({ error: "Mudir yo‘q faqat mudir kartasiga qo‘yiladi" });
          return;
        }
      }
      if (req.body[key] === "closed") {
        if (!canChangeStaffStatus(role)) {
          res.status(403).json({
            error: "Filialni yopish faqat Admin yoki Direktor uchun",
          });
          return;
        }
        if (before.orgRole !== "manager") {
          res.status(400).json({ error: "Yopilgan holati faqat filial (mudir) kartasiga qo‘yiladi" });
          return;
        }
      }
    }
    if (key === "userId" && !isHrManager(role)) continue;
    if (key === "fullName" && typeof req.body[key] === "string") {
      updates[key] = formatPersonName(String(req.body[key]));
      continue;
    }
    if (key === "shiftType") {
      const raw = String(req.body.shiftType || "").trim().toLowerCase();
      if (raw === "two" || raw === "2" || raw === "2-smena") {
        updates.shiftType = "two";
        updates.shiftLabel = null;
      } else if (raw === "custom") {
        updates.shiftType = "custom";
      } else if (raw === "one" || raw === "1" || raw === "1-smena" || !raw) {
        updates.shiftType = "one";
        updates.shiftLabel = null;
      } else {
        updates.shiftType = raw;
      }
      continue;
    }
    if (key === "shiftLabel") {
      if (updates.shiftType === "one" || updates.shiftType === "two") {
        updates.shiftLabel = null;
        continue;
      }
      const label = String(req.body.shiftLabel ?? "").trim();
      updates.shiftLabel = label || null;
      continue;
    }
    updates[key] = req.body[key];
  }

  const nextPhone =
    canEditIdentity && req.body.phone !== undefined ? String(req.body.phone).trim() : undefined;

  if (!Object.keys(updates).length && nextPhone === undefined) {
    res.status(400).json({ error: "Yangilash uchun maydon yo‘q" });
    return;
  }

  let updated = before;
  if (Object.keys(updates).length) {
    const [row] = await db.update(employeesTable).set(updates).where(eq(employeesTable.id, id)).returning();
    if (!row) {
      res.status(404).json({ error: "Topilmadi" });
      return;
    }
    updated = row;
  }

  if (before.userId && (typeof updates.fullName === "string" || nextPhone !== undefined)) {
    const userPatch: { fullName?: string; phone?: string | null } = {};
    if (typeof updates.fullName === "string" && updates.fullName.trim()) {
      userPatch.fullName = String(updates.fullName).trim();
    }
    if (nextPhone !== undefined) userPatch.phone = nextPhone || null;
    if (Object.keys(userPatch).length) {
      await db.update(usersTable).set(userPatch).where(eq(usersTable.id, before.userId));
    }
  }

  if (typeof updates.employmentStatus === "string") {
    await syncStaffingAlertForEmployee({
      employee: updated,
      previousStatus: before.employmentStatus,
      newStatus: updates.employmentStatus,
      userId: req.userId,
    });
    if (before.userId) {
      const nextUserStatus = userStatusFromEmployment(updates.employmentStatus);
      await db
        .update(usersTable)
        .set({ status: nextUserStatus })
        .where(eq(usersTable.id, before.userId));
      // Bo‘shatildi — darhol Bo‘shatilganlarga (login/parol bekor, boshqa joyda ko‘rinmaydi)
      if (nextUserStatus === "terminated") {
        const payload = await enrichEmployee(updated);
        await archiveAndDeleteUser(before.userId, {
          actorId: req.userId ?? null,
          reason: "Xodimlar bo‘limida «Bo‘shatilgan» qilindi",
        });
        res.json({ ...payload, archived: true });
        return;
      }
    }
  }

  res.json(await enrichEmployee(updated));
  } catch (err) {
    console.error("PATCH /employees/:id error:", err);
    res.status(500).json({
      error: (err as Error)?.message || "Xodimni yangilab bo‘lmadi",
    });
  }
});

export default router;
