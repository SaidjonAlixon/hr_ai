/**
 * Tashqi jonli suhbat — platformaga ulanmagan odamlar link orqali qo‘shiladi.
 * LiveKit SFU: mehmonlar boshida mic/cam o‘chiq; ruxsatni host/cohost beradi.
 */
import { randomBytes, randomInt } from "node:crypto";
import {
  AccessToken,
  DataPacket_Kind,
  RoomServiceClient,
  TrackSource,
  type ParticipantInfo,
} from "livekit-server-sdk";
import { pool } from "@workspace/db";
import { logger } from "./logger";
import { hasFullPlatformAccess } from "./roles";
import { liveKitConfig } from "./conferences";
import { publicAppUrl } from "./telegram";

export type ExtStatus = "scheduled" | "live" | "ended" | "cancelled";
export type ExtGuestRole = "host" | "cohost" | "participant";
export type ExtReqType = "speak" | "video" | "screen";
export type ExtReqStatus = "pending" | "approved" | "denied" | "cancelled";

export type ExternalMeeting = {
  id: number;
  code: string;
  room: string;
  title: string;
  description: string | null;
  hostId: number;
  status: ExtStatus;
  spotlight: { identity: string; source: "camera" | "screen" } | null;
  startedAt: string | null;
  endedAt: string | null;
  createdAt: string;
};

export type ExternalGuest = {
  id: number;
  meetingId: number;
  displayName: string;
  phone: string;
  role: ExtGuestRole;
  userId: number | null;
  canSpeak: boolean;
  canVideo: boolean;
  canScreen: boolean;
  banned: boolean;
  identity: string;
  joinedAt: string | null;
  leftAt: string | null;
  attendedSeconds: number;
  sessionStartedAt: string | null;
  lastSeenAt: string | null;
};

export type ExtPermRequest = {
  id: number;
  meetingId: number;
  guestId: number;
  type: ExtReqType;
  status: ExtReqStatus;
  guestName: string;
  guestPhone: string;
  createdAt: string;
};

const CODE_ALPH = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const EXT_CODE_RE = /^[A-Z0-9]{6,10}$/;

let ready: Promise<void> | null = null;

export function ensureExternalMeetingSchema(): Promise<void> {
  ready ??= pool
    .query(
      `CREATE TABLE IF NOT EXISTS external_meetings (
         id SERIAL PRIMARY KEY,
         code TEXT NOT NULL UNIQUE,
         room TEXT NOT NULL UNIQUE,
         title TEXT NOT NULL,
         description TEXT,
         host_id INT NOT NULL,
         status TEXT NOT NULL DEFAULT 'live',
         spotlight JSONB,
         started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         ended_at TIMESTAMPTZ,
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       );
       CREATE INDEX IF NOT EXISTS external_meetings_host_idx ON external_meetings (host_id, created_at DESC);
       CREATE INDEX IF NOT EXISTS external_meetings_status_idx ON external_meetings (status);

       CREATE TABLE IF NOT EXISTS external_guests (
         id SERIAL PRIMARY KEY,
         meeting_id INT NOT NULL REFERENCES external_meetings(id) ON DELETE CASCADE,
         display_name TEXT NOT NULL,
         phone TEXT NOT NULL,
         guest_token TEXT NOT NULL UNIQUE,
         role TEXT NOT NULL DEFAULT 'participant',
         user_id INT,
         can_speak BOOLEAN NOT NULL DEFAULT FALSE,
         can_video BOOLEAN NOT NULL DEFAULT FALSE,
         can_screen BOOLEAN NOT NULL DEFAULT FALSE,
         banned BOOLEAN NOT NULL DEFAULT FALSE,
         joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         left_at TIMESTAMPTZ,
         attended_seconds INT NOT NULL DEFAULT 0,
         session_started_at TIMESTAMPTZ
       );
       CREATE INDEX IF NOT EXISTS external_guests_meeting_idx ON external_guests (meeting_id);
       CREATE UNIQUE INDEX IF NOT EXISTS external_guests_meeting_phone_uq
         ON external_guests (meeting_id, phone) WHERE banned = FALSE;

       ALTER TABLE external_guests ADD COLUMN IF NOT EXISTS attended_seconds INT NOT NULL DEFAULT 0;
       ALTER TABLE external_guests ADD COLUMN IF NOT EXISTS session_started_at TIMESTAMPTZ;
       ALTER TABLE external_guests ADD COLUMN IF NOT EXISTS enter_count INT NOT NULL DEFAULT 0;
       ALTER TABLE external_guests ADD COLUMN IF NOT EXISTS leave_count INT NOT NULL DEFAULT 0;
       UPDATE external_guests
          SET session_started_at = COALESCE(session_started_at, joined_at)
        WHERE left_at IS NULL AND session_started_at IS NULL;
       UPDATE external_guests SET enter_count = GREATEST(enter_count, 1) WHERE enter_count = 0 AND joined_at IS NOT NULL;

       CREATE TABLE IF NOT EXISTS external_guest_sessions (
         id SERIAL PRIMARY KEY,
         meeting_id INT NOT NULL REFERENCES external_meetings(id) ON DELETE CASCADE,
         guest_id INT NOT NULL REFERENCES external_guests(id) ON DELETE CASCADE,
         started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         ended_at TIMESTAMPTZ,
         duration_seconds INT NOT NULL DEFAULT 0
       );
       CREATE INDEX IF NOT EXISTS external_guest_sessions_guest_idx
         ON external_guest_sessions (guest_id, started_at);
       CREATE INDEX IF NOT EXISTS external_guest_sessions_meeting_idx
         ON external_guest_sessions (meeting_id);

       CREATE TABLE IF NOT EXISTS external_perm_requests (
         id SERIAL PRIMARY KEY,
         meeting_id INT NOT NULL REFERENCES external_meetings(id) ON DELETE CASCADE,
         guest_id INT NOT NULL REFERENCES external_guests(id) ON DELETE CASCADE,
         type TEXT NOT NULL,
         status TEXT NOT NULL DEFAULT 'pending',
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
         decided_at TIMESTAMPTZ,
         decided_by INT
       );
       CREATE INDEX IF NOT EXISTS external_perm_requests_pending_idx
         ON external_perm_requests (meeting_id, status, created_at);

       CREATE TABLE IF NOT EXISTS external_messages (
         id SERIAL PRIMARY KEY,
         meeting_id INT NOT NULL REFERENCES external_meetings(id) ON DELETE CASCADE,
         guest_id INT REFERENCES external_guests(id) ON DELETE SET NULL,
         text TEXT NOT NULL,
         created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
       );
       CREATE INDEX IF NOT EXISTS external_messages_meeting_idx ON external_messages (meeting_id, id);`,
    )
    .then(() => undefined)
    .catch((err) => {
      ready = null;
      throw err;
    });
  return ready;
}

