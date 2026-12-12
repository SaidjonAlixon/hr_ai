import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Room,
  RoomEvent,
  Track,
  VideoPresets,
  ScreenSharePresets,
  VideoQuality,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Participant,
} from "livekit-client";
import {
  CheckCircle2,
  Hand,
  LayoutGrid,
  Loader2,
  LogOut,
  Maximize2,
  MessageSquare,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  Phone,
  PhoneOff,
  Pin,
  Send,
  Shield,
  Signal,
  Star,
  User,
  Users,
  Video,
  VideoOff,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  externalApi,
  guestTokenKey,
  type ExtGuest,
  type ExtGuestRole,
  type ExtMeeting,
  type ExtMessage,
  type ExtPermRequest,
  type ExtTicket,
} from "@/lib/external-meeting-api";

type Phase = "loading" | "form" | "connecting" | "in" | "ended" | "error";
type SidePanel = "people" | "chat";
type StagePage = "main" | "gallery";
type MediaTile = {
  key: string;
  identity: string;
  guestId: number | null;
  name: string;
  source: "camera" | "screen";
  track: RemoteTrack | MediaStreamTrack;
};

function roleLabel(role: ExtGuestRole): string {
  if (role === "host") return "Admin";
  if (role === "cohost") return "Yordamchi";
  return "Ishtirokchi";
}

function accountLabel(g: ExtGuest): string {
  if (g.userId != null || (g.phone || "").startsWith("host-")) return "Platforma akkaunti";
  return "Mehmon";
}

function phoneLabel(g: ExtGuest): string {
  const p = (g.phone || "").trim();
  if (!p || p.startsWith("host-")) return "—";
  if (/^998\d{9}$/.test(p)) {
    return `+998 ${p.slice(3, 5)} ${p.slice(5, 8)} ${p.slice(8, 10)} ${p.slice(10, 12)}`;
  }
  return p;
}

/** +998 XX XXX XX XX — faqat 9 ta qo‘shimcha raqam */
function formatUzPhoneInput(raw: string): string {
  let d = String(raw || "").replace(/\D/g, "");
  if (d.startsWith("998")) d = d.slice(3);
  d = d.slice(0, 9);
  let out = "+998";
  if (d.length > 0) out += ` ${d.slice(0, 2)}`;
  if (d.length > 2) out += ` ${d.slice(2, 5)}`;
  if (d.length > 5) out += ` ${d.slice(5, 7)}`;
  if (d.length > 7) out += ` ${d.slice(7, 9)}`;
  return out;
}

