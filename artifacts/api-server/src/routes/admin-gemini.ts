import { Router, type IRouter } from "express";
import { requireAuth, type AuthRequest } from "../middlewares/auth";
import { canManageUsers } from "../lib/roles";
import {
  getGeminiSettingsPublic,
  saveAiFeatureFlags,
  saveGeminiSettings,
  testGeminiApiKey,
  type AiFeatureFlags,
} from "../lib/gemini-config";

const router: IRouter = Router();

/** Admin: Gemini API kalit holati */
router.get("/admin/gemini", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Faqat admin uchun" });
    return;
  }
  try {
    res.json(await getGeminiSettingsPublic());
  } catch (err) {
    console.error("GET /admin/gemini error:", err);
    res.status(503).json({ error: "Gemini sozlamalari yuklanmadi" });
  }
});

/** Admin: Gemini API kalitini yangilash + jonli tekshirish */
router.put("/admin/gemini", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Faqat admin uchun" });
    return;
  }
  try {
    const b = (req.body || {}) as { apiKey?: string; model?: string };
    const apiKey = typeof b.apiKey === "string" ? b.apiKey.trim() : undefined;
    const model = typeof b.model === "string" ? b.model.trim() : undefined;
    if (apiKey !== undefined && apiKey.length > 0 && apiKey.length < 16) {
      res.status(400).json({ error: "API kalit juda qisqa ko‘rinadi" });
      return;
    }
    const result = await saveGeminiSettings({
      ...(apiKey !== undefined ? { apiKey } : {}),
      ...(model !== undefined ? { model } : {}),
      updatedBy: req.userLogin || `user#${req.userId}`,
    });
    res.json(result);
  } catch (err) {
    console.error("PUT /admin/gemini error:", err);
    res.status(503).json({ error: "Gemini kalit saqlanmadi" });
  }
});

/** Admin: Gemini API kalitini tekshirish */
router.post("/admin/gemini/test", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Faqat admin uchun" });
    return;
  }
  try {
    const b = (req.body || {}) as { apiKey?: string; model?: string };
    const keyOverride = typeof b.apiKey === "string" && b.apiKey.trim() ? b.apiKey.trim() : null;
    const modelOverride = typeof b.model === "string" && b.model.trim() ? b.model.trim() : null;
    const check = await testGeminiApiKey(keyOverride, modelOverride, !keyOverride);
    res.json({ check });
  } catch (err) {
    console.error("POST /admin/gemini/test error:", err);
    res.status(503).json({ error: "Tekshirishda xato" });
  }
});

/** Admin: AI xizmatlarini alohida yoqish / o'chirish */
router.patch("/admin/gemini/features", requireAuth, async (req: AuthRequest, res): Promise<void> => {
  if (!canManageUsers(req.userRole)) {
    res.status(403).json({ error: "Faqat admin uchun" });
    return;
  }
  try {
    const b = (req.body || {}) as Partial<AiFeatureFlags>;
    const patch: Partial<AiFeatureFlags> = {};
    if (typeof b.faceIdAiEnabled === "boolean") patch.faceIdAiEnabled = b.faceIdAiEnabled;
    if (typeof b.davomatAiEnabled === "boolean") patch.davomatAiEnabled = b.davomatAiEnabled;
    if (typeof b.platformChatEnabled === "boolean") patch.platformChatEnabled = b.platformChatEnabled;
    if (typeof b.telegramChatEnabled === "boolean") patch.telegramChatEnabled = b.telegramChatEnabled;
    const settings = await saveAiFeatureFlags(patch, req.userLogin || `user#${req.userId}`);
    res.json({ settings });
  } catch (err) {
    console.error("PATCH /admin/gemini/features error:", err);
    res.status(503).json({ error: "AI xizmat holati saqlanmadi" });
  }
});

export default router;