function roomService(): RoomServiceClient | null {
  const cfg = liveKitConfig();
  if (!cfg) return null;
  return new RoomServiceClient(cfg.host, cfg.apiKey, cfg.apiSecret);
}

export function guestIdentity(guestId: number): string {
  return `xg${guestId}`;
}

export function guestIdFromIdentity(identity: string): number | null {
  const m = /^xg(\d+)$/.exec(identity);
  return m ? Number(m[1]) : null;
}

function newCode(): string {
  let out = "";
  for (let i = 0; i < 8; i++) out += CODE_ALPH[randomInt(CODE_ALPH.length)]!;
  return out;
}

function newGuestToken(): string {
  return randomBytes(24).toString("hex");
}

/** Faqat O‘zbekiston: 998 + 9 raqam (jami 12) */
function normalizePhone(raw: string): string {
  let digits = String(raw || "").replace(/\D/g, "");
  if (digits.startsWith("8") && digits.length === 10) digits = `998${digits.slice(1)}`;
  if (!digits.startsWith("998") && digits.length === 9) digits = `998${digits}`;
  if (!/^998\d{9}$/.test(digits)) return "";
  return digits;
}

function mapMeeting(r: Record<string, unknown>): ExternalMeeting {
  const spot = r.spotlight as { identity?: string; source?: string } | null;
  return {
    id: Number(r.id),
    code: String(r.code),
    room: String(r.room),
    title: String(r.title),
    description: r.description ? String(r.description) : null,
    hostId: Number(r.host_id),
    status: String(r.status) as ExtStatus,
    spotlight:
      spot?.identity && (spot.source === "camera" || spot.source === "screen")
        ? { identity: spot.identity, source: spot.source }
        : null,
    startedAt: r.started_at ? new Date(r.started_at as string).toISOString() : null,
    endedAt: r.ended_at ? new Date(r.ended_at as string).toISOString() : null,
    createdAt: new Date(r.created_at as string).toISOString(),
  };
}

function mapGuest(r: Record<string, unknown>): ExternalGuest {
  return {
    id: Number(r.id),
    meetingId: Number(r.meeting_id),
    displayName: String(r.display_name),
    phone: String(r.phone),
    role: String(r.role) as ExtGuestRole,
    userId: r.user_id != null ? Number(r.user_id) : null,
    canSpeak: Boolean(r.can_speak),
    canVideo: Boolean(r.can_video),
    canScreen: Boolean(r.can_screen),
    banned: Boolean(r.banned),
    identity: guestIdentity(Number(r.id)),
    joinedAt: r.joined_at ? new Date(r.joined_at as string).toISOString() : null,
    leftAt: r.left_at ? new Date(r.left_at as string).toISOString() : null,
    attendedSeconds: Number(r.attended_seconds || 0),
    sessionStartedAt: r.session_started_at ? new Date(r.session_started_at as string).toISOString() : null,
    lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at as string).toISOString() : null,
  };
}

/** Sessiya boshlandi / qayta kirdi — har bir kirish alohida yoziladi */
export async function openGuestSession(guestId: number): Promise<void> {
  const { rows } = await pool.query(
    `SELECT id, meeting_id, session_started_at FROM external_guests WHERE id = $1 LIMIT 1`,
    [guestId],
  );
  const row = rows[0];
  if (!row) return;
  if (row.session_started_at) {
    await pool.query(`UPDATE external_guests SET last_seen_at = NOW(), left_at = NULL WHERE id = $1`, [guestId]);
    return;
  }
  await pool.query(
    `UPDATE external_guests
        SET session_started_at = NOW(),
            left_at = NULL,
            last_seen_at = NOW(),
            enter_count = COALESCE(enter_count, 0) + 1
      WHERE id = $1`,
    [guestId],
  );
  await pool.query(
    `INSERT INTO external_guest_sessions (meeting_id, guest_id, started_at)
     VALUES ($1, $2, NOW())`,
    [row.meeting_id, guestId],
  );
}

/** Chiqish / yakun — davomat soniyalarini yig‘adi */
export async function closeGuestSession(guestId: number): Promise<void> {
  const { rows } = await pool.query(
    `SELECT id, session_started_at FROM external_guests WHERE id = $1 LIMIT 1`,
    [guestId],
  );
  const row = rows[0];
  if (!row?.session_started_at) {
    await pool.query(
      `UPDATE external_guests SET left_at = COALESCE(left_at, NOW()), last_seen_at = NOW() WHERE id = $1`,
      [guestId],
    );
    return;
  }
  const { rows: durRows } = await pool.query(
    `SELECT GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - session_started_at)))::INT) AS sec
       FROM external_guests WHERE id = $1`,
    [guestId],
  );
  const sec = Number(durRows[0]?.sec || 0);
  await pool.query(
    `UPDATE external_guest_sessions
        SET ended_at = NOW(),
            duration_seconds = GREATEST(0, FLOOR(EXTRACT(EPOCH FROM (NOW() - started_at)))::INT)
      WHERE guest_id = $1 AND ended_at IS NULL`,
    [guestId],
  );
  await pool.query(
    `UPDATE external_guests
        SET attended_seconds = attended_seconds + $2,
            left_at = NOW(),
            session_started_at = NULL,
            last_seen_at = NOW(),
            leave_count = COALESCE(leave_count, 0) + 1
      WHERE id = $1`,
    [guestId, sec],
  );
}