function isValidUzPhone(raw: string): boolean {
  return /^998\d{9}$/.test(String(raw || "").replace(/\D/g, ""));
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "?";
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] || ""}${parts[1]![0] || ""}`.toUpperCase();
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function AudioSink({ track }: { track: RemoteTrack }) {
  const ref = useRef<HTMLAudioElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => track.detach(el);
  }, [track]);
  return <audio ref={ref} autoPlay playsInline />;
}

function VideoTile({
  track,
  name,
  large,
}: {
  track: RemoteTrack | MediaStreamTrack | null;
  name: string;
  large?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || !track) return;
    if ("attach" in track && typeof track.attach === "function") {
      track.attach(el);
      return () => track.detach(el);
    }
    el.srcObject = new MediaStream([track as MediaStreamTrack]);
    return () => {
      el.srcObject = null;
    };
  }, [track]);
  return (
    <div className={cn("relative overflow-hidden bg-black", large ? "h-full w-full" : "h-28 w-40 rounded-xl")}>
      {track ? (
        <video ref={ref} className="h-full w-full object-contain" autoPlay playsInline muted />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-white/40">
          <User className="h-10 w-10" />
        </div>
      )}
      <div className="absolute bottom-2 left-2 rounded-lg bg-black/60 px-2 py-0.5 text-[10px] font-medium text-white backdrop-blur-sm sm:bottom-3 sm:left-3 sm:px-2.5 sm:py-1 sm:text-[11px]">
        {name}
      </div>
    </div>
  );
}

export default function TashqiMeetingPage({ params }: { params?: { code?: string } }) {
  const code = String(params?.code || "").toUpperCase();
  const [phase, setPhase] = useState<Phase>("loading");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<{ title: string; description: string | null; status: string; liveCount: number } | null>(
    null,
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("+998");
  const [joining, setJoining] = useState(false);

  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [me, setMe] = useState<ExtGuest | null>(null);
  const [meeting, setMeeting] = useState<ExtMeeting | null>(null);
  const [guests, setGuests] = useState<ExtGuest[]>([]);
  const [liveIdentities, setLiveIdentities] = useState<string[]>([]);
  const [requests, setRequests] = useState<ExtPermRequest[]>([]);
  const [messages, setMessages] = useState<ExtMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [tick, setTick] = useState(0);
  const [sideOpen, setSideOpen] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(min-width: 1024px)").matches : true,
  );
  const [sidePanel, setSidePanel] = useState<SidePanel>("people");
  const [stagePage, setStagePage] = useState<StagePage>("main");
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [cssFullscreen, setCssFullscreen] = useState(false);
  const [ending, setEnding] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const roomRef = useRef<Room | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  const isManager = me?.role === "host" || me?.role === "cohost";
  const isHostAdmin = me?.role === "host";
  const connectedCount = useMemo(() => {
    const set = new Set(liveIdentities);
    return guests.filter((g) => set.has(g.identity)).length || (phase === "in" ? 1 : 0);
  }, [guests, liveIdentities, phase]);

  const liveMs = meeting?.startedAt ? Math.max(0, now - new Date(meeting.startedAt).getTime()) : 0;

  useEffect(() => {
    if (phase !== "in") return;
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const i = await externalApi.info(code);
        if (cancelled) return;
        setInfo(i);
        if (i.status === "ended" || i.status === "cancelled") {
          setPhase("ended");
          return;
        }
        const saved = localStorage.getItem(guestTokenKey(code));
        if (saved) {
          try {
            const re = await externalApi.rejoin(code, saved);
            if (cancelled) return;
            setGuestToken(saved);
            setMe(re.guest);
            setMeeting(re.meeting);
            setRequests(re.pendingRequests || []);
            await enterRoom(re.ticket, saved, re.guest, re.meeting);
            return;
          } catch {
            localStorage.removeItem(guestTokenKey(code));
          }
        }
        try {
          const host = await externalApi.hostJoin(code);
          if (cancelled) return;
          localStorage.setItem(guestTokenKey(code), host.guestToken);
          await enterRoom(host.ticket, host.guestToken, host.guest, host.meeting);
          return;
        } catch {
          /* mehmon formasi */
        }
        setPhase("form");
      } catch (e) {
        if (!cancelled) {
          setError((e as Error).message);
          setPhase("error");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  const refreshState = useCallback(async (token: string) => {
    const st = await externalApi.state(code, token);
    setMeeting(st.meeting);
    setMe(st.me);
    setGuests(st.guests);
    setLiveIdentities(st.liveIdentities || []);
    setRequests(st.pendingRequests);
    setMessages(st.messages);
  }, [code]);

  const enterRoom = useCallback(
    async (ticket: ExtTicket, token: string, guest: ExtGuest, meet: ExtMeeting) => {
      setPhase("connecting");
      // Uzluksiz va tiniq efir: RED ovoz, simulcast, ekran ulashish uchun yuqori bitrate
      const r = new Room({
        adaptiveStream: true,
        dynacast: true,
        disconnectOnPageLeave: true,
        videoCaptureDefaults: { resolution: VideoPresets.h720.resolution },
        audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        publishDefaults: {
          simulcast: true,
          videoEncoding: { maxBitrate: 1_200_000, maxFramerate: 30 },
          videoSimulcastLayers: [VideoPresets.h180, VideoPresets.h360],
          screenShareEncoding: { maxBitrate: 2_500_000, maxFramerate: 30 },
          screenShareSimulcastLayers: [ScreenSharePresets.h720fps5],
          degradationPreference: "maintain-resolution",
          dtx: false,
          red: true,
        },
      });
      roomRef.current = r;
      setRoom(r);

      const bump = () => setTick((x) => x + 1);
      r.on(RoomEvent.TrackSubscribed, bump);
      r.on(RoomEvent.TrackUnsubscribed, bump);
      r.on(RoomEvent.TrackMuted, bump);
      r.on(RoomEvent.TrackUnmuted, bump);
      r.on(RoomEvent.ParticipantConnected, bump);
      r.on(RoomEvent.ParticipantDisconnected, bump);
      r.on(RoomEvent.LocalTrackPublished, bump);
      r.on(RoomEvent.LocalTrackUnpublished, bump);
      r.on(RoomEvent.RoomMetadataChanged, bump);
      r.on(RoomEvent.DataReceived, (payload, _p, _k, topic) => {
        try {
          const data = JSON.parse(new TextDecoder().decode(payload));
          if (topic === "ext-chat" && data?.message) {
            setMessages((prev) => (prev.some((m) => m.id === data.message.id) ? prev : [...prev, data.message]));
          }
          if (topic === "ext-mod") {
            if (data?.type === "ended") {
              setPhase("ended");
              void r.disconnect();
              return;
            }
            if (data?.type === "kicked" && data.identity === guest.identity) {
              setError("Siz suhbatdan chiqarib yuborildingiz");
              setPhase("error");
              void r.disconnect();
              return;
            }
            if (data?.type === "perm-approved" && data.identity === guest.identity) {
              setMe((prev) =>
                prev
                  ? {
                      ...prev,
                      canSpeak: data.requestType === "speak" || data.requestType === "video" ? true : prev.canSpeak,
                      canVideo: data.requestType === "video" ? true : prev.canVideo,
                      canScreen: data.requestType === "screen" ? true : prev.canScreen,
                    }
                  : prev,
              );
            }
            if (data?.type === "media-revoked" && data.identity === guest.identity) {
              void r.localParticipant.setMicrophoneEnabled(false);
              void r.localParticipant.setCameraEnabled(false);
              void r.localParticipant.setScreenShareEnabled(false);
              setMe((prev) =>
                prev
                  ? {
                      ...prev,
                      canSpeak: data.kind === "speak" || data.kind === "all" ? false : prev.canSpeak,
                      canVideo: data.kind === "video" || data.kind === "all" ? false : prev.canVideo,
                      canScreen: data.kind === "screen" || data.kind === "all" ? false : prev.canScreen,
                    }
                  : prev,
              );
            }
            if (data?.type === "spotlight") {
              setMeeting((prev) => (prev ? { ...prev, spotlight: data.spotlight ?? null } : prev));
            }
            void refreshState(token);
          }
        } catch {
          /* ignore */
        }
      });

      await r.connect(ticket.url, ticket.token, { autoSubscribe: true });
      await r.localParticipant.setMicrophoneEnabled(false);
      await r.localParticipant.setCameraEnabled(false);
      setGuestToken(token);
      setMe(guest);
      setMeeting(meet);
      await refreshState(token);
      setPhase("in");
    },
    [refreshState],
  );

  useEffect(() => {
    return () => {
      void roomRef.current?.disconnect();
    };
  }, []);

  useEffect(() => {
    if (phase !== "in" || !guestToken) return;
    const id = window.setInterval(() => void refreshState(guestToken).catch(() => {}), 8_000);
    return () => window.clearInterval(id);
  }, [phase, guestToken, refreshState]);

  useEffect(() => {
    const onFs = () => {
      const native = Boolean(document.fullscreenElement);
      setIsFullscreen(native || cssFullscreen);
      if (!native && !cssFullscreen) setIsFullscreen(false);
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, [cssFullscreen]);

  useEffect(() => {
    setIsFullscreen(Boolean(document.fullscreenElement) || cssFullscreen);
  }, [cssFullscreen]);

  async function toggleFullscreen() {
    // CSS overlay — iOS/Safari ham to‘liq keng ekran
    if (cssFullscreen || document.fullscreenElement) {
      setCssFullscreen(false);
      try {
        if (document.fullscreenElement) await document.exitFullscreen();
      } catch {
        /* ignore */
      }
      setIsFullscreen(false);
      return;
    }
    const el = stageRef.current;
    setSideOpen(false);
    setStagePage("main");
    try {
      if (el && typeof el.requestFullscreen === "function") {
        await el.requestFullscreen();
        setIsFullscreen(true);
        return;
      }
    } catch {
      /* CSS fallback */
    }
    // Video element webkitEnterFullscreen (iOS)
    try {
      const vid = el?.querySelector("video") as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
      if (vid?.webkitEnterFullscreen) {
        vid.webkitEnterFullscreen();
        return;
      }
    } catch {
      /* ignore */
    }
    setCssFullscreen(true);
    setIsFullscreen(true);
  }

  async function setAsMain(guestId: number | null, source: "camera" | "screen") {
    if (!guestToken || !isManager || guestId == null) return;
    const action = source === "screen" ? "spotlight-screen" : "spotlight-camera";
    const res = await externalApi.mod(code, guestToken, action, guestId);
    setMeeting((prev) => (prev ? { ...prev, spotlight: res.spotlight } : prev));
  }

  async function clearMain() {
    if (!guestToken || !isManager) return;
    const res = await externalApi.mod(code, guestToken, "spotlight-clear");
    setMeeting((prev) => (prev ? { ...prev, spotlight: res.spotlight } : prev));
  }

  async function handleJoin() {
    setJoining(true);
    setError(null);
    try {
      const res = await externalApi.join(code, name, phone);
      localStorage.setItem(guestTokenKey(code), res.guestToken);
      await enterRoom(res.ticket, res.guestToken, res.guest, res.meeting);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setJoining(false);
    }
  }

  const guestByIdentity = useMemo(() => {
    const map = new Map<string, ExtGuest>();
    for (const g of guests) map.set(g.identity, g);
    return map;
  }, [guests]);

  /** Barcha ulashilgan kamera/ekranlar — alohida oynalar */
  const mediaTiles = useMemo((): MediaTile[] => {
    if (!room) return [];
    const all: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    const out: MediaTile[] = [];
    for (const p of all) {
      const g = guestByIdentity.get(p.identity);
      const guestId = g?.id ?? (me?.identity === p.identity ? me.id : null);
      const baseName = g?.displayName || (me?.identity === p.identity ? me.displayName : null) || p.name || "Ishtirokchi";
      for (const pub of p.trackPublications.values()) {
        if (!pub.track || pub.isMuted) continue;
        if (pub.source === Track.Source.Camera) {
          out.push({
            key: `${p.identity}-cam`,
            identity: p.identity,
            guestId,
            name: baseName,
            source: "camera",
            track: pub.track as RemoteTrack,
          });
        } else if (pub.source === Track.Source.ScreenShare) {
          out.push({
            key: `${p.identity}-screen`,
            identity: p.identity,
            guestId,
            name: `${baseName} · ekran`,
            source: "screen",
            track: pub.track as RemoteTrack,
          });
        }
      }
    }
    return out;
  }, [room, guestByIdentity, me, tick]);

  /** Faqat admin belgilagan asosiy — avtomatik o‘zgarmaydi */
  const mainTile = useMemo(() => {
    const meta = meeting?.spotlight;
    if (!meta?.identity) return null;
    return (
      mediaTiles.find((t) => t.identity === meta.identity && t.source === meta.source) ||
      null
    );
  }, [mediaTiles, meeting?.spotlight]);

  /** Asosiy efir — eng yuqori sifat */
  useEffect(() => {
    if (!room || !mainTile) return;
    const all: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    const p = all.find((x) => x.identity === mainTile.identity);
    if (!p || p === room.localParticipant) return;
    for (const pub of p.trackPublications.values()) {
      if (pub.track === mainTile.track && typeof (pub as RemoteTrackPublication).setVideoQuality === "function") {
        void (pub as RemoteTrackPublication).setVideoQuality(VideoQuality.HIGH);
      }
    }
  }, [room, mainTile, tick]);

  const remoteAudios = useMemo(() => {
    if (!room) return [] as { id: string; track: RemoteTrack }[];
    const out: { id: string; track: RemoteTrack }[] = [];
    for (const p of room.remoteParticipants.values()) {
      for (const pub of p.trackPublications.values()) {
        if (pub.kind === Track.Kind.Audio && pub.track) {
          out.push({ id: `${p.identity}-${pub.trackSid}`, track: pub.track as RemoteTrack });
        }
      }
    }
    return out;
  }, [room, tick]);

  const liveSet = useMemo(() => new Set(liveIdentities), [liveIdentities]);

  if (phase === "loading" || phase === "connecting") {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0a0f1a] text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
          <p className="text-sm text-white/70">{phase === "connecting" ? "Suhbatga ulanilmoqda…" : "Yuklanmoqda…"}</p>
        </div>
      </div>
    );
  }

  if (phase === "ended") {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0a0f1a] px-4 text-white">
        <div className="max-w-md text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
          <h1 className="mt-4 text-2xl font-bold">Suhbat yakunlandi</h1>
          <p className="mt-2 text-sm text-white/65">
            Tashqi jonli suhbat yopildi. Qayta kirish uchun yangi havola kerak.
          </p>
          {isManager || me?.role === "host" || me?.role === "cohost" ? (
            <button
              type="button"
              className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl bg-sky-500 px-5 text-sm font-semibold text-white hover:bg-sky-600"
              onClick={() => {
                const token = guestToken || localStorage.getItem(guestTokenKey(code));
                void externalApi
                  .downloadReport(code, token)
                  .catch((e) => setError((e as Error).message));
              }}
            >
              Hisobot PDF yuklab olish
            </button>
          ) : null}
          {error ? <p className="mt-3 text-sm text-rose-300">{error}</p> : null}
        </div>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-[#0a0f1a] px-4 text-white">
        <div className="max-w-md text-center">
          <XCircle className="mx-auto h-12 w-12 text-rose-400" />
          <h1 className="mt-4 text-2xl font-bold">Kirib bo‘lmadi</h1>
          <p className="mt-2 text-sm text-white/65">{error || "Noma’lum xato"}</p>
        </div>
      </div>
    );
  }

  if (phase === "form") {
    return (
      <div className="relative min-h-[100dvh] overflow-hidden bg-[#0a0f1a] text-white">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-sky-500/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 right-0 h-96 w-96 rounded-full bg-indigo-600/20 blur-3xl" />
        <div className="relative z-10 mx-auto flex min-h-[100dvh] max-w-lg flex-col justify-center px-4 py-10">
          <div className="rounded-3xl border border-white/10 bg-white/5 p-6 shadow-2xl backdrop-blur">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-sky-300">Tashqi jonli suhbat</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight">{info?.title || "Suhbat"}</h1>
            {info?.description ? <p className="mt-2 text-sm leading-relaxed text-white/65">{info.description}</p> : null}
            <p className="mt-3 text-xs text-white/45">{info?.liveCount || 0} kishi ichkarida</p>

            <div className="mt-6 space-y-3">
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-white/70">
                  <User className="h-3.5 w-3.5" /> Ism familiya
                </label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Masalan: Ali Valiyev"
                  className="h-12 rounded-xl border-white/15 bg-white/10 text-white placeholder:text-white/35"
                  maxLength={80}
                />
              </div>
              <div>
                <label className="mb-1 flex items-center gap-1.5 text-xs font-medium text-white/70">
                  <Phone className="h-3.5 w-3.5" /> Telefon raqam
                </label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(formatUzPhoneInput(e.target.value))}
                  onFocus={() => {
                    if (!phone || phone === "+") setPhone("+998");
                  }}
                  placeholder="+998 90 123 45 67"
                  className="h-12 rounded-xl border-white/15 bg-white/10 text-white placeholder:text-white/35"
                  inputMode="numeric"
                  autoComplete="tel"
                  maxLength={17}
                />
                <p className="mt-1.5 text-[11px] text-white/40">+998 XX XXX XX XX — to‘liq 9 ta raqam kiriting</p>
                {phone.replace(/\D/g, "").length > 3 && !isValidUzPhone(phone) ? (
                  <p className="mt-1 text-[11px] text-amber-300">Raqam to‘liq emas yoki noto‘g‘ri</p>
                ) : null}
              </div>
              {error ? <p className="text-sm text-rose-300">{error}</p> : null}
              <Button
                type="button"
                className="h-12 w-full rounded-xl bg-sky-500 text-base font-semibold text-white hover:bg-sky-600"
                disabled={joining || name.trim().length < 2 || !isValidUzPhone(phone)}
                onClick={() => void handleJoin()}
              >
                {joining ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Qo‘shilish
              </Button>
              <p className="text-center text-[11px] leading-relaxed text-white/45">
                Kirish faqat shu havola orqali. Mikrofon/kamera boshida o‘chiq; gapirish yoki video uchun ruxsat
                so‘raladi.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // phase === "in"
  return (
    <div className="flex h-[100dvh] flex-col bg-[#070b14] text-white">
      {remoteAudios.map((a) => (
        <AudioSink key={a.id} track={a.track} />
      ))}

      <header className="flex items-center justify-between gap-3 border-b border-white/[0.08] bg-[#0c1220]/90 px-3 py-2.5 backdrop-blur-md sm:px-5">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full bg-red-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-400">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-red-500" />
              Jonli
            </span>
            <span className="font-mono text-sm font-semibold tabular-nums text-white/90">{formatDuration(liveMs)}</span>
            <span className="hidden items-center gap-1 rounded-full bg-emerald-500/10 px-2 py-0.5 text-[10px] font-semibold text-emerald-400 sm:inline-flex">
              <Signal className="h-3 w-3" /> Ulangan
            </span>
          </div>
          <p className="mt-0.5 truncate text-sm font-semibold tracking-tight">{meeting?.title}</p>
          <p className="truncate text-[11px] text-white/45">
            {me?.displayName} · {me ? roleLabel(me.role) : "Ishtirokchi"} · {connectedCount} ulangan · {guests.length}{" "}
            qo‘shilgan
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition",
              sideOpen && sidePanel === "people" ? "bg-sky-500/20 text-sky-300" : "text-white/70 hover:bg-white/10",
            )}
            onClick={() => {
              setSidePanel("people");
              setSideOpen(true);
            }}
          >
            <Users className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Ishtirokchilar</span>
            <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[10px]">{guests.length}</span>
          </button>
          <button
            type="button"
            className={cn(
              "inline-flex h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition",
              sideOpen && sidePanel === "chat" ? "bg-sky-500/20 text-sky-300" : "text-white/70 hover:bg-white/10",
            )}
            onClick={() => {
              setSidePanel("chat");
              setSideOpen(true);
            }}
          >
            <MessageSquare className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Chat</span>
          </button>
          {isHostAdmin ? (
            <button
              type="button"
              disabled={ending}
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-rose-600 px-3 text-xs font-semibold text-white hover:bg-rose-500 disabled:opacity-60"
              onClick={() => {
                if (ending) return;
                if (!window.confirm("Suhbatni hamma uchun yakunlaysizmi? Keyin PDF hisobot yuklab olish mumkin.")) return;
                setEnding(true);
                void (async () => {
                  try {
                    await externalApi.end(code, guestToken);
                    void room?.disconnect();
                    setPhase("ended");
                  } catch (e) {
                    setError((e as Error).message);
                    setEnding(false);
                  }
                })();
              }}
            >
              {ending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <PhoneOff className="h-3.5 w-3.5" />}
              <span className="hidden sm:inline">Suhbatni yakunlash</span>
              <span className="sm:hidden">Yakunlash</span>
            </button>
          ) : null}
          <button
            type="button"
            className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white/80 hover:bg-white/15"
            onClick={() => {
              if (guestToken) void externalApi.leave(code, guestToken).catch(() => {});
              void room?.disconnect();
              setPhase("ended");
            }}
          >
            <LogOut className="h-3.5 w-3.5" /> Chiqish
          </button>
        </div>
      </header>

      <div className={cn("flex min-h-0 flex-1 flex-col lg:flex-row", (isFullscreen || cssFullscreen) && "fixed inset-0 z-[200] bg-black")}>
        <div
          className={cn(
            "relative flex min-h-0 flex-1 flex-col p-2 sm:p-4",
            (isFullscreen || cssFullscreen) && "p-0",
          )}
        >
          {!(isFullscreen || cssFullscreen) ? (
            <div className="mb-1.5 flex flex-wrap items-center gap-1 sm:mb-2 sm:gap-1.5">
              <button
                type="button"
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition sm:h-9 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs",
                  stagePage === "main" ? "bg-sky-500 text-white" : "bg-white/8 text-white/70 hover:bg-white/12",
                )}
                onClick={() => setStagePage("main")}
              >
                <Star className="h-3.5 w-3.5" /> Asosiy
              </button>
              <button
                type="button"
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-[11px] font-semibold transition sm:h-9 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs",
                  stagePage === "gallery" ? "bg-sky-500 text-white" : "bg-white/8 text-white/70 hover:bg-white/12",
                )}
                onClick={() => setStagePage("gallery")}
              >
                <LayoutGrid className="h-3.5 w-3.5" />
                <span className="hidden xs:inline sm:inline">Barcha</span>
                <span className="rounded-md bg-black/25 px-1.5 py-0.5 text-[10px]">{mediaTiles.length}</span>
              </button>
              {stagePage === "main" ? (
                <button
                  type="button"
                  className="ml-auto inline-flex h-8 items-center gap-1 rounded-lg bg-sky-500/20 px-2.5 text-[11px] font-semibold text-sky-200 sm:h-9 sm:gap-1.5 sm:rounded-xl sm:px-3 sm:text-xs"
                  onClick={() => void toggleFullscreen()}
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  To‘liq
                </button>
              ) : null}
              {isManager && meeting?.spotlight ? (
                <button
                  type="button"
                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-white/8 px-2.5 text-[11px] font-semibold text-white/70 sm:h-9 sm:rounded-xl sm:px-3 sm:text-xs"
                  onClick={() => void clearMain()}
                >
                  Tozalash
                </button>
              ) : null}
            </div>
          ) : null}

          <div
            ref={stageRef}
            className={cn(
              "relative min-h-0 flex-1 overflow-hidden rounded-xl border border-white/[0.07] bg-black sm:rounded-2xl",
              "min-h-[42vh] sm:min-h-0",
              (isFullscreen || cssFullscreen) && "fixed inset-0 z-[210] min-h-[100dvh] rounded-none border-0",
            )}
          >
            {stagePage === "main" ? (
              <div className="relative flex h-full min-h-[42vh] items-center justify-center sm:min-h-[220px]">
                {mainTile ? (
                  <VideoTile track={mainTile.track} name={mainTile.name} large />
                ) : (
                  <div className="px-6 text-center">
                    <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/5 ring-1 ring-white/10 sm:h-16 sm:w-16">
                      <MonitorUp className="h-6 w-6 text-white/35 sm:h-7 sm:w-7" />
                    </div>
                    <p className="mt-3 text-sm font-medium text-white/75">Asosiy ekran</p>
                    <p className="mx-auto mt-1 max-w-sm text-[11px] leading-relaxed text-white/40 sm:text-xs">
                      Faqat admin belgilagan kamera yoki ekran shu yerda. «To‘liq» — keng ekran.
                    </p>
                    {mediaTiles.length > 0 ? (
                      <button
                        type="button"
                        className="mt-3 inline-flex h-9 items-center gap-1.5 rounded-xl bg-sky-500/20 px-3 text-xs font-semibold text-sky-300"
                        onClick={() => setStagePage("gallery")}
                      >
                        <LayoutGrid className="h-3.5 w-3.5" /> Ulashilganlar ({mediaTiles.length})
                      </button>
                    ) : null}
                  </div>
                )}
                <div className="absolute left-2 top-2 flex items-center gap-2 sm:left-3 sm:top-3">
                  <span className="rounded-lg bg-black/55 px-2 py-1 font-mono text-[11px] tabular-nums text-white/85 backdrop-blur">
                    {formatDuration(liveMs)}
                  </span>
                  {mainTile ? (
                    <span className="rounded-lg bg-amber-500/20 px-2 py-1 text-[10px] font-bold uppercase tracking-wide text-amber-300 backdrop-blur">
                      Asosiy
                    </span>
                  ) : null}
                </div>
                {(isFullscreen || cssFullscreen) ? (
                  <button
                    type="button"
                    className="absolute right-3 top-3 z-20 inline-flex h-11 items-center gap-1.5 rounded-xl bg-black/70 px-4 text-xs font-semibold text-white backdrop-blur"
                    onClick={() => void toggleFullscreen()}
                  >
                    <Minimize2 className="h-4 w-4" /> Chiqish
                  </button>
                ) : null}
              </div>
            ) : (
              <div className="h-full min-h-[220px] overflow-y-auto p-3">
                {mediaTiles.length === 0 ? (
                  <div className="flex h-full min-h-[200px] flex-col items-center justify-center px-4 text-center">
                    <VideoOff className="h-8 w-8 text-white/30" />
                    <p className="mt-3 text-sm text-white/60">Hali hech kim kamera yoki ekran ulashmagan</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                    {mediaTiles.map((tile) => {
                      const isMain =
                        meeting?.spotlight?.identity === tile.identity &&
                        meeting?.spotlight?.source === tile.source;
                      return (
                        <div
                          key={tile.key}
                          className={cn(
                            "relative overflow-hidden rounded-2xl border bg-black/40",
                            isMain ? "border-amber-400/50 ring-2 ring-amber-400/30" : "border-white/10",
                          )}
                        >
                          <div className="aspect-video">
                            <VideoTile track={tile.track} name={tile.name} large />
                          </div>
                          <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                            <span className="rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-semibold text-white/90 backdrop-blur">
                              {tile.source === "screen" ? "Ekran" : "Kamera"}
                            </span>
                            {isMain ? (
                              <span className="rounded-md bg-amber-500/90 px-1.5 py-0.5 text-[10px] font-bold text-black">
                                Asosiy
                              </span>
                            ) : null}
                          </div>
                          {isManager && tile.guestId != null ? (
                            <div className="absolute bottom-2 right-2">
                              {isMain ? (
                                <button
                                  type="button"
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-black/70 px-2.5 text-[11px] font-semibold text-white backdrop-blur hover:bg-black/85"
                                  onClick={() => void clearMain()}
                                >
                                  Asosiydan olish
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="inline-flex h-8 items-center gap-1 rounded-lg bg-sky-500 px-2.5 text-[11px] font-semibold text-white shadow-lg hover:bg-sky-600"
                                  onClick={() => void setAsMain(tile.guestId, tile.source)}
                                >
                                  <Pin className="h-3 w-3" /> Asosiy qilish
                                </button>
                              )}
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>

        {sideOpen && !(isFullscreen || cssFullscreen) ? (
          <aside className="flex max-h-[30vh] w-full shrink-0 flex-col border-t border-white/[0.08] bg-[#0c1220] lg:max-h-none lg:w-[360px] lg:border-l lg:border-t-0">
            <div className="flex items-center gap-1 border-b border-white/[0.08] px-1.5 py-1 sm:p-2">
              <button
                type="button"
                className={cn(
                  "flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition sm:rounded-xl sm:py-2 sm:text-xs",
                  sidePanel === "people" ? "bg-white/10 text-white" : "text-white/50 hover:text-white/80",
                )}
                onClick={() => setSidePanel("people")}
              >
                Ishtirokchilar ({guests.length})
              </button>
              <button
                type="button"
                className={cn(
                  "flex-1 rounded-lg py-1.5 text-[11px] font-semibold transition sm:rounded-xl sm:py-2 sm:text-xs",
                  sidePanel === "chat" ? "bg-white/10 text-white" : "text-white/50 hover:text-white/80",
                )}
                onClick={() => setSidePanel("chat")}
              >
                Chat
              </button>
              <button
                type="button"
                className="rounded-lg px-2 py-1.5 text-[10px] font-semibold text-white/45 hover:bg-white/10 lg:hidden"
                onClick={() => setSideOpen(false)}
              >
                Yopish
              </button>
            </div>

            {isManager && requests.length > 0 ? (
              <div className="border-b border-white/[0.08] p-3">
                <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                  <Shield className="h-3.5 w-3.5" /> Ruxsat so‘rovlari ({requests.length})
                </p>
                <ul className="space-y-2">
                  {requests.map((r) => (
                    <li key={r.id} className="rounded-xl border border-white/10 bg-white/[0.04] p-2.5">
                      <p className="text-xs font-medium">
                        {r.guestName} · {r.type === "speak" ? "Mikrofon" : r.type === "video" ? "Video" : "Ekran"}
                      </p>
                      <p className="text-[10px] text-white/45">{r.guestPhone}</p>
                      <div className="mt-2 flex gap-2">
                        <button
                          type="button"
                          className="h-8 flex-1 rounded-lg bg-emerald-500 text-xs font-semibold"
                          onClick={() =>
                            guestToken &&
                            void externalApi.decide(code, guestToken, r.id, "approved").then(() => refreshState(guestToken))
                          }
                        >
                          Ruxsat
                        </button>
                        <button
                          type="button"
                          className="h-8 flex-1 rounded-lg bg-white/10 text-xs font-semibold"
                          onClick={() =>
                            guestToken &&
                            void externalApi.decide(code, guestToken, r.id, "denied").then(() => refreshState(guestToken))
                          }
                        >
                          Rad
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {sidePanel === "people" ? (
              <div className="min-h-0 flex-1 overflow-y-auto p-1.5 sm:p-3">
                <div className="mb-1.5 flex items-center justify-between px-1 text-[10px] text-white/45 sm:mb-3 sm:text-[11px]">
                  <span>{connectedCount} ulangan</span>
                  <span>{guests.length} jami</span>
                </div>
                <ul className="space-y-1 sm:space-y-2">
                  {guests.map((g) => {
                    const online = liveSet.has(g.identity) || g.id === me?.id;
                    const isMe = g.id === me?.id;
                    return (
                      <li
                        key={g.id}
                        className="rounded-xl border border-white/[0.07] bg-white/[0.04] px-2 py-1.5 sm:rounded-2xl sm:p-3"
                      >
                        <div className="flex items-center gap-2 sm:items-start sm:gap-3">
                          <div className="relative shrink-0">
                            <div
                              className={cn(
                                "flex h-8 w-8 items-center justify-center rounded-full text-[10px] font-bold sm:h-11 sm:w-11 sm:text-xs",
                                g.role === "host"
                                  ? "bg-amber-500/20 text-amber-300 ring-1 ring-amber-400/40 sm:ring-2"
                                  : g.role === "cohost"
                                    ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30 sm:ring-2"
                                    : "bg-white/10 text-white/80",
                              )}
                            >
                              {initials(g.displayName)}
                            </div>
                            <span
                              className={cn(
                                "absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#0c1220] sm:h-3 sm:w-3",
                                online ? "bg-emerald-400" : "bg-white/25",
                              )}
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1 sm:gap-1.5">
                              <p className="truncate text-xs font-semibold tracking-tight sm:text-sm">
                                {g.displayName}
                                {isMe ? <span className="ml-1 text-[10px] font-medium text-white/40">(siz)</span> : null}
                              </p>
                              <span
                                className={cn(
                                  "rounded px-1 py-0.5 text-[9px] font-bold uppercase tracking-wide sm:rounded-md sm:px-1.5 sm:text-[10px]",
                                  g.role === "host"
                                    ? "bg-amber-500/20 text-amber-300"
                                    : g.role === "cohost"
                                      ? "bg-sky-500/20 text-sky-300"
                                      : "bg-white/10 text-white/55",
                                )}
                              >
                                {roleLabel(g.role)}
                              </span>
                            </div>
                            <p className="mt-0.5 hidden truncate text-[11px] text-white/55 sm:block">
                              {accountLabel(g)}
                              {phoneLabel(g) !== "—" ? ` · ${phoneLabel(g)}` : ""}
                            </p>
                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-white/40 sm:mt-1.5 sm:gap-2">
                              <span className={online ? "text-emerald-400" : ""}>
                                {online ? "●" : "○"}
                                <span className="ml-0.5 hidden sm:inline">{online ? "Ulangan" : "Kutmoqda"}</span>
                              </span>
                              <span className="inline-flex items-center gap-0.5">
                                {g.canSpeak ? <Mic className="h-3 w-3 text-emerald-400" /> : <MicOff className="h-3 w-3" />}
                                {g.canVideo ? <Video className="h-3 w-3 text-emerald-400" /> : <VideoOff className="h-3 w-3" />}
                              </span>
                            </div>
                          </div>
                        </div>
                        {isManager && g.role === "participant" && guestToken ? (
                          <div className="mt-1.5 flex gap-1.5 border-t border-white/[0.06] pt-1.5 sm:mt-2.5 sm:gap-2 sm:pt-2.5">
                            <button
                              type="button"
                              className="h-7 flex-1 rounded-lg bg-sky-500/15 text-[10px] font-semibold text-sky-300 hover:bg-sky-500/25 sm:h-8 sm:text-[11px]"
                              onClick={() =>
                                void externalApi.mod(code, guestToken, "make-cohost", g.id).then(() => refreshState(guestToken))
                              }
                            >
                              Yordamchi
                            </button>
                            <button
                              type="button"
                              className="h-7 flex-1 rounded-lg bg-rose-500/15 text-[10px] font-semibold text-rose-300 hover:bg-rose-500/25 sm:h-8 sm:text-[11px]"
                              onClick={() =>
                                void externalApi.mod(code, guestToken, "kick", g.id).then(() => refreshState(guestToken))
                              }
                            >
                              Chiqarish
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ) : (
              <div className="flex min-h-0 flex-1 flex-col">
                <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
                  {messages.length === 0 ? (
                    <p className="py-10 text-center text-xs text-white/35">Hali xabar yo‘q</p>
                  ) : (
                    messages.map((m) => (
                      <div key={m.id} className="rounded-xl bg-white/[0.05] px-2.5 py-1.5">
                        <p className="text-[10px] font-semibold text-sky-300">{m.name}</p>
                        <p className="text-xs text-white/85">{m.text}</p>
                      </div>
                    ))
                  )}
                </div>
                <form
                  className="flex gap-2 border-t border-white/[0.08] p-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!guestToken || !chatText.trim()) return;
                    const text = chatText.trim();
                    setChatText("");
                    void externalApi.sendMessage(code, guestToken, text).then(() => refreshState(guestToken));
                  }}
                >
                  <Input
                    value={chatText}
                    onChange={(e) => setChatText(e.target.value)}
                    placeholder="Xabar yozing…"
                    className="h-10 rounded-xl border-white/10 bg-white/5 text-white"
                  />
                  <Button type="submit" className="h-10 rounded-xl bg-sky-500 px-3 hover:bg-sky-600">
                    <Send className="h-4 w-4" />
                  </Button>
                </form>
              </div>
            )}
          </aside>
        ) : null}
      </div>

      {!(isFullscreen || cssFullscreen) ? (
      <footer className="flex flex-wrap items-center justify-center gap-1.5 border-t border-white/[0.08] bg-[#0c1220]/95 px-2 py-2 backdrop-blur sm:gap-2 sm:px-3 sm:py-3">
        {!sideOpen ? (
          <button
            type="button"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold hover:bg-white/15 sm:h-11 sm:px-4 sm:text-xs lg:hidden"
            onClick={() => {
              setSidePanel("people");
              setSideOpen(true);
            }}
          >
            <Users className="h-4 w-4" /> {guests.length}
          </button>
        ) : null}
        {!isManager ? (
          <>
            <button
              type="button"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold hover:bg-white/15 sm:h-11 sm:gap-2 sm:px-4 sm:text-xs"
              onClick={() => guestToken && void externalApi.request(code, guestToken, "speak")}
            >
              <Hand className="h-4 w-4" /> Gapirish
            </button>
            <button
              type="button"
              className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold hover:bg-white/15 sm:h-11 sm:gap-2 sm:px-4 sm:text-xs"
              onClick={() => guestToken && void externalApi.request(code, guestToken, "video")}
            >
              <Video className="h-4 w-4" /> Video
            </button>
          </>
        ) : null}

        {me?.canSpeak || isManager ? (
          <button
            type="button"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold sm:h-11 sm:gap-2 sm:px-4 sm:text-xs"
            onClick={() => {
              const on = room?.localParticipant.isMicrophoneEnabled;
              void room?.localParticipant.setMicrophoneEnabled(!on);
              setTick((x) => x + 1);
            }}
          >
            {room?.localParticipant.isMicrophoneEnabled ? <Mic className="h-4 w-4 text-emerald-400" /> : <MicOff className="h-4 w-4" />}
            Mic
          </button>
        ) : null}

        {me?.canVideo || isManager ? (
          <button
            type="button"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold sm:h-11 sm:gap-2 sm:px-4 sm:text-xs"
            onClick={() => {
              const on = room?.localParticipant.isCameraEnabled;
              void room?.localParticipant.setCameraEnabled(!on, {
                resolution: VideoPresets.h720.resolution,
              });
              setTick((x) => x + 1);
            }}
          >
            {room?.localParticipant.isCameraEnabled ? <Video className="h-4 w-4 text-emerald-400" /> : <VideoOff className="h-4 w-4" />}
            Cam
          </button>
        ) : null}

        {me?.canScreen || isManager ? (
          <button
            type="button"
            className="inline-flex h-10 items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold sm:h-11 sm:gap-2 sm:px-4 sm:text-xs"
            onClick={() => {
              const on = room?.localParticipant.isScreenShareEnabled;
              void room?.localParticipant.setScreenShareEnabled(!on, {
                audio: true,
                contentHint: "detail",
              });
              setTick((x) => x + 1);
            }}
          >
            <MonitorUp className="h-4 w-4" /> Ekran
          </button>
        ) : null}
      </footer>
      ) : null}
    </div>
  );
}
