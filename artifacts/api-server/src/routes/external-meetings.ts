import { Router, type IRouter, type Response, type Request } from "express";
import { pool } from "@workspace/db";
import { optionalAuth, requireAuth, type AuthRequest } from "../middlewares/auth";
import { hasFullPlatformAccess } from "../lib/roles";
import { liveKitConfig } from "../lib/conferences";
import {
  EXT_CODE_RE,
  canManageExternal,
  createExternalMeetingFull,
  decidePermission,
  endExternalMeeting,
  ensureExternalMeetingSchema,
  externalMeetingUrl,
  joinAsGuest,
  joinAsHostUser,
  kickGuest,
  listExternalMeetings,
  listGuests,
  listMessages,
  listPendingRequests,
  loadExternalMeeting,
  loadGuest,
  loadGuestByToken,
  makeCohost,
  postMessage,
  publicMeetingInfo,
  rejoinWithGuestToken,
  requestPermission,
  revokeGuestMedia,
  setSpotlight,
  type ExtReqType,
} from "../lib/external-meetings";

const router: IRouter = Router();

type Actor = { id: number; fullName: string; role: string };

async function loadActor(req: AuthRequest): Promise<Actor | null> {
  const { rows } = await pool.query(`SELECT id, full_name, role FROM users WHERE id = $1`, [req.userId]);
  const r = rows[0];
  return r ? { id: r.id, fullName: r.full_name || "Foydalanuvchi", role: r.role || req.userRole || "" } : null;
}

function guestTokenOf(req: Request): string {
  const h = String(req.headers["x-guest-token"] || "");
  if (h) return h.trim();
  const b = (req.body || {}) as { guestToken?: string };
  return String(b.guestToken || "").trim();
}

function canCreate(role?: string | null): boolean {
  return hasFullPlatformAccess(role);
}

/** Admin: ro‘yxat */
router.get("/external-meetings", requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await ensureExternalMeetingSchema();
    const actor = await loadActor(req);
    if (!actor || !canCreate(actor.role)) {
      res.status(403).json({ error: "Faqat admin uchun" });
      return;
    }
    const items = await listExternalMeetings(actor.id, true);
    res.json({
      serverReady: Boolean(liveKitConfig()),
      items: items.map((m) => ({
        ...m,
        link: externalMeetingUrl(m.code),
        isHost: m.hostId === actor.id,
      })),
    });
  } catch (err) {
    console.error("GET /external-meetings", err);
    res.status(503).json({ error: "Ro‘yxat yuklanmadi" });
  }
});

/** Admin: yaratish */
router.post("/external-meetings", requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const actor = await loadActor(req);
    if (!actor || !canCreate(actor.role)) {
      res.status(403).json({ error: "Faqat admin yaratadi" });
      return;
    }
    const title = String((req.body || {}).title || "").trim();
    const description = String((req.body || {}).description || "").trim();
    if (title.length < 3) {
      res.status(400).json({ error: "Mavzu kamida 3 ta belgidan iborat bo‘lsin" });
      return;
    }
    const created = await createExternalMeetingFull({
      hostId: actor.id,
      hostName: actor.fullName,
      title,
      description,
    });
    res.status(201).json({
      meeting: { ...created.meeting, link: created.link },
      link: created.link,
      guestToken: created.guestToken,
      ticket: created.ticket,
    });
  } catch (err) {
    console.error("POST /external-meetings", err);
    res.status(503).json({ error: err instanceof Error ? err.message : "Yaratilmadi" });
  }
});

/** Public: suhbat ma’lumoti */
router.get("/external-meetings/:code/info", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    if (!EXT_CODE_RE.test(code)) {
      res.status(400).json({ error: "Noto‘g‘ri havola" });
      return;
    }
    const info = await publicMeetingInfo(code);
    if (!info) {
      res.status(404).json({ error: "Suhbat topilmadi" });
      return;
    }
    res.json(info);
  } catch (err) {
    console.error("GET /external-meetings/:code/info", err);
    res.status(503).json({ error: "Yuklanmadi" });
  }
});

/** Admin/host: akkaunt ichidan formasiz kirish */
router.post("/external-meetings/:code/host-join", requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const actor = await loadActor(req);
    if (!actor || !EXT_CODE_RE.test(code)) {
      res.status(400).json({ error: "Noto‘g‘ri so‘rov" });
      return;
    }
    const result = await joinAsHostUser({
      code,
      userId: actor.id,
      fullName: actor.fullName,
      userRole: actor.role,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      guestToken: result.guestToken,
      guest: {
        id: result.guest.id,
        displayName: result.guest.displayName,
        phone: result.guest.phone,
        role: result.guest.role,
        canSpeak: result.guest.canSpeak,
        canVideo: result.guest.canVideo,
        canScreen: result.guest.canScreen,
        identity: result.guest.identity,
      },
      meeting: {
        code: result.meeting.code,
        title: result.meeting.title,
        description: result.meeting.description,
        status: result.meeting.status,
        spotlight: result.meeting.spotlight,
      },
      ticket: result.ticket,
    });
  } catch (err) {
    console.error("POST host-join", err);
    res.status(503).json({ error: "Kirish amalga oshmadi" });
  }
});