export async function closeAllGuestSessions(meetingId: number): Promise<void> {
  await pool.query(
    `UPDATE external_guests
        SET session_started_at = COALESCE(session_started_at, joined_at)
      WHERE meeting_id = $1 AND session_started_at IS NULL AND left_at IS NULL`,
    [meetingId],
  );
  // Ochiq sessiya loglari yo‘q bo‘lsa — yaratib qo‘yamiz
  await pool.query(
    `INSERT INTO external_guest_sessions (meeting_id, guest_id, started_at)
     SELECT g.meeting_id, g.id, COALESCE(g.session_started_at, g.joined_at, NOW())
       FROM external_guests g
      WHERE g.meeting_id = $1
        AND g.session_started_at IS NOT NULL
        AND NOT EXISTS (
          SELECT 1 FROM external_guest_sessions s
           WHERE s.guest_id = g.id AND s.ended_at IS NULL
        )`,
    [meetingId],
  );
  const { rows } = await pool.query(
    `SELECT id FROM external_guests WHERE meeting_id = $1 AND session_started_at IS NOT NULL`,
    [meetingId],
  );
  for (const r of rows) {
    await closeGuestSession(Number(r.id));
  }
}

/** API javoblarida meeting maydonlari */
export function serializeMeeting(m: ExternalMeeting, extra?: Record<string, unknown>) {
  return {
    code: m.code,
    title: m.title,
    description: m.description,
    status: m.status,
    spotlight: m.spotlight,
    startedAt: m.startedAt,
    endedAt: m.endedAt,
    ...extra,
  };
}

export function serializeGuest(g: ExternalGuest) {
  return {
    id: g.id,
    displayName: g.displayName,
    phone: g.phone,
    role: g.role,
    userId: g.userId,
    canSpeak: g.canSpeak,
    canVideo: g.canVideo,
    canScreen: g.canScreen,
    identity: g.identity,
    joinedAt: g.joinedAt,
    leftAt: g.leftAt,
    attendedSeconds: g.attendedSeconds,
    meetingId: g.meetingId,
  };
}

export function externalMeetingUrl(code: string): string {
  return `${publicAppUrl().replace(/\/$/, "")}/tashqi/${code}`;
}

export async function loadExternalMeeting(code: string): Promise<ExternalMeeting | null> {
  await ensureExternalMeetingSchema();
  const { rows } = await pool.query(`SELECT * FROM external_meetings WHERE code = $1 LIMIT 1`, [code]);
  return rows[0] ? mapMeeting(rows[0]) : null;
}

export async function loadGuestByToken(token: string): Promise<ExternalGuest | null> {
  await ensureExternalMeetingSchema();
  const { rows } = await pool.query(`SELECT * FROM external_guests WHERE guest_token = $1 LIMIT 1`, [token]);
  return rows[0] ? mapGuest(rows[0]) : null;
}

export async function loadGuest(id: number): Promise<ExternalGuest | null> {
  const { rows } = await pool.query(`SELECT * FROM external_guests WHERE id = $1 LIMIT 1`, [id]);
  return rows[0] ? mapGuest(rows[0]) : null;
}

export function canManageExternal(meeting: ExternalMeeting, guest: ExternalGuest | null, userRole?: string | null): boolean {
  if (hasFullPlatformAccess(userRole)) return true;
  if (!guest) return false;
  if (guest.userId === meeting.hostId) return true;
  return guest.role === "host" || guest.role === "cohost";
}

async function ensureRoom(meeting: ExternalMeeting): Promise<void> {
  const rs = roomService();
  if (!rs) return;
  const metadata = JSON.stringify({
    kind: "external",
    title: meeting.title,
    hostId: meeting.hostId,
    spotlight: meeting.spotlight,
  });
  try {
    await rs.createRoom({
      name: meeting.room,
      emptyTimeout: 30 * 60,
      departureTimeout: 60,
      maxParticipants: 150,
      metadata,
    });
  } catch {
    try {
      await rs.updateRoomMetadata(meeting.room, metadata);
    } catch {
      /* ignore */
    }
  }
}

