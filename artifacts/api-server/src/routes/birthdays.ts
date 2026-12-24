/**
 * Tug‘ilgan kunlar — xodim o‘zi kiritadi (platforma oynasi / profil),
 * admin, direktor, asoschi va HR hammasini ko‘radi va tahrirlaydi.
 */
import { Router, type IRouter } from "express";
import { and, eq, inArray, ne, notInArray } from "drizzle-orm";
import { db, departmentsTable, employeesTable, usersTable } from "@workspace/db";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { isDirectorRole, isHrRole } from "../lib/roles";
import { ROLE_LABEL_UZ } from "../lib/dept-staff";
import { isPharmacyStaffRow } from "../lib/staff-directory";
import { tashkentYmd } from "../lib/employment-span";
import { BIRTH_DATE_INVALID_MESSAGE, daysUntilBirthday, normalizeBirthDate } from "../lib/birth-date";
import { isOfficeBirthdayRole, isPharmacyBirthdayRole } from "../lib/birthday-notify";
import { logger } from "../lib/logger";

const router: IRouter = Router();

/** Tug‘ilgan kun so‘ralmaydigan akkauntlar */
const NO_BIRTHDAY_ROLES = ["admin", "oquvchi"];

const PHARMACY_LABELS: Record<string, string> = {
  mudir: "Mudir",
  farmasevt: "Farmasevt",
  stajyor: "Stajyor",
  koordinator: "Koordinator",
};

function canManageBirthdays(role?: string | null): boolean {
  const r = String(role || "").trim().toLowerCase();
  return r === "admin" || isDirectorRole(r) || isHrRole(r);
}

type SaveResult = { error: string; status: number } | { birthDate: string | null };

async function saveBirthDate(userId: number, raw: unknown): Promise<SaveResult> {
  const birthDate = normalizeBirthDate(raw);
  if (birthDate === "invalid") return { error: BIRTH_DATE_INVALID_MESSAGE, status: 400 } as const;
  const updated = await db
    .update(employeesTable)
    .set({ birthDate, updatedAt: new Date() })
    .where(eq(employeesTable.userId, userId))
    .returning({ id: employeesTable.id });
  if (!updated.length) return { error: "Xodim kartochkasi topilmadi", status: 404 } as const;
  return { birthDate } as const;
}

router.get("/me/birth-date", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const [row] = await db
    .select({ birthDate: employeesTable.birthDate })
    .from(employeesTable)
    .where(eq(employeesTable.userId, req.userId!))
    .limit(1);
  const role = String(req.userRole || "").toLowerCase();
  res.json({
    birthDate: row?.birthDate ?? null,
    hasEmployee: Boolean(row),
    shouldAsk: Boolean(row) && !row?.birthDate && !NO_BIRTHDAY_ROLES.includes(role),
  });
});

router.patch("/me/birth-date", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  const result = await saveBirthDate(req.userId!, req.body?.birthDate);
  if ("error" in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, birthDate: result.birthDate });
});

router.get("/admin/birthdays", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageBirthdays(req.userRole)) {
    res.status(403).json({ error: "Ruxsat yo‘q" });
    return;
  }
  try {
    const users = await db
      .select({
        id: usersTable.id,
        fullName: usersTable.fullName,
        role: usersTable.role,
        status: usersTable.status,
        telegramId: usersTable.telegramId,
        departmentName: departmentsTable.name,
      })
      .from(usersTable)
      .leftJoin(departmentsTable, eq(usersTable.departmentId, departmentsTable.id))
      .where(and(ne(usersTable.status, "terminated"), notInArray(usersTable.role, NO_BIRTHDAY_ROLES)));
    const ids = users.map((u) => u.id);
    const emps = ids.length
      ? await db
          .select({
            id: employeesTable.id,
            userId: employeesTable.userId,
            position: employeesTable.position,
            orgRole: employeesTable.orgRole,
            location: employeesTable.location,
            birthDate: employeesTable.birthDate,
            updatedAt: employeesTable.updatedAt,
          })
          .from(employeesTable)
          .where(inArray(employeesTable.userId, ids))
      : [];
    const empByUser = new Map(emps.map((e) => [e.userId!, e]));
    const today = tashkentYmd(new Date())!;

    const people = users
      .filter((u) => empByUser.has(u.id))
      .map((u) => {
        const emp = empByUser.get(u.id)!;
        const role = String(u.role || "");
        const pharmacy = isPharmacyStaffRow({
          userRole: role,
          orgRole: emp.orgRole,
          position: emp.position,
          departmentName: u.departmentName,
        });
        return {
          userId: u.id,
          fullName: u.fullName,
          role,
          roleLabel: ROLE_LABEL_UZ[role] || PHARMACY_LABELS[role] || role,
          position: emp.position || "",
          department: u.departmentName || "",
          location: emp.location || "",
          workplace: pharmacy ? ("dorixona" as const) : ("ofis" as const),
          notifyScope: isPharmacyBirthdayRole(role)
            ? ("pharmacy" as const)
            : isOfficeBirthdayRole(role) && !pharmacy
              ? ("office" as const)
              : ("self" as const),
          telegramLinked: Boolean(u.telegramId),
          status: u.status,
          birthDate: emp.birthDate,
          daysToBirthday: daysUntilBirthday(emp.birthDate, today),
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName, "uz"));

    const filled = people.filter((p) => p.birthDate).length;
    res.json({
      today,
      summary: {
        total: people.length,
        filled,
        missing: people.length - filled,
        todayCount: people.filter((p) => p.daysToBirthday === 0).length,
        weekCount: people.filter((p) => p.daysToBirthday != null && p.daysToBirthday <= 7).length,
      },
      people,
    });
  } catch (err) {
    logger.error({ err }, "GET /admin/birthdays");
    res.status(503).json({ error: "Tug‘ilgan kunlar yuklanmadi" });
  }
});

router.patch("/admin/birthdays/:userId", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageBirthdays(req.userRole)) {
    res.status(403).json({ error: "Ruxsat yo‘q" });
    return;
  }
  const userId = Number(req.params.userId);
  if (!Number.isFinite(userId) || userId <= 0) {
    res.status(400).json({ error: "Xodim noto‘g‘ri" });
    return;
  }
  const result = await saveBirthDate(userId, req.body?.birthDate);
  if ("error" in result) {
    res.status(result.status).json({ error: result.error });
    return;
  }
  res.json({ ok: true, birthDate: result.birthDate });
});

export default router;
