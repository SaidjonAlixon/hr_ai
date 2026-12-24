import { useId, type CSSProperties } from "react";

type ArtProps = { className?: string; style?: CSSProperties };

export function Balloon({
  className,
  style,
  light,
  mid,
  dark,
}: ArtProps & { light: string; mid: string; dark: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 60 104" className={className} style={style} aria-hidden>
      <defs>
        <radialGradient id={`${id}b`} cx="34%" cy="28%" r="75%">
          <stop offset="0" stopColor={light} />
          <stop offset=".55" stopColor={mid} />
          <stop offset="1" stopColor={dark} />
        </radialGradient>
      </defs>
      <path d="M30 70c-4 8 4 13 0 21s3 10 0 12" stroke="rgba(255,255,255,.45)" strokeWidth="1" fill="none" />
      <path d="M30 4C15 4 6 16 6 31c0 17 14 31 24 35 10-4 24-18 24-35C54 16 45 4 30 4z" fill={`url(#${id}b)`} />
      <path d="M26.5 66l3.5 5 3.5-5z" fill={dark} />
      <ellipse cx="20" cy="21" rx="4.5" ry="9" transform="rotate(-24 20 21)" fill="#fff" opacity=".5" />
      <circle cx="24" cy="34" r="1.6" fill="#fff" opacity=".35" />
    </svg>
  );
}

export function GiftBox({ className, style }: ArtProps) {
  const id = useId();
  return (
    <svg viewBox="0 0 80 80" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}body`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b5cf6" />
          <stop offset="1" stopColor="#3b0f7a" />
        </linearGradient>
        <linearGradient id={`${id}lid`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#a78bfa" />
          <stop offset="1" stopColor="#5b21b6" />
        </linearGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff4c2" />
          <stop offset=".45" stopColor="#f5c04a" />
          <stop offset="1" stopColor="#b7791f" />
        </linearGradient>
      </defs>
      <ellipse cx="40" cy="76" rx="30" ry="3" fill="#000" opacity=".25" />
      <rect x="11" y="35" width="58" height="39" rx="4" fill={`url(#${id}body)`} />
      <rect x="11" y="35" width="58" height="5" fill="#000" opacity=".18" />
      <rect x="7" y="25" width="66" height="13" rx="3" fill={`url(#${id}lid)`} />
      <rect x="9" y="26.5" width="62" height="3" rx="1.5" fill="#fff" opacity=".22" />
      <rect x="35" y="25" width="10" height="49" fill={`url(#${id}gold)`} />
      <path d="M40 25c-6-11-21-15-23-6.5C15 26 30 27 40 25z" fill={`url(#${id}gold)`} />
      <path d="M40 25c6-11 21-15 23-6.5C65 26 50 27 40 25z" fill={`url(#${id}gold)`} />
      <path d="M22 19.5c3-2 9 0 15 5" stroke="#8a5a12" strokeWidth=".8" fill="none" opacity=".5" />
      <path d="M58 19.5c-3-2-9 0-15 5" stroke="#8a5a12" strokeWidth=".8" fill="none" opacity=".5" />
      <circle cx="40" cy="24" r="4.2" fill={`url(#${id}gold)`} />
      <rect x="37" y="40" width="2" height="34" fill="#fff" opacity=".35" />
    </svg>
  );
}

export function CakeArt({ className, style }: ArtProps) {
  const id = useId();
  return (
    <svg viewBox="0 0 64 64" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}base`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff8ef" />
          <stop offset="1" stopColor="#f3d3b0" />
        </linearGradient>
        <linearGradient id={`${id}top`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbcfe8" />
          <stop offset="1" stopColor="#db2777" />
        </linearGradient>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff4c2" />
          <stop offset=".5" stopColor="#f5c04a" />
          <stop offset="1" stopColor="#b7791f" />
        </linearGradient>
        <radialGradient id={`${id}flame`} cx="50%" cy="70%" r="60%">
          <stop offset="0" stopColor="#fffbe6" />
          <stop offset=".5" stopColor="#fbbf24" />
          <stop offset="1" stopColor="#f97316" />
        </radialGradient>
      </defs>
      <ellipse cx="32" cy="55" rx="25" ry="3.5" fill={`url(#${id}gold)`} />
      <rect x="11" y="36" width="42" height="18" rx="4" fill={`url(#${id}base)`} />
      <path
        d="M11 40c0-2.2 1.8-4 4-4h34c2.2 0 4 1.8 4 4v1c-2 0-2 4-4.5 4S46 41 43.5 41 41 46 38 46s-2.5-5-5-5-2.5 4-5 4-2.5-4-5-4-2.5 5-5 5-2.5-4-5-4-2 3-2.5 3z"
        fill="#f9a8d4"
      />
      <rect x="18" y="24" width="28" height="13" rx="3" fill={`url(#${id}top)`} />
      <rect x="20" y="25.5" width="24" height="2" rx="1" fill="#fff" opacity=".35" />
      {[16, 24, 32, 40, 48].map((x) => (
        <circle key={x} cx={x} cy="50" r="1.3" fill={`url(#${id}gold)`} />
      ))}
      <rect x="30.5" y="12" width="3" height="12" rx="1" fill={`url(#${id}gold)`} />
      <g className="bday-flame">
        <path d="M32 3c3 4 4 6 4 8a4 4 0 0 1-8 0c0-2 1-4 4-8z" fill={`url(#${id}flame)`} />
      </g>
    </svg>
  );
}

export function Sparkle({ className, style }: ArtProps) {
  const id = useId();
  return (
    <svg viewBox="0 0 24 24" className={className} style={style} aria-hidden>
      <defs>
        <linearGradient id={`${id}s`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff8d6" />
          <stop offset="1" stopColor="#f5c04a" />
        </linearGradient>
      </defs>
      <path d="M12 0c1 6.2 4.8 10 12 12-7.2 2-11 5.8-12 12-1-6.2-4.8-10-12-12C7.2 10 11 6.2 12 0z" fill={`url(#${id}s)`} />
    </svg>
  );
}
