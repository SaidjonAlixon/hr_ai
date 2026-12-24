import { Router, type IRouter } from "express";
import { eq, and, asc, desc, ne } from "drizzle-orm";
import { scriptIncludes } from "../lib/script-search";
import { sortByFullName } from "../lib/latin-name";
import ExcelJS from "exceljs";
import { db, usersTable, departmentsTable, employeesTable, dismissedStaffTable } from "@workspace/db";
import type { AuthRequest } from "../middlewares/auth";
import { requireAuth } from "../middlewares/auth";
import { ensureEmployeeForNewUser, removeEmployeesForUser } from "../lib/user-employee-sync";
import { archiveAndDeleteUser, purgeDismissedArchive, purgeUserCompletely, sweepDismissedUsers } from "../lib/dismiss-user";
import { canManageUsers, canDeleteUsers, canChangeStaffStatus, isBoshAdmin, isStudentRole, STUDENT_ROLE } from "../lib/roles";
import { clientIp, createServerSession, writeLoginAudit } from "../lib/device-security";
import { formatPersonName } from "../lib/person-name";
import { resolveDepartmentIdForRole } from "../lib/role-departments";
import { isValidViloyatSlug } from "../lib/viloyat";

const router: IRouter = Router();

const ALLOWED_ROLES = [
  "admin",
  "recruiter",
  "hr",
  "hr_direktor",
  "hr_kadr_rahbar",
  "hr_auditor",
  "hr_menejer",
  "resepsion",
  "trainer",
  "director",
  "asoschi",
  "mudir",
  "koordinator",
  "regional_menejer",
  "it",
  "it_rahbar",
  "it_dasturchi",
  "it_tarmoq",
  "qurulish_rahbar",
  "qurulish",
  "ombor",
  "sb",
  "sb_boshliq",
  "farmasevt",
  "stajyor",
  "moliya",
  "moliya_rahbar",
  "moliya_xodim",
  "taminot_rahbar",
  "taminot",
  "rivojlantirish_rahbar",
  "rivojlantirish",
  "mamuriy_rahbar",
  "mamuriy",
  "gpp_rahbar",
  "gpp",
  "ombor_rahbar",
  "oshpaz_rahbar",
  "oshpaz",
  "marketing_rahbar",
  "marketing",
  "revizor",
  "reviziya_rahbar",
  "distrib",
  "distrib_hr",
  "distrib_rahbar",
  "tamojni",
  "tamojni_rahbar",
  "kassir",
  "yurist",
  "komunalniy",
  "farrosh",
  "mexanik",
  "broker",
  "direktor_yordamchisi",
] as const;

const ALLOWED_STATUSES = ["active", "vacant", "terminated", "on_leave"] as const;

const ROLE_LABEL_UZ: Record<string, string> = {
  admin: "Admin",
  recruiter: "Rekruter",
  hr: "HR",
  hr_direktor: "HR Direktor",
  hr_kadr_rahbar: "HR kadr b/m",
  hr_auditor: "HR Auditor",
  hr_menejer: "HR Menejer",
  resepsion: "Qabulxona",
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
  ombor: "Ombor",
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
  ombor_rahbar: "Omborxona bo‘lim boshlig‘i",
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

const STATUS_UZ: Record<string, string> = {
  active: "Faol",
  inactive: "Bo‘sh",
  vacant: "Bo‘sh",
  terminated: "Tugatilgan",
  on_leave: "Tatilda",
  blocked: "Bo‘sh",
};

function requireUsersAdmin(req: AuthRequest, res: import("express").Response): boolean {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Foydalanuvchilar bo‘limi faqat admin uchun" });
    return false;
  }
  return true;
}

function requireAdminOnly(req: AuthRequest, res: import("express").Response): boolean {
  if (!canDeleteUsers(req.userRole)) {
    res.status(403).json({ error: "Foydalanuvchini faqat admin o‘chira oladi" });
    return false;
  }
  return true;
}

/** Bosh admin akkauntiga faqat uning o‘zi tegadi (kirish, login, tahrir, o‘chirish). */
async function blockedByBoshAdmin(req: AuthRequest, res: import("express").Response, targetId: number): Promise<boolean> {
  if (req.userId === targetId) return false;
  const [target] = await db
    .select({ role: usersTable.role, login: usersTable.login })
    .from(usersTable)
    .where(eq(usersTable.id, targetId))
    .limit(1);
  if (!isBoshAdmin(target)) return false;
  res.status(403).json({ error: "Bosh admin akkauntini o‘zgartirib bo‘lmaydi" });
  return true;
}