function sourcesFor(guest: ExternalGuest): TrackSource[] {
  const sources: TrackSource[] = [];
  if (guest.role === "host" || guest.role === "cohost") {
    return [TrackSource.MICROPHONE, TrackSource.CAMERA, TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO];
  }
  if (guest.canSpeak) sources.push(TrackSource.MICROPHONE);
  if (guest.canVideo) sources.push(TrackSource.CAMERA);
  if (guest.canScreen) sources.push(TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
  return sources;
}

async function issueToken(meeting: ExternalMeeting, guest: ExternalGuest): Promise<{ url: string; token: string; identity: string } | null> {
  const cfg = liveKitConfig();
  if (!cfg) return null;
  await ensureRoom(meeting);
  const sources = sourcesFor(guest);
  const at = new AccessToken(cfg.apiKey, cfg.apiSecret, {
    identity: guest.identity,
    name: guest.displayName,
    ttl: "8h",
    attributes: {
      gid: String(guest.id),
      role: guest.role,
      speak: guest.canSpeak || guest.role !== "participant" ? "1" : "0",
      video: guest.canVideo || guest.role !== "participant" ? "1" : "0",
      kind: "external",
    },
  });
  at.addGrant({
    roomJoin: true,
    room: meeting.room,
    canSubscribe: true,
    canPublishData: true,
    canPublish: sources.length > 0,
    canPublishSources: sources,
    canUpdateOwnMetadata: false,
  });
  return { url: cfg.url, token: await at.toJwt(), identity: guest.identity };
}

async function applyGuestPerms(meeting: ExternalMeeting, guest: ExternalGuest): Promise<void> {
  const rs = roomService();
  if (!rs) return;
  const sources = sourcesFor(guest);
  try {
    await rs.updateParticipant(meeting.room, guest.identity, {
      permission: {
        canSubscribe: true,
        canPublishData: true,
        canPublish: sources.length > 0,
        canPublishSources: sources,
      },
      attributes: {
        gid: String(guest.id),
        role: guest.role,
        speak: guest.canSpeak || guest.role !== "participant" ? "1" : "0",
        video: guest.canVideo || guest.role !== "participant" ? "1" : "0",
        kind: "external",
      },
    });
  } catch {
    /* not in room yet */
  }
}

async function sendData(meeting: ExternalMeeting, topic: string, payload: unknown, identities?: string[]): Promise<void> {
  const rs = roomService();
  if (!rs) return;
  try {
    await rs.sendData(meeting.room, new TextEncoder().encode(JSON.stringify(payload)), DataPacket_Kind.RELIABLE, {
      topic,
      destinationIdentities: identities,
    });
  } catch (err) {
    logger.warn({ err, code: meeting.code, topic }, "external-meeting sendData");
  }
}

export type HostCreateResult = {
  meeting: ExternalMeeting;
  link: string;
  guestToken: string;
  ticket: { url: string; token: string; identity: string };
};

export async function createExternalMeetingFull(opts: {
  hostId: number;
  hostName: string;
  title: string;
  description?: string | null;
}): Promise<HostCreateResult> {
  await ensureExternalMeetingSchema();
  if (!liveKitConfig()) throw new Error("LiveKit sozlanmagan");
  let code = "";
  for (let i = 0; i < 8; i++) {
    const candidate = newCode();
    const taken = await pool.query(`SELECT 1 FROM external_meetings WHERE code = $1 LIMIT 1`, [candidate]);
    if (!taken.rows.length) {
      code = candidate;
      break;
    }
  }
  if (!code) throw new Error("Kod yaratilmadi");
  const room = `ext_${code}`;
  const { rows } = await pool.query(
    `INSERT INTO external_meetings (code, room, title, description, host_id, status)
     VALUES ($1, $2, $3, $4, $5, 'live') RETURNING *`,
    [code, room, opts.title.trim().slice(0, 160), (opts.description || "").trim().slice(0, 800) || null, opts.hostId],
  );
  const meeting = mapMeeting(rows[0]!);
  const guestToken = newGuestToken();
  const { rows: gRows } = await pool.query(
    `INSERT INTO external_guests
       (meeting_id, display_name, phone, guest_token, role, user_id, can_speak, can_video, can_screen)
     VALUES ($1, $2, $3, $4, 'host', $5, TRUE, TRUE, TRUE)
     RETURNING *`,
    [meeting.id, opts.hostName.slice(0, 80), `host-${opts.hostId}`, guestToken, opts.hostId],
  );
  const hostGuest = mapGuest(gRows[0]!);
  await openGuestSession(hostGuest.id);
  const ticket = await issueToken(meeting, hostGuest);
  if (!ticket) throw new Error("LiveKit token yaratilmadi");
  return { meeting, link: externalMeetingUrl(code), guestToken, ticket };
}

export async function listExternalMeetings(hostId: number, all = false): Promise<ExternalMeeting[]> {
  await ensureExternalMeetingSchema();
  const { rows } = all
    ? await pool.query(`SELECT * FROM external_meetings ORDER BY created_at DESC LIMIT 100`)
    : await pool.query(`SELECT * FROM external_meetings WHERE host_id = $1 ORDER BY created_at DESC LIMIT 100`, [hostId]);
  return rows.map(mapMeeting);
}

export async function publicMeetingInfo(code: string): Promise<{
  code: string;
  title: string;
  description: string | null;
  status: ExtStatus;
  liveCount: number;
  serverReady: boolean;
} | null> {
  const meeting = await loadExternalMeeting(code);
  if (!meeting) return null;
  let liveCount = 0;
  const rs = roomService();
  if (rs) {
    try {
      const rooms = await rs.listRooms([meeting.room]);
      liveCount = rooms[0]?.numParticipants ?? 0;
    } catch {
      liveCount = 0;
    }
  }
  return {
    code: meeting.code,
    title: meeting.title,
    description: meeting.description,
    status: meeting.status,
    liveCount,
    serverReady: Boolean(liveKitConfig()),
  };
}

/** Admin/host: akkaunt ichidan (link formasiz) kirish */
export async function joinAsHostUser(opts: {
  code: string;
  userId: number;
  fullName: string;
  userRole?: string | null;
}): Promise<
  | { ok: true; guestToken: string; guest: ExternalGuest; meeting: ExternalMeeting; ticket: { url: string; token: string; identity: string } }
  | { ok: false; status: number; error: string }
> {
  const meeting = await loadExternalMeeting(opts.code);
  if (!meeting) return { ok: false, status: 404, error: "Suhbat topilmadi" };
  if (meeting.status === "ended" || meeting.status === "cancelled") {
    return { ok: false, status: 410, error: "Suhbat yakunlangan" };
  }
  if (!liveKitConfig()) return { ok: false, status: 503, error: "Media server tayyor emas" };
  if (meeting.hostId !== opts.userId && !hasFullPlatformAccess(opts.userRole)) {
    return { ok: false, status: 403, error: "Faqat tashkilotchi yoki admin kiradi" };
  }

  const existing = await pool.query(
    `SELECT * FROM external_guests WHERE meeting_id = $1 AND user_id = $2 AND banned = FALSE ORDER BY id DESC LIMIT 1`,
    [meeting.id, opts.userId],
  );
  let guest: ExternalGuest;
  let guestToken: string;
  if (existing.rows[0]) {
    guest = mapGuest(existing.rows[0]);
    guestToken = String(existing.rows[0].guest_token);
    await pool.query(
      `UPDATE external_guests
          SET display_name = $2, role = 'host', can_speak = TRUE, can_video = TRUE, can_screen = TRUE,
              last_seen_at = NOW(), left_at = NULL
        WHERE id = $1`,
      [guest.id, opts.fullName.slice(0, 80)],
    );
    guest = {
      ...guest,
      displayName: opts.fullName.slice(0, 80),
      role: "host",
      canSpeak: true,
      canVideo: true,
      canScreen: true,
    };
  } else {
    guestToken = newGuestToken();
    const { rows } = await pool.query(
      `INSERT INTO external_guests
         (meeting_id, display_name, phone, guest_token, role, user_id, can_speak, can_video, can_screen)
       VALUES ($1, $2, $3, $4, 'host', $5, TRUE, TRUE, TRUE) RETURNING *`,
      [meeting.id, opts.fullName.slice(0, 80), `host-${opts.userId}`, guestToken, opts.userId],
    );
    guest = mapGuest(rows[0]!);
  }
  await openGuestSession(guest.id);
  const ticket = await issueToken(meeting, guest);
  if (!ticket) return { ok: false, status: 503, error: "Kirish tokeni yaratilmadi" };
  return { ok: true, guestToken, guest, meeting, ticket };
}

export async function joinAsGuest(opts: {
  code: string;
  name: string;
  phone: string;
  /** Login bo‘lsa — host/admin huquqi beriladi (link+forma yo‘li) */
  userId?: number | null;
  userRole?: string | null;
}): Promise<
  | { ok: true; guestToken: string; guest: ExternalGuest; meeting: ExternalMeeting; ticket: { url: string; token: string; identity: string } }
  | { ok: false; status: number; error: string }
> {
  const meeting = await loadExternalMeeting(opts.code);
  if (!meeting) return { ok: false, status: 404, error: "Suhbat topilmadi" };
  if (meeting.status === "ended" || meeting.status === "cancelled") {
    return { ok: false, status: 410, error: "Suhbat yakunlangan" };
  }
  if (!liveKitConfig()) return { ok: false, status: 503, error: "Media server tayyor emas" };

  const name = String(opts.name || "").trim().slice(0, 80);
  const phone = normalizePhone(opts.phone);
  if (name.length < 2) return { ok: false, status: 400, error: "Ismni to‘liq kiriting" };
  if (!phone) return { ok: false, status: 400, error: "Telefon raqamini to‘g‘ri kiriting" };

  // Link+forma: host/admin login bo‘lsa moderator huquqi
  const asHost =
    (opts.userId != null && opts.userId === meeting.hostId) || hasFullPlatformAccess(opts.userRole);

  // Qayta kirish — shu telefon bilan
  const existing = await pool.query(
    `SELECT * FROM external_guests WHERE meeting_id = $1 AND phone = $2 AND banned = FALSE ORDER BY id DESC LIMIT 1`,
    [meeting.id, phone],
  );
  let guest: ExternalGuest;
  let guestToken: string;
  if (existing.rows[0]) {
    guest = mapGuest(existing.rows[0]);
    guestToken = String(existing.rows[0].guest_token);
    if (asHost) {
      await pool.query(
        `UPDATE external_guests
            SET display_name = $2, role = 'host', user_id = COALESCE($3, user_id),
                can_speak = TRUE, can_video = TRUE, can_screen = TRUE,
                last_seen_at = NOW(), left_at = NULL
          WHERE id = $1`,
        [guest.id, name, opts.userId ?? null],
      );
      guest = {
        ...guest,
        displayName: name,
        role: "host",
        userId: opts.userId ?? guest.userId,
        canSpeak: true,
        canVideo: true,
        canScreen: true,
      };
    } else {
      await pool.query(
        `UPDATE external_guests SET display_name = $2, last_seen_at = NOW(), left_at = NULL WHERE id = $1`,
        [guest.id, name],
      );
      guest.displayName = name;
    }
  } else if (asHost) {
    guestToken = newGuestToken();
    const { rows } = await pool.query(
      `INSERT INTO external_guests
         (meeting_id, display_name, phone, guest_token, role, user_id, can_speak, can_video, can_screen)
       VALUES ($1, $2, $3, $4, 'host', $5, TRUE, TRUE, TRUE) RETURNING *`,
      [meeting.id, name, phone, guestToken, opts.userId ?? null],
    );
    guest = mapGuest(rows[0]!);
  } else {
    guestToken = newGuestToken();
    const { rows } = await pool.query(
      `INSERT INTO external_guests (meeting_id, display_name, phone, guest_token, role)
       VALUES ($1, $2, $3, $4, 'participant') RETURNING *`,
      [meeting.id, name, phone, guestToken],
    );
    guest = mapGuest(rows[0]!);
  }

  await openGuestSession(guest.id);
  const ticket = await issueToken(meeting, guest);
  if (!ticket) return { ok: false, status: 503, error: "Kirish tokeni yaratilmadi" };
  return { ok: true, guestToken, guest, meeting, ticket };
}

export async function rejoinWithGuestToken(
  code: string,
  guestToken: string,
): Promise<
  | { ok: true; guest: ExternalGuest; meeting: ExternalMeeting; ticket: { url: string; token: string; identity: string } }
  | { ok: false; status: number; error: string }
> {
  const meeting = await loadExternalMeeting(code);
  if (!meeting) return { ok: false, status: 404, error: "Suhbat topilmadi" };
  if (meeting.status === "ended" || meeting.status === "cancelled") {
    return { ok: false, status: 410, error: "Suhbat yakunlangan" };
  }
  const guest = await loadGuestByToken(guestToken);
  if (!guest || guest.meetingId !== meeting.id) return { ok: false, status: 401, error: "Sessiya yaroqsiz" };
  if (guest.banned) return { ok: false, status: 403, error: "Siz chiqarib yuborilgansiz" };
  await openGuestSession(guest.id);
  const ticket = await issueToken(meeting, guest);
  if (!ticket) return { ok: false, status: 503, error: "Kirish tokeni yaratilmadi" };
  return { ok: true, guest, meeting, ticket };
}

export async function requestPermission(
  meeting: ExternalMeeting,
  guest: ExternalGuest,
  type: ExtReqType,
): Promise<{ ok: true; request: ExtPermRequest } | { ok: false; status: number; error: string }> {
  if (guest.banned) return { ok: false, status: 403, error: "Ruxsat yo‘q" };
  if (guest.role === "host" || guest.role === "cohost") {
    return { ok: false, status: 400, error: "Moderatorlarga so‘rov kerak emas" };
  }
  if (type === "speak" && guest.canSpeak) return { ok: false, status: 400, error: "Mikrofon allaqachon ruxsat etilgan" };
  if (type === "video" && guest.canVideo) return { ok: false, status: 400, error: "Kamera allaqachon ruxsat etilgan" };
  if (type === "screen" && guest.canScreen) return { ok: false, status: 400, error: "Ekran allaqachon ruxsat etilgan" };

  await pool.query(
    `UPDATE external_perm_requests SET status = 'cancelled', decided_at = NOW()
      WHERE meeting_id = $1 AND guest_id = $2 AND type = $3 AND status = 'pending'`,
    [meeting.id, guest.id, type],
  );
  const { rows } = await pool.query(
    `INSERT INTO external_perm_requests (meeting_id, guest_id, type) VALUES ($1, $2, $3) RETURNING *`,
    [meeting.id, guest.id, type],
  );
  const request: ExtPermRequest = {
    id: Number(rows[0].id),
    meetingId: meeting.id,
    guestId: guest.id,
    type,
    status: "pending",
    guestName: guest.displayName,
    guestPhone: guest.phone,
    createdAt: new Date(rows[0].created_at).toISOString(),
  };
  await sendData(meeting, "ext-mod", { type: "perm-request", request });
  return { ok: true, request };
}

export async function listPendingRequests(meetingId: number): Promise<ExtPermRequest[]> {
  const { rows } = await pool.query(
    `SELECT r.*, g.display_name, g.phone
       FROM external_perm_requests r
       JOIN external_guests g ON g.id = r.guest_id
      WHERE r.meeting_id = $1 AND r.status = 'pending'
      ORDER BY r.created_at ASC`,
    [meetingId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    meetingId: Number(r.meeting_id),
    guestId: Number(r.guest_id),
    type: r.type as ExtReqType,
    status: r.status as ExtReqStatus,
    guestName: String(r.display_name),
    guestPhone: String(r.phone),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function decidePermission(opts: {
  meeting: ExternalMeeting;
  actorGuest: ExternalGuest;
  actorRole?: string | null;
  requestId: number;
  decision: "approved" | "denied";
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!canManageExternal(opts.meeting, opts.actorGuest, opts.actorRole)) {
    return { ok: false, status: 403, error: "Faqat admin/moderator qaror qiladi" };
  }
  const { rows } = await pool.query(
    `SELECT * FROM external_perm_requests WHERE id = $1 AND meeting_id = $2 LIMIT 1`,
    [opts.requestId, opts.meeting.id],
  );
  const req = rows[0];
  if (!req) return { ok: false, status: 404, error: "So‘rov topilmadi" };
  if (req.status !== "pending") return { ok: false, status: 409, error: "So‘rov allaqachon yopilgan" };

  await pool.query(
    `UPDATE external_perm_requests SET status = $2, decided_at = NOW(), decided_by = $3 WHERE id = $1`,
    [opts.requestId, opts.decision, opts.actorGuest.userId || opts.actorGuest.id],
  );

  const guest = await loadGuest(Number(req.guest_id));
  if (!guest) return { ok: true };

  if (opts.decision === "approved") {
    if (req.type === "speak") {
      await pool.query(`UPDATE external_guests SET can_speak = TRUE WHERE id = $1`, [guest.id]);
      guest.canSpeak = true;
    } else if (req.type === "video") {
      await pool.query(`UPDATE external_guests SET can_speak = TRUE, can_video = TRUE WHERE id = $1`, [guest.id]);
      guest.canSpeak = true;
      guest.canVideo = true;
      // Asosiy ekranni faqat admin tanlaydi — ruxsat berish avtomatik spotlight qilmaydi
    } else if (req.type === "screen") {
      await pool.query(`UPDATE external_guests SET can_screen = TRUE WHERE id = $1`, [guest.id]);
      guest.canScreen = true;
    }
    await applyGuestPerms(opts.meeting, guest);
    await sendData(opts.meeting, "ext-mod", {
      type: "perm-approved",
      guestId: guest.id,
      requestType: req.type,
      identity: guest.identity,
    });
  } else {
    await sendData(opts.meeting, "ext-mod", {
      type: "perm-denied",
      guestId: guest.id,
      requestType: req.type,
      identity: guest.identity,
    });
  }
  return { ok: true };
}

export async function setSpotlight(
  meeting: ExternalMeeting,
  spotlight: { identity: string; source: "camera" | "screen" } | null,
): Promise<void> {
  await pool.query(`UPDATE external_meetings SET spotlight = $2, updated_at = NOW() WHERE id = $1`, [
    meeting.id,
    spotlight ? JSON.stringify(spotlight) : null,
  ]);
  meeting.spotlight = spotlight;
  const rs = roomService();
  if (rs) {
    try {
      await rs.updateRoomMetadata(
        meeting.room,
        JSON.stringify({ kind: "external", title: meeting.title, hostId: meeting.hostId, spotlight }),
      );
    } catch {
      /* ignore */
    }
  }
  await sendData(meeting, "ext-mod", { type: "spotlight", spotlight });
}

export async function revokeGuestMedia(
  meeting: ExternalMeeting,
  target: ExternalGuest,
  kind: "speak" | "video" | "screen" | "all",
): Promise<void> {
  if (kind === "speak" || kind === "all") {
    await pool.query(`UPDATE external_guests SET can_speak = FALSE WHERE id = $1`, [target.id]);
    target.canSpeak = false;
  }
  if (kind === "video" || kind === "all") {
    await pool.query(`UPDATE external_guests SET can_video = FALSE WHERE id = $1`, [target.id]);
    target.canVideo = false;
  }
  if (kind === "screen" || kind === "all") {
    await pool.query(`UPDATE external_guests SET can_screen = FALSE WHERE id = $1`, [target.id]);
    target.canScreen = false;
  }
  await applyGuestPerms(meeting, target);
  const rs = roomService();
  if (rs) {
    try {
      const p = await rs.getParticipant(meeting.room, target.identity);
      const sources: TrackSource[] = [];
      if (kind === "speak" || kind === "all") sources.push(TrackSource.MICROPHONE);
      if (kind === "video" || kind === "all") sources.push(TrackSource.CAMERA);
      if (kind === "screen" || kind === "all") sources.push(TrackSource.SCREEN_SHARE, TrackSource.SCREEN_SHARE_AUDIO);
      for (const t of p.tracks || []) {
        // mute by updating permissions is enough; also soft-mute via data
      }
      void p;
      void sources;
    } catch {
      /* ignore */
    }
  }
  if (meeting.spotlight?.identity === target.identity) {
    await setSpotlight(meeting, null);
  }
  await sendData(meeting, "ext-mod", { type: "media-revoked", guestId: target.id, kind, identity: target.identity });
}

export async function kickGuest(meeting: ExternalMeeting, target: ExternalGuest): Promise<void> {
  await closeGuestSession(target.id);
  await pool.query(
    `UPDATE external_guests SET banned = TRUE, can_speak = FALSE, can_video = FALSE, can_screen = FALSE, left_at = COALESCE(left_at, NOW()) WHERE id = $1`,
    [target.id],
  );
  await sendData(meeting, "ext-mod", { type: "kicked", guestId: target.id, identity: target.identity }, [target.identity]);
  const rs = roomService();
  if (rs) {
    try {
      await rs.removeParticipant(meeting.room, target.identity);
    } catch {
      /* ignore */
    }
  }
  if (meeting.spotlight?.identity === target.identity) await setSpotlight(meeting, null);
}

export async function makeCohost(meeting: ExternalMeeting, target: ExternalGuest, on: boolean): Promise<void> {
  if (target.role === "host") return;
  await pool.query(
    `UPDATE external_guests SET role = $2, can_speak = TRUE, can_video = TRUE, can_screen = TRUE WHERE id = $1`,
    [target.id, on ? "cohost" : "participant"],
  );
  target.role = on ? "cohost" : "participant";
  if (!on) {
    target.canSpeak = false;
    target.canVideo = false;
    target.canScreen = false;
    await pool.query(`UPDATE external_guests SET can_speak = FALSE, can_video = FALSE, can_screen = FALSE WHERE id = $1`, [target.id]);
  }
  await applyGuestPerms(meeting, { ...target, role: on ? "cohost" : "participant", canSpeak: on, canVideo: on, canScreen: on });
  await sendData(meeting, "ext-mod", { type: on ? "cohost-granted" : "cohost-removed", guestId: target.id, identity: target.identity });
}

export async function endExternalMeeting(meeting: ExternalMeeting): Promise<void> {
  await closeAllGuestSessions(meeting.id);
  await pool.query(`UPDATE external_meetings SET status = 'ended', ended_at = NOW(), updated_at = NOW() WHERE id = $1`, [meeting.id]);
  meeting.status = "ended";
  meeting.endedAt = new Date().toISOString();
  await sendData(meeting, "ext-mod", { type: "ended" });
  const rs = roomService();
  if (rs) {
    try {
      await rs.deleteRoom(meeting.room);
    } catch {
      /* ignore */
    }
  }
}

export type ExtVisit = {
  startedAt: string;
  endedAt: string | null;
  durationSeconds: number;
};

export type ExtReportRow = {
  id: number;
  displayName: string;
  phone: string;
  role: ExtGuestRole;
  accountType: "platform" | "guest";
  joinedAt: string | null;
  leftAt: string | null;
  attendedSeconds: number;
  joinedAfterMeetingSeconds: number;
  enterCount: number;
  leaveCount: number;
  reentryCount: number;
  airSharePercent: number;
  visits: ExtVisit[];
};

export type ExtMeetingReport = {
  meeting: ExternalMeeting;
  hostName: string;
  durationSeconds: number;
  guests: ExtReportRow[];
  messages: { id: number; guestId: number | null; name: string; text: string; createdAt: string }[];
  totals: {
    participants: number;
    admins: number;
    guests: number;
    totalAttendedSeconds: number;
    avgAttendedSeconds: number;
    totalEnters: number;
    totalReentries: number;
  };
};

function phoneForReport(phone: string): string {
  const p = String(phone || "").trim();
  if (!p || p.startsWith("host-")) return "—";
  return p;
}

export async function buildExternalMeetingReport(code: string): Promise<ExtMeetingReport | null> {
  await ensureExternalMeetingSchema();
  const meeting = await loadExternalMeeting(code);
  if (!meeting) return null;
  const { rows: hostRows } = await pool.query(`SELECT full_name FROM users WHERE id = $1`, [meeting.hostId]);
  const hostName = String(hostRows[0]?.full_name || "Admin");
  const { rows: allRows } = await pool.query(
    `SELECT * FROM external_guests WHERE meeting_id = $1 ORDER BY
       CASE role WHEN 'host' THEN 0 WHEN 'cohost' THEN 1 ELSE 2 END, joined_at ASC`,
    [meeting.id],
  );
  const allGuests = allRows.map(mapGuest);
  const startedMs = meeting.startedAt ? new Date(meeting.startedAt).getTime() : Date.now();
  const endedMs = meeting.endedAt ? new Date(meeting.endedAt).getTime() : Date.now();
  const durationSeconds = Math.max(0, Math.floor((endedMs - startedMs) / 1000));

  const { rows: sessionRows } = await pool.query(
    `SELECT guest_id, started_at, ended_at, duration_seconds
       FROM external_guest_sessions
      WHERE meeting_id = $1
      ORDER BY started_at ASC`,
    [meeting.id],
  );
  const visitsByGuest = new Map<number, ExtVisit[]>();
  for (const s of sessionRows) {
    const gid = Number(s.guest_id);
    const startedAt = new Date(s.started_at as string).toISOString();
    const endedAt = s.ended_at ? new Date(s.ended_at as string).toISOString() : meeting.endedAt;
    let durationSecondsVisit = Number(s.duration_seconds || 0);
    if (!durationSecondsVisit && startedAt) {
      const end = endedAt ? new Date(endedAt).getTime() : endedMs;
      durationSecondsVisit = Math.max(0, Math.floor((end - new Date(startedAt).getTime()) / 1000));
    }
    const list = visitsByGuest.get(gid) || [];
    list.push({ startedAt, endedAt, durationSeconds: durationSecondsVisit });
    visitsByGuest.set(gid, list);
  }

  const guests: ExtReportRow[] = allGuests.map((g) => {
    let visits = visitsByGuest.get(g.id) || [];
    // Eski ma’lumot: sessiya log yo‘q bo‘lsa — bitta tashrif qilib hisoblaymiz
    if (!visits.length && g.joinedAt) {
      const endIso = g.leftAt || meeting.endedAt;
      const end = endIso ? new Date(endIso).getTime() : endedMs;
      const dur = Math.max(0, Math.floor((end - new Date(g.joinedAt).getTime()) / 1000));
      visits = [{ startedAt: g.joinedAt, endedAt: endIso, durationSeconds: dur }];
    }

    let attended = visits.reduce((s, v) => s + v.durationSeconds, 0);
    if (attended === 0) {
      attended = g.attendedSeconds || 0;
      if (g.sessionStartedAt) {
        const end = meeting.endedAt ? new Date(meeting.endedAt).getTime() : Date.now();
        attended += Math.max(0, Math.floor((end - new Date(g.sessionStartedAt).getTime()) / 1000));
      } else if (attended === 0 && g.joinedAt) {
        const end = g.leftAt ? new Date(g.leftAt).getTime() : endedMs;
        attended = Math.max(0, Math.floor((end - new Date(g.joinedAt).getTime()) / 1000));
      }
    }

    const firstJoin = visits[0]?.startedAt || g.joinedAt;
    const lastLeave = visits[visits.length - 1]?.endedAt || g.leftAt || meeting.endedAt;
    const joinedMs = firstJoin ? new Date(firstJoin).getTime() : startedMs;
    const joinedAfterMeetingSeconds = Math.max(0, Math.floor((joinedMs - startedMs) / 1000));
    const enterCount = Math.max(Number((allRows.find((r) => Number(r.id) === g.id) as { enter_count?: number } | undefined)?.enter_count || 0), visits.length, 1);
    const leaveCount = Math.max(
      Number((allRows.find((r) => Number(r.id) === g.id) as { leave_count?: number } | undefined)?.leave_count || 0),
      visits.filter((v) => v.endedAt).length,
    );
    const reentryCount = Math.max(0, enterCount - 1);

    return {
      id: g.id,
      displayName: g.displayName,
      phone: phoneForReport(g.phone),
      role: g.role,
      accountType: g.userId != null || (g.phone || "").startsWith("host-") ? "platform" : "guest",
      joinedAt: firstJoin,
      leftAt: lastLeave,
      attendedSeconds: attended,
      joinedAfterMeetingSeconds,
      enterCount,
      leaveCount,
      reentryCount,
      airSharePercent: durationSeconds > 0 ? Math.min(100, Math.round((attended / durationSeconds) * 100)) : 0,
      visits,
    };
  });

  const totalAttendedSeconds = guests.reduce((s, g) => s + g.attendedSeconds, 0);
  const messages = await listMessages(meeting.id);
  return {
    meeting,
    hostName,
    durationSeconds,
    guests,
    messages,
    totals: {
      participants: guests.length,
      admins: guests.filter((g) => g.role === "host" || g.role === "cohost").length,
      guests: guests.filter((g) => g.role === "participant").length,
      totalAttendedSeconds,
      avgAttendedSeconds: guests.length ? Math.round(totalAttendedSeconds / guests.length) : 0,
      totalEnters: guests.reduce((s, g) => s + g.enterCount, 0),
      totalReentries: guests.reduce((s, g) => s + g.reentryCount, 0),
    },
  };
}

export async function canDownloadExternalReport(opts: {
  meeting: ExternalMeeting;
  userId?: number | null;
  userRole?: string | null;
  guest?: ExternalGuest | null;
}): Promise<boolean> {
  if (opts.guest && opts.guest.meetingId === opts.meeting.id) {
    if (opts.guest.role === "host" || opts.guest.role === "cohost") return true;
  }
  if (opts.userId != null && opts.userId === opts.meeting.hostId) return true;
  if (hasFullPlatformAccess(opts.userRole)) return true;
  if (opts.userId != null) {
    const { rows } = await pool.query(
      `SELECT 1 FROM external_guests
        WHERE meeting_id = $1 AND user_id = $2 AND role IN ('host','cohost')
        LIMIT 1`,
      [opts.meeting.id, opts.userId],
    );
    if (rows[0]) return true;
  }
  return false;
}

export async function listGuests(meetingId: number): Promise<ExternalGuest[]> {
  const { rows } = await pool.query(
    `SELECT * FROM external_guests WHERE meeting_id = $1 AND banned = FALSE ORDER BY
       CASE role WHEN 'host' THEN 0 WHEN 'cohost' THEN 1 ELSE 2 END, joined_at ASC`,
    [meetingId],
  );
  return rows.map(mapGuest);
}

export async function listMessages(meetingId: number, afterId = 0): Promise<{ id: number; guestId: number | null; name: string; text: string; createdAt: string }[]> {
  const { rows } = await pool.query(
    `SELECT m.id, m.guest_id, m.text, m.created_at, COALESCE(g.display_name, 'Ishtirokchi') AS name
       FROM external_messages m
       LEFT JOIN external_guests g ON g.id = m.guest_id
      WHERE m.meeting_id = $1 AND m.id > $2
      ORDER BY m.id ASC
      LIMIT 200`,
    [meetingId, afterId],
  );
  return rows.map((r) => ({
    id: Number(r.id),
    guestId: r.guest_id != null ? Number(r.guest_id) : null,
    name: String(r.name),
    text: String(r.text),
    createdAt: new Date(r.created_at).toISOString(),
  }));
}

export async function postMessage(meeting: ExternalMeeting, guest: ExternalGuest, text: string): Promise<{ id: number }> {
  const body = String(text || "").trim().slice(0, 1000);
  if (!body) throw new Error("Xabar bo‘sh");
  const { rows } = await pool.query(
    `INSERT INTO external_messages (meeting_id, guest_id, text) VALUES ($1, $2, $3) RETURNING id`,
    [meeting.id, guest.id, body],
  );
  const msg = {
    id: Number(rows[0].id),
    guestId: guest.id,
    name: guest.displayName,
    text: body,
    createdAt: new Date().toISOString(),
  };
  await sendData(meeting, "ext-chat", { type: "message", message: msg });
  return { id: msg.id };
}

export async function liveParticipantIdentities(meeting: ExternalMeeting): Promise<string[]> {
  const rs = roomService();
  if (!rs) return [];
  try {
    const parts: ParticipantInfo[] = await rs.listParticipants(meeting.room);
    return parts.map((p) => p.identity);
  } catch {
    return [];
  }
}
