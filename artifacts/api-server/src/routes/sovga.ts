import { Router, type IRouter } from "express";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { canManageUsers } from "../lib/roles";
import { getSovgaAdminReport, recordSovgaOpen, resetAllSovgaOpens } from "../lib/sovga";

const router: IRouter = Router();

/** Xodim sovg‘ani ochganda — serverga yozish */
router.post("/sovga/open", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  try {
    const userId = req.userId;
    if (!userId) {
      res.status(401).json({ error: "Kirish kerak" });
      return;
    }
    const b = (req.body || {}) as Record<string, unknown>;
    const clientId = String(b.clientId || b.id || "").trim();
    const openedAtRaw = b.openedAt;
    const openedAtMs =
      typeof openedAtRaw === "number"
        ? openedAtRaw
        : typeof openedAtRaw === "string"
          ? Date.parse(openedAtRaw)
          : Date.now();
    if (!clientId) {
      res.status(400).json({ error: "clientId kerak" });
      return;
    }
    const openedAt = new Date(Number.isFinite(openedAtMs) ? openedAtMs : Date.now());
    const result = await recordSovgaOpen({
      userId,
      clientId,
      openedAt,
      wishIndex: Number(b.wishIndex ?? b.index ?? 0),
      wish: String(b.wish || ""),
      promoId: b.promoId != null ? String(b.promoId) : null,
      promoBrand: b.promoBrand != null ? String(b.promoBrand) : null,
      promoTitle: b.promoTitle != null ? String(b.promoTitle) : null,
      promoCode: b.promoCode != null ? String(b.promoCode) : null,
      promoBenefit: b.promoBenefit != null ? String(b.promoBenefit) : null,
    });
    res.json({ ok: true, id: result.id });
  } catch (err) {
    console.error("POST /sovga/open error:", err);
    res.status(503).json({ error: "Sovg‘a saqlanmadi" });
  }
});

/** Admin: kim ochdi / nima tushdi / ochmaganlar */
router.get("/sovga/admin", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Faqat admin uchun" });
    return;
  }
  try {
    res.json(await getSovgaAdminReport());
  } catch (err) {
    console.error("GET /sovga/admin error:", err);
    res.status(503).json({ error: "Hisobot yuklanmadi" });
  }
});

/** Admin: barcha ochilishlarni 0 — xodimlar qayta ochadi */
router.post("/sovga/admin/reset", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Faqat admin uchun" });
    return;
  }
  try {
    const result = await resetAllSovgaOpens();
    res.json({ ok: true, deleted: result.deleted });
  } catch (err) {
    console.error("POST /sovga/admin/reset error:", err);
    res.status(503).json({ error: "Nolga tashlanmadi" });
  }
});

export default router;
