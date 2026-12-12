export type ExtMeetingStatus = "scheduled" | "live" | "ended" | "cancelled";
export type ExtGuestRole = "host" | "cohost" | "participant";
export type ExtReqType = "speak" | "video" | "screen";

export type ExtMeeting = {
  id?: number;
  code: string;
  title: string;
  description: string | null;
  status: ExtMeetingStatus;
  spotlight: { identity: string; source: "camera" | "screen" } | null;
  link?: string;
  hostId?: number;
  startedAt?: string | null;
  endedAt?: string | null;
  createdAt?: string;
  isHost?: boolean;
};

export type ExtGuest = {
  id: number;
  displayName: string;
  phone?: string;
  role: ExtGuestRole;
  canSpeak: boolean;
  canVideo: boolean;
  canScreen: boolean;
  identity: string;
  meetingId?: number;
  userId?: number | null;
  banned?: boolean;
  joinedAt?: string | null;
};

export type ExtPermRequest = {
  id: number;
  meetingId: number;
  guestId: number;
  type: ExtReqType;
  status: string;
  guestName: string;
  guestPhone: string;
  createdAt: string;
};

export type ExtMessage = {
  id: number;
  guestId: number | null;
  name: string;
  text: string;
  createdAt: string;
};

export type ExtTicket = { url: string; token: string; identity: string };

async function readError(res: Response): Promise<string> {
  try {
    const data = (await res.json()) as { error?: string };
    return data.error || res.statusText || "Xatolik";
  } catch {
    return res.statusText || "Xatolik";
  }
}

async function api<T>(path: string, init?: RequestInit & { guestToken?: string }): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...(init?.body ? { "Content-Type": "application/json" } : {}),
    ...(init?.headers as Record<string, string> | undefined),
  };
  if (init?.guestToken) headers["X-Guest-Token"] = init.guestToken;
  const res = await fetch(`/api${path}`, {
    credentials: "include",
    ...init,
    headers,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((body as { error?: string }).error || (await readError(res)));
  return body as T;
}

export const externalApi = {
  list: () => api<{ serverReady: boolean; items: ExtMeeting[] }>("/external-meetings"),
  create: (title: string, description: string) =>
    api<{ meeting: ExtMeeting; link: string; guestToken: string; ticket: ExtTicket }>("/external-meetings", {
      method: "POST",
      body: JSON.stringify({ title, description }),
    }),
  info: (code: string) =>
    api<{
      code: string;
      title: string;
      description: string | null;
      status: ExtMeetingStatus;
      liveCount: number;
      serverReady: boolean;
    }>(`/external-meetings/${code}/info`),
  join: (code: string, name: string, phone: string) =>
    api<{
      guestToken: string;
      guest: ExtGuest;
      meeting: ExtMeeting;
      ticket: ExtTicket;
    }>(`/external-meetings/${code}/join`, {
      method: "POST",
      body: JSON.stringify({ name, phone }),
    }),
  /** Faqat admin/host — akkaunt ichidan */
  hostJoin: (code: string) =>
    api<{
      guestToken: string;
      guest: ExtGuest;
      meeting: ExtMeeting;
      ticket: ExtTicket;
    }>(`/external-meetings/${code}/host-join`, {
      method: "POST",
      body: "{}",
    }),
  rejoin: (code: string, guestToken: string) =>
    api<{
      guest: ExtGuest;
      meeting: ExtMeeting;
      ticket: ExtTicket;
      pendingRequests: ExtPermRequest[];
    }>(`/external-meetings/${code}/rejoin`, {
      method: "POST",
      guestToken,
      body: JSON.stringify({ guestToken }),
    }),
  state: (code: string, guestToken: string) =>
    api<{
      meeting: ExtMeeting;
      me: ExtGuest;
      guests: ExtGuest[];
      liveIdentities: string[];
      pendingRequests: ExtPermRequest[];
      messages: ExtMessage[];
    }>(`/external-meetings/${code}/state`, { guestToken }),
  request: (code: string, guestToken: string, type: ExtReqType) =>
    api<{ request: ExtPermRequest }>(`/external-meetings/${code}/request`, {
      method: "POST",
      guestToken,
      body: JSON.stringify({ type, guestToken }),
    }),
  decide: (code: string, guestToken: string, requestId: number, decision: "approved" | "denied") =>
    api<{ ok: boolean; pendingRequests: ExtPermRequest[] }>(
      `/external-meetings/${code}/requests/${requestId}/decide`,
      {
        method: "POST",
        guestToken,
        body: JSON.stringify({ decision, guestToken }),
      },
    ),
  mod: (code: string, guestToken: string, action: string, guestId = 0) =>
    api<{ ok: boolean; guests: ExtGuest[]; spotlight: ExtMeeting["spotlight"] }>(
      `/external-meetings/${code}/mod`,
      {
        method: "POST",
        guestToken,
        body: JSON.stringify({ action, guestId, guestToken }),
      },
    ),
  messages: (code: string, guestToken: string, after = 0) =>
    api<{ messages: ExtMessage[] }>(`/external-meetings/${code}/messages?after=${after}`, { guestToken }),
  sendMessage: (code: string, guestToken: string, text: string) =>
    api<{ id: number }>(`/external-meetings/${code}/messages`, {
      method: "POST",
      guestToken,
      body: JSON.stringify({ text, guestToken }),
    }),
  end: (code: string, guestToken?: string | null) =>
    api<{ ok: boolean }>(`/external-meetings/${code}/end`, {
      method: "POST",
      guestToken: guestToken || undefined,
      body: JSON.stringify(guestToken ? { guestToken } : {}),
    }),
  leave: (code: string, guestToken: string) =>
    api<{ ok: boolean }>(`/external-meetings/${code}/leave`, {
      method: "POST",
      guestToken,
      body: JSON.stringify({ guestToken }),
    }),
  reportUrl: (code: string) => `/api/external-meetings/${encodeURIComponent(code)}/report.pdf`,
  async downloadReport(code: string, guestToken?: string | null) {
    const headers: Record<string, string> = { Accept: "application/pdf" };
    if (guestToken) headers["X-Guest-Token"] = guestToken;
    const res = await fetch(this.reportUrl(code), { credentials: "include", headers });
    if (!res.ok) {
      let msg = "Hisobot yuklanmadi";
      try {
        const data = (await res.json()) as { error?: string };
        if (data.error) msg = data.error;
      } catch {
        /* ignore */
      }
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tashqi_suhbat_${code}.pdf`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

export function guestTokenKey(code: string) {
  return `ext-meet-token:${code}`;
}
