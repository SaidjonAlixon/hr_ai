import { useCallback, useEffect, useMemo, useState } from 'react';
import { Gift, Snowflake, X, History, Clock, Ticket } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { SovgaPromoCard } from '@/components/sovga/SovgaPromoCard';
import { countdownParts, tilakLines, type CountdownParts } from '@/lib/sovga-tilaklar';
import {
  currentPromo,
  currentWishLines,
  formatSovgaOpenedAt,
  historyPromo,
  isSovgaAvailable,
  isSovgaOpenedActive,
  loadSovgaStore,
  openSovgaGift,
  setSovgaDeferred,
  setSovgaOverlayOpen,
  subscribeSovga,
  type SovgaHistoryItem,
  type SovgaStore,
} from '@/lib/sovga-store';
import { useToast } from '@/hooks/use-toast';

const BASE = import.meta.env.BASE_URL;

function pad2(n: number) {
  return String(n).padStart(2, '0');
}

function SnowLayer({ active }: { active: boolean }) {
  const flakes = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => ({
        id: i,
        left: `${(i * 37) % 100}%`,
        delay: `${(i % 12) * 0.35}s`,
        duration: `${7 + (i % 6)}s`,
        size: 6 + (i % 5) * 2,
        opacity: 0.35 + (i % 5) * 0.12,
      })),
    [],
  );

  if (!active) return null;

  return (
    <div className="sovga-snow" aria-hidden>
      {flakes.map((f) => (
        <span
          key={f.id}
          className="sovga-snow__flake"
          style={{
            left: f.left,
            animationDelay: f.delay,
            animationDuration: f.duration,
            width: f.size,
            height: f.size,
            opacity: f.opacity,
          }}
        />
      ))}
    </div>
  );
}

function CountdownStrip({ parts }: { parts: CountdownParts }) {
  const cells = [
    { label: 'Kun', value: pad2(parts.days) },
    { label: 'Soat', value: pad2(parts.hours) },
    { label: 'Daq', value: pad2(parts.minutes) },
    { label: 'Sek', value: pad2(parts.seconds) },
  ];

  return (
    <div className="sovga-countdown" role="timer" aria-live="polite">
      {cells.map((c) => (
        <div key={c.label} className="sovga-countdown__cell">
          <span className="sovga-countdown__value">{c.value}</span>
          <span className="sovga-countdown__label">{c.label}</span>
        </div>
      ))}
    </div>
  );
}

function WishOnBoard({ lead, tail }: { lead: string; tail: string | null }) {
  return (
    <p className="sovga-board-wish">
      <span className="sovga-board-wish__lead">{lead}</span>
      {tail ? <span className="sovga-board-wish__tail">{tail}</span> : null}
    </p>
  );
}

