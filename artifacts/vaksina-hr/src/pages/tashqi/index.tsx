import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Room,
  RoomEvent,
  Track,
  type RemoteTrack,
  type Participant,
} from "livekit-client";
import {
  CheckCircle2,
  Hand,
  Loader2,
  LogOut,
  MessageSquare,
  Mic,
  MicOff,
  MonitorUp,
  Phone,
  Send,
  Shield,
  User,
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
  type ExtMeeting,
  type ExtMessage,
  type ExtPermRequest,
  type ExtTicket,
} from "@/lib/external-meeting-api";

type Phase = "loading" | "form" | "connecting" | "in" | "ended" | "error";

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
    <div className={cn("relative overflow-hidden bg-slate-900", large ? "h-full w-full" : "h-28 w-40 rounded-xl")}>
      {track ? (
        <video ref={ref} className="h-full w-full object-contain" autoPlay playsInline muted={large !== true} />
      ) : (
        <div className="flex h-full w-full items-center justify-center text-white/40">
          <User className="h-10 w-10" />
        </div>
      )}
      <div className="absolute bottom-2 left-2 rounded-lg bg-black/55 px-2 py-0.5 text-[11px] font-medium text-white">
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
  const [phone, setPhone] = useState("");
  const [joining, setJoining] = useState(false);

  const [guestToken, setGuestToken] = useState<string | null>(null);
  const [me, setMe] = useState<ExtGuest | null>(null);
  const [meeting, setMeeting] = useState<ExtMeeting | null>(null);
  const [guests, setGuests] = useState<ExtGuest[]>([]);
  const [requests, setRequests] = useState<ExtPermRequest[]>([]);
  const [messages, setMessages] = useState<ExtMessage[]>([]);
  const [chatText, setChatText] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [tick, setTick] = useState(0);
  const [chatOpen, setChatOpen] = useState(true);
  const roomRef = useRef<Room | null>(null);

  const isManager = me?.role === "host" || me?.role === "cohost";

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
        // Admin/host — akkaunt ichidan formasiz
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
    setRequests(st.pendingRequests);
    setMessages(st.messages);
  }, [code]);

  const enterRoom = useCallback(
    async (ticket: ExtTicket, token: string, guest: ExtGuest, meet: ExtMeeting) => {
      setPhase("connecting");
      const r = new Room({
        adaptiveStream: true,
        dynacast: true,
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
            void refreshState(token);
          }
        } catch {
          /* ignore */
        }
      });

      await r.connect(ticket.url, ticket.token);
      // Mehmon: mic/cam o‘chiq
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
    const id = window.setInterval(() => void refreshState(guestToken).catch(() => {}), 12_000);
    return () => window.clearInterval(id);
  }, [phase, guestToken, refreshState]);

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

  const spotlight = useMemo(() => {
    if (!room) return null;
    const meta = meeting?.spotlight;
    // Prefer screen share anywhere
    const all: Participant[] = [room.localParticipant, ...Array.from(room.remoteParticipants.values())];
    for (const p of all) {
      for (const pub of p.trackPublications.values()) {
        if (pub.source === Track.Source.ScreenShare && pub.track && !pub.isMuted) {
          return { track: pub.track as RemoteTrack, name: `${p.name || "Ishtirokchi"} · ekran`, identity: p.identity };
        }
      }
    }
    if (meta?.identity) {
      const p = all.find((x) => x.identity === meta.identity);
      if (p) {
        for (const pub of p.trackPublications.values()) {
          if (pub.source === Track.Source.Camera && pub.track && !pub.isMuted) {
            return { track: pub.track as RemoteTrack, name: p.name || "Ishtirokchi", identity: p.identity };
          }
        }
      }
    }
    // Host camera fallback for managers stage
    const host = guests.find((g) => g.role === "host");
    if (host) {
      const p = all.find((x) => x.identity === host.identity);
      if (p) {
        for (const pub of p.trackPublications.values()) {
          if (pub.source === Track.Source.Camera && pub.track && !pub.isMuted) {
            return { track: pub.track as RemoteTrack, name: p.name || host.displayName, identity: p.identity };
          }
        }
      }
    }
    return null;
  }, [room, meeting?.spotlight, guests, tick]);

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

  if (phase === "loading" || phase === "connecting") {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 text-white">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
          <p className="text-sm text-white/70">{phase === "connecting" ? "Suhbatga ulanilmoqda…" : "Yuklanmoqda…"}</p>
        </div>
      </div>
    );
  }

  if (phase === "ended") {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 px-4 text-white">
        <div className="max-w-md text-center">
          <CheckCircle2 className="mx-auto h-12 w-12 text-emerald-400" />
          <h1 className="mt-4 text-2xl font-bold">Suhbat yakunlandi</h1>
          <p className="mt-2 text-sm text-white/65">Tashqi jonli suhbat yopildi. Qayta kirish uchun yangi havola kerak.</p>
        </div>
      </div>
    );
  }

  if (phase === "error") {
    return (
      <div className="flex min-h-[100dvh] items-center justify-center bg-slate-950 px-4 text-white">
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
      <div className="relative min-h-[100dvh] overflow-hidden bg-slate-950 text-white">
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
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="99890*******"
                  className="h-12 rounded-xl border-white/15 bg-white/10 text-white placeholder:text-white/35"
                  inputMode="tel"
                />
              </div>
              {error ? <p className="text-sm text-rose-300">{error}</p> : null}
              <Button
                type="button"
                className="h-12 w-full rounded-xl bg-sky-500 text-base font-semibold text-white hover:bg-sky-600"
                disabled={joining || name.trim().length < 2 || phone.replace(/\D/g, "").length < 9}
                onClick={() => void handleJoin()}
              >
                {joining ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Qo‘shilish
              </Button>
              <p className="text-center text-[11px] leading-relaxed text-white/45">
                Kirish faqat shu havola orqali. Platformada ro‘yxatdan o‘tgan yoki o‘tmagan — hammasi ism va telefon
                kiritadi. Mikrofon/kamera boshida o‘chiq; gapirish yoki video uchun ruxsat so‘raladi.
              </p>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // phase === "in"
  return (
    <div className="flex h-[100dvh] flex-col bg-slate-950 text-white">
      {remoteAudios.map((a) => (
        <AudioSink key={a.id} track={a.track} />
      ))}

      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-3 py-2.5 sm:px-4">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{meeting?.title}</p>
          <p className="truncate text-[11px] text-white/50">
            {me?.displayName} · {isManager ? "Moderator" : "Ishtirokchi"} · {guests.length} kishi
          </p>
        </div>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs text-white/70 hover:bg-white/10"
          onClick={() => {
            void room?.disconnect();
            setPhase("ended");
          }}
        >
          <LogOut className="h-3.5 w-3.5" /> Chiqish
        </button>
      </header>

      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <div className="relative min-h-0 flex-1 p-3">
          <div className="flex h-full min-h-[240px] items-center justify-center overflow-hidden rounded-2xl border border-white/10 bg-black/40">
            {spotlight ? (
              <VideoTile track={spotlight.track} name={spotlight.name} large />
            ) : (
              <div className="px-6 text-center">
                <MonitorUp className="mx-auto h-10 w-10 text-white/30" />
                <p className="mt-3 text-sm font-medium text-white/70">Asosiy ekran</p>
                <p className="mt-1 text-xs text-white/45">
                  Hozircha video yoki ekran ulashish yo‘q. Moderator ruxsat bersa, shu yerda ko‘rinadi.
                </p>
              </div>
            )}
          </div>
        </div>

        <aside
          className={cn(
            "flex w-full flex-col border-t border-white/10 bg-slate-900/80 lg:w-[360px] lg:border-l lg:border-t-0",
            !chatOpen && "hidden lg:flex",
          )}
        >
          {isManager && requests.length > 0 ? (
            <div className="border-b border-white/10 p-3">
              <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Shield className="h-3.5 w-3.5" /> Ruxsat so‘rovlari ({requests.length})
              </p>
              <ul className="space-y-2">
                {requests.map((r) => (
                  <li key={r.id} className="rounded-xl border border-white/10 bg-white/5 p-2.5">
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

          <div className="border-b border-white/10 p-3">
            <p className="mb-2 text-xs font-semibold text-white/70">Ishtirokchilar</p>
            <ul className="max-h-36 space-y-1 overflow-y-auto">
              {guests.map((g) => (
                <li key={g.id} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">
                  <span className="min-w-0 truncate">
                    {g.displayName}
                    {g.role !== "participant" ? (
                      <span className="ml-1 text-[10px] text-sky-300">{g.role}</span>
                    ) : null}
                  </span>
                  <span className="flex shrink-0 items-center gap-1 text-white/40">
                    {g.canSpeak ? <Mic className="h-3 w-3 text-emerald-400" /> : <MicOff className="h-3 w-3" />}
                    {g.canVideo ? <Video className="h-3 w-3 text-emerald-400" /> : <VideoOff className="h-3 w-3" />}
                  </span>
                  {isManager && g.role === "participant" && guestToken ? (
                    <button
                      type="button"
                      className="rounded px-1.5 py-0.5 text-[10px] text-rose-300 hover:bg-rose-500/20"
                      onClick={() => void externalApi.mod(code, guestToken, "kick", g.id).then(() => refreshState(guestToken))}
                    >
                      Chiqarish
                    </button>
                  ) : null}
                  {isManager && g.role === "participant" && guestToken ? (
                    <button
                      type="button"
                      className="rounded px-1.5 py-0.5 text-[10px] text-sky-300 hover:bg-sky-500/20"
                      onClick={() =>
                        void externalApi.mod(code, guestToken, "make-cohost", g.id).then(() => refreshState(guestToken))
                      }
                    >
                      Admin
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>

          <div className="flex min-h-0 flex-1 flex-col">
            <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
              <p className="flex items-center gap-1.5 text-xs font-semibold text-white/70">
                <MessageSquare className="h-3.5 w-3.5" /> Chat
              </p>
            </div>
            <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-3 py-2">
              {messages.length === 0 ? (
                <p className="py-6 text-center text-xs text-white/35">Hali xabar yo‘q</p>
              ) : (
                messages.map((m) => (
                  <div key={m.id} className="rounded-xl bg-white/5 px-2.5 py-1.5">
                    <p className="text-[10px] font-semibold text-sky-300">{m.name}</p>
                    <p className="text-xs text-white/85">{m.text}</p>
                  </div>
                ))
              )}
            </div>
            <form
              className="flex gap-2 border-t border-white/10 p-2"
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
        </aside>
      </div>

      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 px-3 py-3">
        {!isManager ? (
          <>
            <button
              type="button"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-semibold hover:bg-white/15"
              onClick={() => guestToken && void externalApi.request(code, guestToken, "speak")}
            >
              <Hand className="h-4 w-4" /> Gapirishni so‘rash
            </button>
            <button
              type="button"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-semibold hover:bg-white/15"
              onClick={() => guestToken && void externalApi.request(code, guestToken, "video")}
            >
              <Video className="h-4 w-4" /> Video so‘rash
            </button>
          </>
        ) : null}

        {me?.canSpeak || isManager ? (
          <button
            type="button"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-semibold"
            onClick={() => {
              const on = room?.localParticipant.isMicrophoneEnabled;
              void room?.localParticipant.setMicrophoneEnabled(!on);
              setTick((x) => x + 1);
            }}
          >
            {room?.localParticipant.isMicrophoneEnabled ? <Mic className="h-4 w-4 text-emerald-400" /> : <MicOff className="h-4 w-4" />}
            Mikrofon
          </button>
        ) : null}

        {me?.canVideo || isManager ? (
          <button
            type="button"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-semibold"
            onClick={() => {
              const on = room?.localParticipant.isCameraEnabled;
              void room?.localParticipant.setCameraEnabled(!on);
              setTick((x) => x + 1);
            }}
          >
            {room?.localParticipant.isCameraEnabled ? <Video className="h-4 w-4 text-emerald-400" /> : <VideoOff className="h-4 w-4" />}
            Kamera
          </button>
        ) : null}

        {me?.canScreen || isManager ? (
          <button
            type="button"
            className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-semibold"
            onClick={() => {
              const on = room?.localParticipant.isScreenShareEnabled;
              void room?.localParticipant.setScreenShareEnabled(!on);
              setTick((x) => x + 1);
            }}
          >
            <MonitorUp className="h-4 w-4" /> Ekran
          </button>
        ) : null}

        <button
          type="button"
          className="inline-flex h-11 items-center gap-2 rounded-full bg-white/10 px-4 text-xs font-semibold lg:hidden"
          onClick={() => setChatOpen((v) => !v)}
        >
          <MessageSquare className="h-4 w-4" /> Chat
        </button>
      </footer>
    </div>
  );
}
