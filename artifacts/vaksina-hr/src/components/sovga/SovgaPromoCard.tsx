import { useCallback, useState } from 'react';
import { Check, Copy, ExternalLink, Sparkles, Ticket } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { SovgaPromo } from '@/lib/sovga-promokodlar';

type Props = {
  promo: SovgaPromo;
  className?: string;
  compact?: boolean;
};

export function SovgaPromoCard({ promo, className, compact }: Props) {
  const [copied, setCopied] = useState(false);

  const copyCode = useCallback(async () => {
    if (!promo.code) return;
    try {
      await navigator.clipboard.writeText(promo.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  }, [promo.code]);

  return (
    <aside
      className={cn('sovga-promo', compact && 'sovga-promo--compact', className)}
      aria-label="Omadli promokod"
    >
      <div className="sovga-promo__ribbon">
        <Sparkles className="h-3.5 w-3.5" />
        Omad!
      </div>

      <div className="sovga-promo__head">
        <span className="sovga-promo__brand">
          <Ticket className="h-3.5 w-3.5" />
          {promo.brand}
        </span>
        <span className="sovga-promo__benefit">{promo.benefit}</span>
      </div>

      <h3 className="sovga-promo__title">{promo.title}</h3>
      <p className="sovga-promo__why">{promo.why}</p>

      {promo.code ? (
        <div className="sovga-promo__code-row">
          <code className="sovga-promo__code">{promo.code}</code>
          <button
            type="button"
            className="sovga-promo__copy"
            onClick={copyCode}
            aria-label="Promokodni nusxalash"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Nusxa' : 'Nusxalash'}
          </button>
        </div>
      ) : (
        <p className="sovga-promo__nocode">Kod kerak emas — quyidagi shart bilan ishlaydi</p>
      )}

      {!compact ? (
        <>
          <p className="sovga-promo__how">
            <strong>Qanday:</strong> {promo.howTo}
          </p>
          <p className="sovga-promo__exp">{promo.expiresNote}</p>
        </>
      ) : null}

      {promo.url ? (
        <a
          className="sovga-promo__link"
          href={promo.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          Ochish
          <ExternalLink className="h-3.5 w-3.5" />
        </a>
      ) : null}

      <p className="sovga-promo__note">
        Uchinchi tomon aksiyasi — shart va muddat o‘zgarishi mumkin. To‘lovdan oldin ilovada
        tekshiring.
      </p>
    </aside>
  );
}