export default function SovgaPage() {
  const { user } = useAuth();
  const { toast } = useToast();
  const userKey = String(user?.id ?? user?.login ?? 'guest');

  const [store, setStore] = useState<SovgaStore>(() => loadSovgaStore(userKey));
  const [opening, setOpening] = useState(false);
  const [boardOpen, setBoardOpen] = useState(false);
  const [viewing, setViewing] = useState<SovgaHistoryItem | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    setStore(loadSovgaStore(userKey));
  }, [userKey]);

  useEffect(() => subscribeSovga(() => setStore(loadSovgaStore(userKey))), [userKey]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(Date.now());
      setStore(loadSovgaStore(userKey));
    }, 1000);
    return () => window.clearInterval(id);
  }, [userKey]);

  const available = isSovgaAvailable(store, now);
  const openedActive = isSovgaOpenedActive(store, now);
  const currentLines = useMemo(() => currentWishLines(store), [store]);
  const viewingLines = useMemo(
    () => (viewing ? tilakLines(viewing.index) : null),
    [viewing],
  );
  const boardLines = viewingLines ?? currentLines;
  const boardPromo = useMemo(
    () => (viewing ? historyPromo(viewing) : currentPromo(store)),
    [viewing, store],
  );
  const parts = store.expiresAt ? countdownParts(store.expiresAt, now) : null;
  const revealed = boardOpen || opening;
  const history = store.history;

  useEffect(() => {
    setSovgaOverlayOpen(revealed);
    return () => setSovgaOverlayOpen(false);
  }, [revealed]);

  useEffect(() => {
    if (openedActive) {
      setViewing(null);
      setBoardOpen(true);
    }
  }, [openedActive]);

  const openGift = useCallback(() => {
    if (!available || opening) return;
    setOpening(true);
    setViewing(null);
    setBoardOpen(true);
    setSovgaDeferred(false);
    window.setTimeout(() => {
      const next = openSovgaGift(userKey, loadSovgaStore(userKey));
      setStore(next);
      setOpening(false);
      const won = currentPromo(next);
      toast({
        title: won ? 'Sovg‘a + omadli promokod!' : 'Sovg‘angiz ochildi!',
        description: won
          ? `${won.brand}: ${won.benefit}. Kod va yo‘riqnoma doskada.`
          : 'Sovg‘a tarixga saqlandi. 48 soat shu sekunddan hisoblanadi.',
      });
    }, 900);
  }, [available, opening, toast, userKey]);

  const closeBoard = useCallback(() => {
    setBoardOpen(false);
    setViewing(null);
  }, []);

  const viewHistoryItem = useCallback((item: SovgaHistoryItem) => {
    setViewing(item);
    setBoardOpen(true);
  }, []);

  return (
    <div className="sovga-page">
      <SnowLayer active={revealed} />

      <header className="sovga-hero">
        <p className="sovga-hero__eyebrow">
          <Snowflake className="h-3.5 w-3.5" />
          Qorbobodan
        </p>
        <h1 className="sovga-hero__title">Sizning sovg‘angiz</h1>
        <p className="sovga-hero__sub">
          {openedActive
            ? 'Sovg‘a ochildi — 48 soat ochilgan vaqtdan hisoblanadi. Ba’zida omadli promokod ham tushadi.'
            : 'Qutini oching — sovg‘a hammaga chiqadi. Ba’zi ochilishlarda Uzum, Asaxiy, Yandex Go/Music promosi ham omadga tushadi.'}
        </p>
      </header>

      {revealed ? (
        <div className={cn('sovga-reveal', opening && 'sovga-reveal--opening')}>
          <div className="relative">
            <button
              type="button"
              className="sovga-page-close"
              onClick={closeBoard}
              aria-label="Doskani yopish"
            >
              <X className="h-4 w-4" />
              Yopish
            </button>
            {viewing ? (
              <p className="sovga-viewing-meta">
                <Clock className="h-3.5 w-3.5" />
                {formatSovgaOpenedAt(viewing.openedAt)}
              </p>
            ) : null}
            <div className={cn('sovga-board-stage', boardPromo && 'sovga-board-stage--promo')}>
              <div className="sovga-board-frame">
                <img
                  src={`${BASE}sovga_taxtasi.png`}
                  alt="Qorbobodan Sovg‘a taxtasi"
                  className="sovga-board-img"
                  draggable={false}
                />
                <div className="sovga-board-text" aria-live="polite">
                  <WishOnBoard lead={boardLines.lead} tail={boardLines.tail} />
                </div>
              </div>
              {!opening && boardPromo ? <SovgaPromoCard promo={boardPromo} /> : null}
            </div>
          </div>

          {!viewing && parts ? (
            <div className="sovga-timer-card">
              <p className="sovga-timer-card__label">Keyingi sovg‘agacha</p>
              <CountdownStrip parts={parts} />
            </div>
          ) : null}
        </div>
      ) : openedActive ? (
        <div className="sovga-closed">
          <p className="sovga-closed__hint">Sovg‘a ochilgan — qayta ko‘rish uchun bosing</p>
          {parts ? (
            <div className="sovga-timer-card">
              <p className="sovga-timer-card__label">Keyingi sovg‘agacha</p>
              <CountdownStrip parts={parts} />
            </div>
          ) : null}
          <Button
            type="button"
            onClick={() => {
              setViewing(null);
              setBoardOpen(true);
            }}
            className="sovga-btn bg-violet-600 text-white"
          >
            Sovg‘ani ko‘rish
          </Button>
        </div>
      ) : (
        <div className="sovga-closed">
          <p className="sovga-closed__hint">Pastdagi qutidan oching yoki Keyin bosing</p>
        </div>
      )}

      {/* Barcha olingan sovg‘alar — alohida kartalar */}
      <section className="sovga-history">
        <div className="sovga-history__head">
          <History className="h-4 w-4" />
          <h2>Olingan sovg‘alar</h2>
          <span className="sovga-history__count">{history.length}</span>
        </div>
        {history.length === 0 ? (
          <p className="sovga-history__empty">
            Hali ochilgan sovg‘a yo‘q. Qutini ochsangiz, sovg‘a va vaqt shu yerda saqlanadi.
          </p>
        ) : (
          <ul className="sovga-history__list">
            {history.map((item, i) => {
              const lines = tilakLines(item.index);
              const promo = historyPromo(item);
              const isCurrent = !viewing && openedActive && item.index === store.index && item.openedAt === store.openedAt;
              const isViewing = viewing?.id === item.id;
              return (
                <li key={item.id}>
                  <button
                    type="button"
                    className={cn(
                      'sovga-history__card',
                      (isCurrent || isViewing) && 'sovga-history__card--active',
                      promo && 'sovga-history__card--promo',
                    )}
                    onClick={() => viewHistoryItem(item)}
                  >
                    <div className="sovga-history__card-top">
                      <span className="sovga-history__num">#{history.length - i}</span>
                      <span className="sovga-history__time">
                        <Clock className="h-3 w-3" />
                        {formatSovgaOpenedAt(item.openedAt)}
                      </span>
                    </div>
                    <p className="sovga-history__wish">
                      <span className="sovga-history__wish-lead">{lines.lead}</span>
                      {lines.tail ? (
                        <span className="sovga-history__wish-tail">{lines.tail}</span>
                      ) : null}
                    </p>
                    {promo ? (
                      <span className="sovga-history__promo-tag">
                        <Ticket className="h-3 w-3" />
                        {promo.brand} · {promo.benefit}
                      </span>
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {available ? (
        <div className="sovga-gift-dock">
          <div className="sovga-page-gift-wrap">
            <img
              src={`${BASE}vaksina_sovga.png`}
              alt="Vaksina Med sovg‘a qutisi"
              className={cn('sovga-gift-img', opening && 'sovga-gift-btn--opening')}
              draggable={false}
            />
            <div className="sovga-global-card__actions">
              <button
                type="button"
                className="sovga-global-btn sovga-global-btn--now"
                onClick={openGift}
                disabled={opening}
              >
                <Gift className="h-4 w-4" />
                Hozir ochish
              </button>
              <button
                type="button"
                className="sovga-global-btn sovga-global-btn--later"
                onClick={() => {
                  setSovgaDeferred(true);
                  toast({
                    title: 'Keyinroq',
                    description: 'Boshqa sahifada ishlashingiz mumkin — quti u yerda ham chiqadi.',
                  });
                }}
                disabled={opening}
              >
                Keyin
              </button>
            </div>
          </div>
        </div>
      ) : openedActive && !boardOpen ? (
        <div className="sovga-gift-dock sovga-gift-dock--mini" aria-hidden>
          <img
            src={`${BASE}vaksina_sovga.png`}
            alt=""
            className="sovga-gift-img sovga-gift-img--mini"
            draggable={false}
          />
        </div>
      ) : null}
    </div>
  );
}