/** Public: ism+telefon bilan qo‘shilish (mehmonlar uchun majburiy) */
router.post("/external-meetings/:code/join", optionalAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    if (!EXT_CODE_RE.test(code)) {
      res.status(400).json({ error: "Noto‘g‘ri havola" });
      return;
    }
    const body = (req.body || {}) as { name?: string; phone?: string };
    const result = await joinAsGuest({
      code,
      name: String(body.name || ""),
      phone: String(body.phone || ""),
      userId: req.userId ?? null,
      userRole: req.userRole ?? null,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      guestToken: result.guestToken,
      guest: {
        id: result.guest.id,
        displayName: result.guest.displayName,
        phone: result.guest.phone,
        role: result.guest.role,
        canSpeak: result.guest.canSpeak,
        canVideo: result.guest.canVideo,
        canScreen: result.guest.canScreen,
        identity: result.guest.identity,
      },
      meeting: {
        code: result.meeting.code,
        title: result.meeting.title,
        description: result.meeting.description,
        status: result.meeting.status,
        spotlight: result.meeting.spotlight,
      },
      ticket: result.ticket,
    });
  } catch (err) {
    console.error("POST /external-meetings/:code/join", err);
    res.status(503).json({ error: "Qo‘shilib bo‘lmadi" });
  }
});

/** Guest yoki host: token bilan qayta kirish */
router.post("/external-meetings/:code/rejoin", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const token = guestTokenOf(req);
    if (!EXT_CODE_RE.test(code) || !token) {
      res.status(400).json({ error: "Token kerak" });
      return;
    }
    const result = await rejoinWithGuestToken(code, token);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({
      guest: {
        id: result.guest.id,
        displayName: result.guest.displayName,
        phone: result.guest.phone,
        role: result.guest.role,
        canSpeak: result.guest.canSpeak,
        canVideo: result.guest.canVideo,
        canScreen: result.guest.canScreen,
        identity: result.guest.identity,
      },
      meeting: {
        code: result.meeting.code,
        title: result.meeting.title,
        description: result.meeting.description,
        status: result.meeting.status,
        spotlight: result.meeting.spotlight,
      },
      ticket: result.ticket,
      pendingRequests: canManageExternal(result.meeting, result.guest)
        ? await listPendingRequests(result.meeting.id)
        : [],
    });
  } catch (err) {
    console.error("POST /external-meetings/:code/rejoin", err);
    res.status(503).json({ error: "Qayta kirish amalga oshmadi" });
  }
});

/** Holat: mehmonlar, so‘rovlar, spotlight */
router.get("/external-meetings/:code/state", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const token = guestTokenOf(req);
    const meeting = await loadExternalMeeting(code);
    if (!meeting) {
      res.status(404).json({ error: "Topilmadi" });
      return;
    }
    const guest = token ? await loadGuestByToken(token) : null;
    if (!guest || guest.meetingId !== meeting.id) {
      res.status(401).json({ error: "Sessiya kerak" });
      return;
    }
    const manager = canManageExternal(meeting, guest);
    res.json({
      meeting: {
        code: meeting.code,
        title: meeting.title,
        description: meeting.description,
        status: meeting.status,
        spotlight: meeting.spotlight,
      },
      me: {
        id: guest.id,
        displayName: guest.displayName,
        role: guest.role,
        canSpeak: guest.canSpeak,
        canVideo: guest.canVideo,
        canScreen: guest.canScreen,
        identity: guest.identity,
      },
      guests: await listGuests(meeting.id),
      pendingRequests: manager ? await listPendingRequests(meeting.id) : [],
      messages: await listMessages(meeting.id),
    });
  } catch (err) {
    console.error("GET /external-meetings/:code/state", err);
    res.status(503).json({ error: "Holat yuklanmadi" });
  }
});

router.post("/external-meetings/:code/request", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const token = guestTokenOf(req);
    const meeting = await loadExternalMeeting(code);
    const guest = token ? await loadGuestByToken(token) : null;
    if (!meeting || !guest || guest.meetingId !== meeting.id) {
      res.status(401).json({ error: "Sessiya kerak" });
      return;
    }
    const type = String((req.body || {}).type || "") as ExtReqType;
    if (type !== "speak" && type !== "video" && type !== "screen") {
      res.status(400).json({ error: "Noto‘g‘ri so‘rov turi" });
      return;
    }
    const result = await requestPermission(meeting, guest, type);
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ request: result.request });
  } catch (err) {
    console.error("POST /external-meetings/:code/request", err);
    res.status(503).json({ error: "So‘rov yuborilmadi" });
  }
});

