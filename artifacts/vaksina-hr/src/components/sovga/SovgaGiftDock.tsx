import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Gift, X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useLocation } from 'wouter';
import { isSbRole } from '@/lib/roles';
import { cn } from '@/lib/utils';
import { SovgaPromoCard } from '@/components/sovga/SovgaPromoCard';
import { countdownParts } from '@/lib/sovga-tilaklar';
import {
  currentPromo,
  currentWishLines,
  isSovgaAvailable,
  isSovgaDeferred,
  isSovgaOpenedActive,
  loadSovgaStore,
  openSovgaGift,
  setSovgaDeferred,
  setSovgaOverlayOpen,
  subscribeSovga,
  type SovgaStore,
} from '@/lib/sovga-store';
import type { SovgaPromo } from '@/lib/sovga-promokodlar';

const BASE = import.meta.env.BASE_URL;

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function MiniCountdown({ expiresAt, now }: { expiresAt: number; now: number }) {
  const p = countdownParts(expiresAt, now);
  return (
    <div className="sovga-dock-timer" aria-hidden>
      {pad2(p.days)}:{pad2(p.hours)}:{pad2(p.minutes)}:{pad2(p.seconds)}
    </div>
  );
}

export function SovgaGiftDock() {
  const { user } = useAuth();
  const [location] = useLocation();
  const userKey = String(user?.id ?? user?.login ?? 'guest');
  /** null = hali aniqlanmagan; true = md+ (≥768). Faqat mobilda (<768px) ko‘rinadi, desktopda yashirin. */
  const [isDesktop, setIsDesktop] = useState<boolean | null>(null);
  const hideForSbDesktop = isDesktop !== false;

  useEffect(() => {
    const mql = window.matchMedia('(min-width: 768px)');
    const sync = () => setIsDesktop(mql.matches);
    sync();
    mql.addEventListener('change', sync);
    return () => mql.removeEventListener('change', sync);
  }, []);

  const [store, setStore] = useState<SovgaStore>(() => loadSovgaStore(userKey));
  const [deferred, setDeferred] = useState(() => isSovgaDeferred());
  const [overlay, setOverlay] = useState(false);
  const [opening, setOpening] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // /sovga sahifasida dock kerak emas — u yerda to‘liq UX bor
  const onSovgaPage = location.startsWith('/sovga');

  useEffect(() => {
    setStore(loadSovgaStore(userKey));
    setDeferred(isSovgaDeferred());
  }, [userKey]);

  useEffect(() => {
    return subscribeSovga(() => {
      setStore(loadSovgaStore(userKey));
      setDeferred(isSovgaDeferred());
    });
  }, [userKey]);

  useEffect(() => {
    if (hideForSbDesktop) {
      setOverlay(false);
      setSovgaOverlayOpen(false);
    }
  }, [hideForSbDesktop]);

  useEffect(() => {
    if (hideForSbDesktop) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      setStore((s) => {
        const fresh = loadSovgaStore(userKey);
        // muddat tugasa yangilanadi
        if (
          fresh.openedAt !== s.openedAt ||
          fresh.expiresAt !== s.expiresAt ||
          fresh.index !== s.index
        ) {
          return fresh;
        }
        return s;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [userKey, hideForSbDesktop]);

  useEffect(() => {
    if (hideForSbDesktop) {
      setSovgaOverlayOpen(false);
      return;
    }
    setSovgaOverlayOpen(overlay);
    return () => setSovgaOverlayOpen(false);
  }, [overlay, hideForSbDesktop]);

  const available = isSovgaAvailable(store, now);
  const openedActive = isSovgaOpenedActive(store, now);
  const wishLines = useMemo(() => currentWishLines(store), [store]);
  const promo = useMemo(() => currentPromo(store), [store]);

  const handleLater = useCallback(() => {
    setSovgaDeferred(true);
    setDeferred(true);
    setOverlay(false);
  }, []);

  const handleOpenNow = useCallback(() => {
    if (opening) return;
    setOpening(true);
    setOverlay(true);
    window.setTimeout(() => {
      const next = openSovgaGift(userKey, loadSovgaStore(userKey));
      setStore(next);
      setOpening(false);
      setDeferred(false);
    }, 900);
  }, [opening, userKey]);

  const closeOverlay = useCallback(() => {
    setOverlay(false);
  }, []);

  const portalTarget = typeof document !== 'undefined' ? document.body : null;

  if (hideForSbDesktop || !portalTarget) return null;

  const dockNode = (() => {
    // Hali ochilmagan — quti (Keyin bosilmagan bo‘lsa to‘liq CTA)
    if (!onSovgaPage && available && !deferred) {
      return (
        <>
          <div className="sovga-global-dock">
            <div className="sovga-global-card">
              <img
                src={`${BASE}vaksina_sovga.png`}
                alt="Vaksina Med sovg‘a qutisi"
                className="sovga-global-card__img"
                draggable={false}
              />
              <div className="sovga-global-card__body">
                <p className="sovga-global-card__title">Sizga sovg‘a bor</p>
                <div className="sovga-global-card__actions">
                  <button
                    type="button"
                    className="sovga-global-btn sovga-global-btn--now"
                    onClick={handleOpenNow}
                    disabled={opening}
                  >
                    <Gift className="h-3 w-3" />
                    Ochish
                  </button>
                  <button
                    type="button"
                    className="sovga-global-btn sovga-global-btn--later"
                    onClick={handleLater}
                    disabled={opening}
                  >
                    Keyin
                  </button>
                </div>
              </div>
            </div>
          </div>

          {overlay ? (
            <SovgaOverlay
              wishLines={wishLines}
              promo={promo}
              opening={opening}
              expiresAt={store.expiresAt}
              now={now}
              onClose={closeOverlay}
            />
          ) : null}
        </>
      );
    }

    // Keyin — kichik quti (sahifada ishlashni davom ettirish)
    if (!onSovgaPage && available && deferred) {
      return (
        <div className="sovga-global-dock sovga-global-dock--mini">
          <button
            type="button"
            className="sovga-global-mini"
            onClick={() => {
              setSovgaDeferred(false);
              setDeferred(false);
            }}
            aria-label="Sovg‘a qutisini ko‘rsatish"
            title="Sovg‘a"
          >
            <img
              src={`${BASE}vaksina_sovga.png`}
              alt=""
              className="sovga-global-mini__img"
              draggable={false}
            />
          </button>
        </div>
      );
    }

    // Ochilgan — overlay yoki kichik countdown
    if (!onSovgaPage && openedActive) {
      return (
        <>
          {!overlay ? (
            <div className="sovga-global-dock sovga-global-dock--mini">
              <button
                type="button"
                className="sovga-global-mini sovga-global-mini--opened"
                onClick={() => setOverlay(true)}
                aria-label="Sovg‘ani ko‘rish"
              >
                <img
                  src={`${BASE}vaksina_sovga.png`}
                  alt=""
                  className="sovga-global-mini__img"
                  draggable={false}
                />
                {store.expiresAt ? <MiniCountdown expiresAt={store.expiresAt} now={now} /> : null}
              </button>
            </div>
          ) : null}

          {overlay ? (
            <SovgaOverlay
              wishLines={wishLines}
              promo={promo}
              opening={false}
              expiresAt={store.expiresAt}
              now={now}
              onClose={closeOverlay}
            />
          ) : null}
        </>
      );
    }

    return null;
  })();

  if (!dockNode) return null;
  return createPortal(dockNode, portalTarget);
}

function SovgaOverlay({
  wishLines,
  promo,
  opening,
  expiresAt,
  now,
  onClose,
}: {
  wishLines: { lead: string; tail: string | null };
  promo: SovgaPromo | null;
  opening: boolean;
  expiresAt: number | null;
  now: number;
  onClose: () => void;
}) {
  const parts = expiresAt ? countdownParts(expiresAt, now) : null;

  return (
    <div className={cn('sovga-overlay', opening && 'sovga-overlay--opening')} role="dialog" aria-modal="true">
      <div className="sovga-overlay__snow" aria-hidden>
        {Array.from({ length: 24 }, (_, i) => (
          <span
            key={i}
            className="sovga-snow__flake"
            style={{
              left: `${(i * 41) % 100}%`,
              animationDelay: `${(i % 10) * 0.3}s`,
              animationDuration: `${7 + (i % 5)}s`,
              width: 6 + (i % 4) * 2,
              height: 6 + (i % 4) * 2,
              opacity: 0.4 + (i % 4) * 0.1,
            }}
          />
        ))}
      </div>

      <button type="button" className="sovga-overlay__close" onClick={onClose} aria-label="Yopish">
        <X className="h-5 w-5" />
      </button>

      <div className="sovga-overlay__body">
        <p className="sovga-overlay__eyebrow">Sizning sovg‘angiz</p>
        <div className={cn('sovga-board-stage', promo && 'sovga-board-stage--promo')}>
          <div className="sovga-board-frame">
            <img
              src={`${BASE}sovga_taxtasi.png`}
              alt="Qorbobodan Sovg‘a"
              className="sovga-board-img"
              draggable={false}
            />
            <div className="sovga-board-text" aria-live="polite">
              <p className="sovga-board-wish">
                <span className="sovga-board-wish__lead">{wishLines.lead}</span>
                {wishLines.tail ? (
                  <span className="sovga-board-wish__tail">{wishLines.tail}</span>
                ) : null}
              </p>
            </div>
          </div>
          {!opening && promo ? <SovgaPromoCard promo={promo} /> : null}
        </div>

        {parts ? (
          <div className="sovga-timer-card">
            <p className="sovga-timer-card__label">Keyingi sovg‘agacha</p>
            <div className="sovga-countdown" role="timer">
              {[
                { label: 'Kun', value: pad2(parts.days) },
                { label: 'Soat', value: pad2(parts.hours) },
                { label: 'Daq', value: pad2(parts.minutes) },
                { label: 'Sek', value: pad2(parts.seconds) },
              ].map((c) => (
                <div key={c.label} className="sovga-countdown__cell">
                  <span className="sovga-countdown__value">{c.value}</span>
                  <span className="sovga-countdown__label">{c.label}</span>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