function latinSlug(input: string): string {
  const map: Record<string, string> = {
    а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "yo", ж: "j", з: "z",
    и: "i", й: "y", к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r",
    с: "s", т: "t", у: "u", ф: "f", х: "x", ц: "ts", ч: "ch", ш: "sh", щ: "sh",
    ъ: "", ы: "i", ь: "", э: "e", ю: "yu", я: "ya",
    ў: "o", қ: "q", ғ: "g", ҳ: "h",
    "o'": "o", "g'": "g", "oʻ": "o", "gʻ": "g",
  };
  let s = input.trim().toLowerCase();
  s = s.replace(/o['ʻ’`]/g, "o").replace(/g['ʻ’`]/g, "g");
  let out = "";
  for (const ch of s) {
    out += map[ch] ?? ch;
  }
  out = out.replace(/[^a-z0-9]+/g, "").slice(0, 14);
  return out || "user";
}

function randomPassword(len = 8): string {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let pwd = "";
  for (let i = 0; i < len; i++) {
    pwd += chars[Math.floor(Math.random() * chars.length)];
  }
  return pwd;
}

async function uniqueLogin(role: string, fullName: string): Promise<string> {
  const base = `${role}_${latinSlug(fullName)}`;
  let candidate = base;
  for (let i = 0; i < 50; i++) {
    const [existing] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.login, candidate));
    if (!existing) return candidate;
    candidate = `${base}${i + 2}`;
  }
  return `${base}_${Date.now().toString(36).slice(-4)}`;
}

function publicUser(row: {
  id: number;
  fullName: string;
  role: string;
  departmentId: number | null;
  login: string;
  phone: string | null;
  status: string;
  createdAt: Date;
  assignedViloyat?: string | null;
}, departmentName: string | null = null) {
  return {
    id: row.id,
    fullName: row.fullName,
    role: row.role,
    departmentId: row.departmentId,
    departmentName,
    login: row.login,
    phone: row.phone,
    status: row.status,
    assignedViloyat: row.assignedViloyat ?? null,
    createdAt: row.createdAt,
  };
}

router.get("/users", async (req, res): Promise<void> => {
  const { role, departmentId, search } = req.query as Record<string, string>;

  const conditions = [];
  if (role) conditions.push(eq(usersTable.role, role));
  if (departmentId) conditions.push(eq(usersTable.departmentId, parseInt(departmentId, 10)));

  const base = db
    .select({
      id: usersTable.id,
      fullName: usersTable.fullName,
      role: usersTable.role,
      departmentId: usersTable.departmentId,
      departmentName: departmentsTable.name,
      login: usersTable.login,
      phone: usersTable.phone,
      status: usersTable.status,
      assignedViloyat: usersTable.assignedViloyat,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .leftJoin(departmentsTable, eq(usersTable.departmentId, departmentsTable.id));

  const rows = conditions.length
    ? await base.where(and(...conditions))
    : await base;

  // Admin employee qoldiqlari — xodimlar/davomatda ko‘rinmasin
  const adminIds = rows.filter((r) => r.role === "admin").map((r) => r.id);
  if (adminIds.length) {
    await Promise.all(adminIds.map((id) => removeEmployeesForUser(id)));
  }

  // «Tugatilgan» — faqat Bo‘shatilganlarda; qoldiq bo‘lsa fonda ko‘chiriladi
  if (rows.some((r) => r.status === "terminated")) {
    void sweepDismissedUsers().catch(() => 0);
  }
  const visible = sortByFullName(rows.filter((r) => r.status !== "terminated" && !isStudentRole(r.role)));
  res.json(
    search
      ? visible.filter((r) => scriptIncludes([r.fullName, r.login, r.phone, r.departmentName].filter(Boolean).join(" "), search))
      : visible,
  );
});

/** Admin — barcha foydalanuvchilar + login/parol Excel */
router.get("/users/export", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Excel yuklash faqat admin uchun" });
    return;
  }

  const rows = await db
    .select({
      id: usersTable.id,
      fullName: usersTable.fullName,
      role: usersTable.role,
      departmentName: departmentsTable.name,
      login: usersTable.login,
      password: usersTable.password,
      phone: usersTable.phone,
      status: usersTable.status,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .leftJoin(departmentsTable, eq(usersTable.departmentId, departmentsTable.id))
    .where(ne(usersTable.role, STUDENT_ROLE))
    .orderBy(asc(usersTable.fullName));

  const workbook = new ExcelJS.Workbook();
  workbook.creator = "VAKSINA MED HR";
  workbook.created = new Date();

  const sheet = workbook.addWorksheet("Foydalanuvchilar", {
    views: [{ state: "frozen", ySplit: 2, xSplit: 0 }],
    properties: { defaultRowHeight: 22 },
  });

  sheet.mergeCells("A1:I1");
  const title = sheet.getCell("A1");
  title.value = "VAKSINA MED — Foydalanuvchilar ro‘yxati (login va parollar)";
  title.font = { name: "Calibri", size: 16, bold: true, color: { argb: "FFFFFFFF" } };
  title.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF0B3A5C" },
  };
  title.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  sheet.getRow(1).height = 36;

  const headers = [
    "№",
    "F.I.Sh.",
    "Rol",
    "Login",
    "Parol",
    "Telefon",
    "Bo‘lim",
    "Holat",
    "Yaratilgan",
  ];
  const headerRow = sheet.getRow(2);
  headers.forEach((h, i) => {
    const cell = headerRow.getCell(i + 1);
    cell.value = h;
    cell.font = { name: "Calibri", size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF1A5F8A" },
    };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "FF0B3A5C" } },
      left: { style: "thin", color: { argb: "FF0B3A5C" } },
      bottom: { style: "thin", color: { argb: "FF0B3A5C" } },
      right: { style: "thin", color: { argb: "FF0B3A5C" } },
    };
  });
  headerRow.height = 28;

  sheet.columns = [
    { key: "n", width: 6 },
    { key: "fullName", width: 32 },
    { key: "role", width: 18 },
    { key: "login", width: 26 },
    { key: "password", width: 16 },
    { key: "phone", width: 18 },
    { key: "department", width: 22 },
    { key: "status", width: 12 },
    { key: "createdAt", width: 18 },
  ];

  rows.forEach((u, idx) => {
    const row = sheet.addRow({
      n: idx + 1,
      fullName: u.fullName,
      role: ROLE_LABEL_UZ[u.role] || u.role,
      login: u.login,
      password: u.password,
      phone: u.phone || "—",
      department: u.departmentName || "—",
      status: STATUS_UZ[u.status] || u.status,
      createdAt: u.createdAt
        ? new Date(u.createdAt).toLocaleString("uz-UZ", {
            day: "2-digit",
            month: "2-digit",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
          })
        : "—",
    });

    const zebra = idx % 2 === 0 ? "FFF7FAFC" : "FFFFFFFF";
    row.eachCell((cell, colNumber) => {
      cell.font = {
        name: "Calibri",
        size: 11,
        bold: colNumber === 4 || colNumber === 5,
      };
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: zebra },
      };
      cell.alignment = {
        vertical: "middle",
        horizontal: colNumber === 1 || colNumber === 8 ? "center" : "left",
        wrapText: true,
      };
      cell.border = {
        top: { style: "thin", color: { argb: "FFE2E8F0" } },
        left: { style: "thin", color: { argb: "FFE2E8F0" } },
        bottom: { style: "thin", color: { argb: "FFE2E8F0" } },
        right: { style: "thin", color: { argb: "FFE2E8F0" } },
      };
    });
    // Login / parol ustunlarini ajratib ko‘rsatish
    row.getCell(4).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFE8F4FC" },
    };
    row.getCell(5).fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FFFFF4E5" },
    };
    row.height = 24;
  });

  const footerRow = sheet.addRow([]);
  sheet.mergeCells(`A${footerRow.number}:I${footerRow.number}`);
  const footer = sheet.getCell(`A${footerRow.number}`);
  footer.value = `Jami: ${rows.length} ta foydalanuvchi · Yuklab olingan: ${new Date().toLocaleString("uz-UZ")} · Maxfiy — faqat admin uchun`;
  footer.font = { name: "Calibri", size: 9, italic: true, color: { argb: "FF64748B" } };
  footer.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  sheet.getRow(footerRow.number).height = 22;

  const buffer = Buffer.from(await workbook.xlsx.writeBuffer());
  const stamp = new Date().toISOString().slice(0, 10);
  res.setHeader(
    "Content-Type",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  );
  res.setHeader(
    "Content-Disposition",
    `attachment; filename="foydalanuvchilar_${stamp}.xlsx"`,
  );
  res.setHeader("Cache-Control", "no-store");
  res.send(buffer);
});

router.post("/users", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!requireUsersAdmin(req, res)) return;

  const { fullName, role, departmentId, login, password, phone, status, assignedViloyat, position } = req.body ?? {};
  if (!fullName?.trim() || !role) {
    res.status(400).json({ error: "Ism-familiya va rol majburiy" });
    return;
  }
  if (!ALLOWED_ROLES.includes(role)) {
    res.status(400).json({ error: "Noto'g'ri rol" });
    return;
  }
  const jobPosition = String(position || "").trim().slice(0, 80) || null;
  const viloyatSlug =
    role === "regional_menejer" ? String(assignedViloyat || "").trim() || null : null;
  if (role === "regional_menejer" && !isValidViloyatSlug(viloyatSlug)) {
    res.status(400).json({ error: "Regional menejer uchun viloyat tanlang" });
    return;
  }

  const generatedPassword = password?.trim() || randomPassword(8);
  let finalLogin = login?.trim();
  if (!finalLogin) {
    finalLogin = await uniqueLogin(role, String(fullName));
  } else {
    const [dup] = await db
      .select({ id: usersTable.id })
      .from(usersTable)
      .where(eq(usersTable.login, finalLogin));
    if (dup) {
      res.status(400).json({ error: "Bu login band" });
      return;
    }
  }

  try {
    let resolvedDeptId = departmentId ? parseInt(String(departmentId), 10) : null;
    if (!resolvedDeptId) {
      resolvedDeptId = await resolveDepartmentIdForRole(role);
    }

    const [user] = await db
      .insert(usersTable)
      .values({
        fullName: formatPersonName(String(fullName)),
        role,
        departmentId: resolvedDeptId,
        login: finalLogin,
        password: generatedPassword,
        phone: phone ?? null,
        status: status ?? "active",
        assignedViloyat: viloyatSlug,
      })
      .returning();

    await ensureEmployeeForNewUser({
      id: user.id,
      fullName: user.fullName,
      role: user.role,
      departmentId: user.departmentId,
      position: jobPosition,
    });

    let departmentName: string | null = null;
    if (user.departmentId) {
      const [dept] = await db
        .select({ name: departmentsTable.name })
        .from(departmentsTable)
        .where(eq(departmentsTable.id, user.departmentId));
      departmentName = dept?.name ?? null;
    }

    res.status(201).json({
      ...publicUser(user, departmentName),
      temporaryPassword: generatedPassword,
    });
  } catch (err: any) {
    if (err?.code === "23505") {
      res.status(400).json({ error: "Bu login band" });
      return;
    }
    throw err;
  }
});

/** Bo‘shatilganlar — Foydalanuvchilardan o‘chirilganlar arxivi (faqat admin) */
router.get("/users/dismissed", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!requireAdminOnly(req, res)) return;
  const search = String((req.query as { search?: string }).search || "").trim();
  await sweepDismissedUsers().catch(() => 0);
  const archived = await db
    .select()
    .from(dismissedStaffTable)
    .orderBy(desc(dismissedStaffTable.dismissedAt));

  res.json(
    search
      ? archived.filter((r) => scriptIncludes([r.fullName, r.login, r.phone].filter(Boolean).join(" "), search))
      : archived,
  );
});

/** Arxivdagi odamni ham, qolgan izlarini ham o‘chirish — qaytib tiklanmaydi */
router.delete("/users/dismissed/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!requireAdminOnly(req, res)) return;
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  if (!Number.isInteger(id)) {
    res.status(400).json({ error: "Noto‘g‘ri id" });
    return;
  }
  try {
    const ok = await purgeDismissedArchive(id);
    if (!ok) {
      res.status(404).json({ error: "Topilmadi" });
      return;
    }
    res.sendStatus(204);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "O‘chirilmadi" });
  }
});

router.get("/users/:id", async (req, res): Promise<void> => {
  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  const [row] = await db
    .select({
      id: usersTable.id,
      fullName: usersTable.fullName,
      role: usersTable.role,
      departmentId: usersTable.departmentId,
      departmentName: departmentsTable.name,
      login: usersTable.login,
      phone: usersTable.phone,
      status: usersTable.status,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .leftJoin(departmentsTable, eq(usersTable.departmentId, departmentsTable.id))
    .where(eq(usersTable.id, id));
  if (!row) { res.status(404).json({ error: "Topilmadi" }); return; }
  res.json(row);
});

function canSignIn(status?: string | null) {
  return status === "active" || status === "on_leave";
}

router.post("/users/:id/enter", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!requireUsersAdmin(req, res)) return;

  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Noto‘g‘ri ID" });
    return;
  }
  if (await blockedByBoshAdmin(req, res, id)) return;

  const [row] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!row) {
    res.status(404).json({ error: "Topilmadi" });
    return;
  }
  if (!canSignIn(row.status)) {
    res.status(403).json({ error: "Bu holatdagi akkauntga kirib bo‘lmaydi" });
    return;
  }

  const [user] = await db
    .select({
      id: usersTable.id,
      fullName: usersTable.fullName,
      role: usersTable.role,
      departmentId: usersTable.departmentId,
      departmentName: departmentsTable.name,
      login: usersTable.login,
      phone: usersTable.phone,
      status: usersTable.status,
      deviceSecurityEnforced: usersTable.deviceSecurityEnforced,
      createdAt: usersTable.createdAt,
    })
    .from(usersTable)
    .leftJoin(departmentsTable, eq(usersTable.departmentId, departmentsTable.id))
    .where(eq(usersTable.id, id));
  if (!user) {
    res.status(404).json({ error: "Topilmadi" });
    return;
  }

  const ip = clientIp(req);
  const ua = String(req.headers["user-agent"] || "");
  await createServerSession({
    userId: user.id,
    deviceRowId: null,
    ipAddress: ip,
    userAgent: `admin-enter:${req.userId ?? 0}`,
    res,
  });

  await writeLoginAudit({
    userId: user.id,
    ipAddress: ip,
    userAgent: ua,
    action: "admin_enter",
    status: "success",
    meta: { by: req.userId ?? null },
  });

  res.json({ user });
});

router.post("/users/:id/regenerate-login", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!requireUsersAdmin(req, res)) return;

  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  if (!Number.isFinite(id)) {
    res.status(400).json({ error: "Noto‘g‘ri ID" });
    return;
  }
  if (req.userId === id) {
    res.status(400).json({ error: "O‘zingizning login/parolingizni shu yerda yangilay olmaysiz" });
    return;
  }
  if (await blockedByBoshAdmin(req, res, id)) return;

  const [row] = await db.select().from(usersTable).where(eq(usersTable.id, id));
  if (!row) {
    res.status(404).json({ error: "Topilmadi" });
    return;
  }

  const login = await uniqueLogin(row.role, row.fullName);
  const temporaryPassword = randomPassword(8);

  const [updated] = await db
    .update(usersTable)
    .set({ login, password: temporaryPassword })
    .where(eq(usersTable.id, id))
    .returning();
  if (!updated) {
    res.status(404).json({ error: "Topilmadi" });
    return;
  }

  res.json({
    ...publicUser(updated),
    temporaryPassword,
  });
});

router.patch("/users/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!requireUsersAdmin(req, res)) return;

  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  if (await blockedByBoshAdmin(req, res, id)) return;
  const [existing] = await db
    .select({ id: usersTable.id, role: usersTable.role, assignedViloyat: usersTable.assignedViloyat })
    .from(usersTable)
    .where(eq(usersTable.id, id))
    .limit(1);
  if (!existing) {
    res.status(404).json({ error: "Topilmadi" });
    return;
  }

  const allowed = ["fullName", "role", "departmentId", "phone", "status", "assignedViloyat"];
  const updates: Record<string, unknown> = {};
  for (const key of allowed) {
    if (req.body[key] !== undefined) updates[key] = req.body[key];
  }
  if (updates.status !== undefined && !canChangeStaffStatus(req.userRole)) {
    res.status(403).json({ error: "Holatni faqat admin yoki direktor o‘zgartira oladi" });
    return;
  }
  if (updates.role && !ALLOWED_ROLES.includes(updates.role as typeof ALLOWED_ROLES[number])) {
    res.status(400).json({ error: "Noto'g'ri rol" });
    return;
  }
  const nextRole = String(updates.role ?? existing.role);
  if (nextRole === "regional_menejer") {
    const nextViloyat =
      updates.assignedViloyat !== undefined
        ? String(updates.assignedViloyat || "").trim() || null
        : existing.assignedViloyat;
    if (!isValidViloyatSlug(nextViloyat)) {
      res.status(400).json({ error: "Regional menejer uchun viloyat tanlang" });
      return;
    }
    updates.assignedViloyat = nextViloyat;
  } else if (updates.role && nextRole !== "regional_menejer") {
    updates.assignedViloyat = null;
  }
  if (updates.status) {
    const st = String(updates.status);
    const mapped = st === "inactive" || st === "blocked" ? "vacant" : st;
    if (!ALLOWED_STATUSES.includes(mapped as (typeof ALLOWED_STATUSES)[number])) {
      res.status(400).json({ error: "Noto‘g‘ri holat" });
      return;
    }
    updates.status = mapped;
  }
  if (req.userId === id && updates.status && updates.status !== "active") {
    res.status(400).json({ error: "O‘zingizni faoldan chiqara olmaysiz" });
    return;
  }

  const effectiveRole = (updates.role as string | undefined) || existing.role;
  if (updates.departmentId !== undefined && updates.departmentId !== null && String(updates.departmentId) !== "") {
    updates.departmentId = parseInt(String(updates.departmentId), 10);
  } else if (updates.role) {
    const autoDeptId = await resolveDepartmentIdForRole(effectiveRole);
    if (autoDeptId != null) updates.departmentId = autoDeptId;
  }

  if (typeof updates.fullName === "string") {
    updates.fullName = formatPersonName(String(updates.fullName));
  }

  const [updated] = await db
    .update(usersTable)
    .set(updates)
    .where(eq(usersTable.id, id))
    .returning();
  if (!updated) { res.status(404).json({ error: "Topilmadi" }); return; }

  // Admin uchun employee yo‘q; boshqa rollar uchun sync
  await ensureEmployeeForNewUser({
    id: updated.id,
    fullName: updated.fullName,
    role: updated.role,
    departmentId: updated.departmentId,
  });

  if (updated.role !== "admin") {
    if (updates.departmentId != null) {
      await db
        .update(employeesTable)
        .set({ departmentId: Number(updates.departmentId) })
        .where(eq(employeesTable.userId, id));
    }
    if (typeof updates.fullName === "string" && String(updates.fullName).trim()) {
      await db
        .update(employeesTable)
        .set({ fullName: formatPersonName(String(updates.fullName)) })
        .where(eq(employeesTable.userId, id));
    }
    if (req.body?.position !== undefined) {
      const jobPosition = String(req.body.position || "").trim().slice(0, 80);
      if (jobPosition) {
        await db
          .update(employeesTable)
          .set({ position: jobPosition, updatedAt: new Date() })
          .where(eq(employeesTable.userId, id));
      }
    }
    if (updates.status !== undefined) {
      const { employmentFromUserStatus } = await import("../lib/staff-directory");
      await db
        .update(employeesTable)
        .set({ employmentStatus: employmentFromUserStatus(String(updates.status)) })
        .where(eq(employeesTable.userId, id));
    }
    // «Tugatilgan» — darhol Bo‘shatilganlarga (login/parol bekor, boshqa joyda ko‘rinmaydi)
    if (updated.status === "terminated") {
      await archiveAndDeleteUser(id, {
        actorId: req.userId ?? null,
        reason: "Holati «Tugatilgan» qilindi",
      });
      res.json({ ...publicUser(updated), archived: true });
      return;
    }
  }
  res.json(publicUser(updated));
});

router.delete("/users/:id", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!requireAdminOnly(req, res)) return;

  const id = parseInt(Array.isArray(req.params.id) ? req.params.id[0] : req.params.id, 10);
  if (req.userId === id) {
    res.status(400).json({ error: "O'zingizni o'chira olmaysiz" });
    return;
  }

  const reason = String((req.query as { reason?: string }).reason || "").trim() || null;
  const mode = String((req.query as { mode?: string }).mode || "archive");
  if (await blockedByBoshAdmin(req, res, id)) return;
  const accountCols = { role: usersTable.role, login: usersTable.login };
  const [target] = await db.select(accountCols).from(usersTable).where(eq(usersTable.id, id)).limit(1);
  const [actor] = req.userId
    ? await db.select(accountCols).from(usersTable).where(eq(usersTable.id, req.userId)).limit(1)
    : [];
  if (mode === "purge" && target?.role === "admin" && !isBoshAdmin(actor)) {
    res.status(403).json({ error: "Adminni faqat bosh admin butunlay o‘chira oladi" });
    return;
  }
  try {
    const ok = mode === "purge"
      ? await purgeUserCompletely(id, { allowAdmin: isBoshAdmin(actor) })
      : await archiveAndDeleteUser(id, { actorId: req.userId ?? null, reason });
    if (!ok) {
      res.status(404).json({ error: "Topilmadi" });
      return;
    }
    res.sendStatus(204);
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : "O‘chirilmadi" });
  }
});

export default router;