router.post("/external-meetings/:code/requests/:id/decide", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const requestId = Number(req.params.id);
    const token = guestTokenOf(req);
    const meeting = await loadExternalMeeting(code);
    const guest = token ? await loadGuestByToken(token) : null;
    if (!meeting || !guest || guest.meetingId !== meeting.id) {
      res.status(401).json({ error: "Sessiya kerak" });
      return;
    }
    const decision = String((req.body || {}).decision || "");
    if (decision !== "approved" && decision !== "denied") {
      res.status(400).json({ error: "decision: approved | denied" });
      return;
    }
    // Auth user role (agar platformadan kirgan host bo‘lsa)
    let actorRole: string | null = null;
    try {
      // requireAuth emas — guest token asosiy; lekin cookie bo‘lsa role olinadi
      const uid = (req as AuthRequest).userId;
      if (uid) {
        const { rows } = await pool.query(`SELECT role FROM users WHERE id = $1`, [uid]);
        actorRole = rows[0]?.role || null;
      }
    } catch {
      /* ignore */
    }
    const result = await decidePermission({
      meeting,
      actorGuest: guest,
      actorRole,
      requestId,
      decision,
    });
    if (!result.ok) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    res.json({ ok: true, pendingRequests: await listPendingRequests(meeting.id) });
  } catch (err) {
    console.error("POST decide", err);
    res.status(503).json({ error: "Qaror saqlanmadi" });
  }
});

router.post("/external-meetings/:code/mod", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const token = guestTokenOf(req);
    const meeting = await loadExternalMeeting(code);
    const actor = token ? await loadGuestByToken(token) : null;
    if (!meeting || !actor || actor.meetingId !== meeting.id) {
      res.status(401).json({ error: "Sessiya kerak" });
      return;
    }
    if (!canManageExternal(meeting, actor)) {
      res.status(403).json({ error: "Faqat admin/moderator" });
      return;
    }
    const body = (req.body || {}) as { action?: string; guestId?: number };
    const target = await loadGuest(Number(body.guestId));
    if (!target || target.meetingId !== meeting.id) {
      res.status(404).json({ error: "Ishtirokchi topilmadi" });
      return;
    }
    if (target.role === "host" && actor.role !== "host") {
      res.status(403).json({ error: "Asosiy adminni boshqarib bo‘lmaydi" });
      return;
    }
    switch (body.action) {
      case "revoke-speak":
        await revokeGuestMedia(meeting, target, "speak");
        break;
      case "revoke-video":
        await revokeGuestMedia(meeting, target, "video");
        break;
      case "revoke-screen":
        await revokeGuestMedia(meeting, target, "screen");
        break;
      case "revoke-all":
        await revokeGuestMedia(meeting, target, "all");
        break;
      case "kick":
        await kickGuest(meeting, target);
        break;
      case "make-cohost":
        await makeCohost(meeting, target, true);
        break;
      case "remove-cohost":
        await makeCohost(meeting, target, false);
        break;
      case "spotlight-camera":
        await setSpotlight(meeting, { identity: target.identity, source: "camera" });
        break;
      case "spotlight-clear":
        await setSpotlight(meeting, null);
        break;
      default:
        res.status(400).json({ error: "Noma’lum amal" });
        return;
    }
    res.json({ ok: true, guests: await listGuests(meeting.id), spotlight: meeting.spotlight });
  } catch (err) {
    console.error("POST mod", err);
    res.status(503).json({ error: "Amal bajarilmadi" });
  }
});

router.get("/external-meetings/:code/messages", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const token = guestTokenOf(req);
    const afterId = Number(req.query.after || 0) || 0;
    const meeting = await loadExternalMeeting(code);
    const guest = token ? await loadGuestByToken(token) : null;
    if (!meeting || !guest || guest.meetingId !== meeting.id) {
      res.status(401).json({ error: "Sessiya kerak" });
      return;
    }
    res.json({ messages: await listMessages(meeting.id, afterId) });
  } catch (err) {
    console.error("GET messages", err);
    res.status(503).json({ error: "Chat yuklanmadi" });
  }
});

router.post("/external-meetings/:code/messages", async (req, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const token = guestTokenOf(req);
    const meeting = await loadExternalMeeting(code);
    const guest = token ? await loadGuestByToken(token) : null;
    if (!meeting || !guest || guest.meetingId !== meeting.id) {
      res.status(401).json({ error: "Sessiya kerak" });
      return;
    }
    if (meeting.status !== "live") {
      res.status(410).json({ error: "Suhbat yakunlangan" });
      return;
    }
    const text = String((req.body || {}).text || "");
    const { id } = await postMessage(meeting, guest, text);
    res.status(201).json({ id });
  } catch (err) {
    console.error("POST messages", err);
    res.status(400).json({ error: err instanceof Error ? err.message : "Yuborilmadi" });
  }
});

router.post("/external-meetings/:code/end", requireAuth, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const code = String(req.params.code || "").toUpperCase();
    const actor = await loadActor(req);
    const meeting = await loadExternalMeeting(code);
    if (!meeting || !actor) {
      res.status(404).json({ error: "Topilmadi" });
      return;
    }
    if (meeting.hostId !== actor.id && !hasFullPlatformAccess(actor.role)) {
      res.status(403).json({ error: "Faqat tashkilotchi yakunlaydi" });
      return;
    }
    await endExternalMeeting(meeting);
    res.json({ ok: true });
  } catch (err) {
    console.error("POST end", err);
    res.status(503).json({ error: "Yakunlanmadi" });
  }
});

export default router;
