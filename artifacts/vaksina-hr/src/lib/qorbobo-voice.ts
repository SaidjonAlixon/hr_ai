/** Qorbobo ovozlari — chap/ong alohida, aylanib gapiradi (faqat o‘zbekcha). */

export type QorboboSide = 'chap' | 'ong';

const BASE = import.meta.env.BASE_URL;

const CHAP_LINES = [
  'Ho-ho-ho! Assalomu alaykum, aziz bolalar!',
  'Men Qorboboman! Yangi yilingiz muborak bo‘lsin!',
  'Sovg‘angizni oching — ichida baxt yashiringan!',
  'Ho-ho-ho! Quvnoq bo‘ling, zimiston shodlik keltirsin!',
  'Vaksina Med oilasiga tinchlik, sog‘lik va omad tilayman!',
  'Qor yog‘ayotir — yuragingiz ham issiq bo‘lsin!',
  'Ho-ho-ho! Yana ko‘rishguncha, yaxshi ishlar!',
] as const;

const ONG_LINES = [
  'Ho-ho-ho! Salom, aziz do‘stlar!',
  'Yangi yil tabrigim — sog‘lik, baxt va muvaffaqiyat!',
  'Sovg‘a qutisini ochsangiz, kulgu boshlanadi!',
  'Ho-ho-ho! Men ham Qorboboman — bayram shodligini tarqataman!',
  'Har bir kuningiz bayramdek o‘tsin, do‘stlar!',
  'Ishlaringizga baraka, oilangizga mehr tilayman!',
  'Ho-ho-ho! Qaytib kelaman — xayrli kech!',
] as const;

const INDEX_KEY = 'vhr-qorbobo-voice-idx-v1';

let current: HTMLAudioElement | null = null;

function loadIndex(): Record<QorboboSide, number> {
  try {
    const raw = sessionStorage.getItem(INDEX_KEY);
    if (!raw) return { chap: 0, ong: 0 };
    const o = JSON.parse(raw) as Partial<Record<QorboboSide, number>>;
    return {
      chap: typeof o.chap === 'number' ? o.chap : 0,
      ong: typeof o.ong === 'number' ? o.ong : 0,
    };
  } catch {
    return { chap: 0, ong: 0 };
  }
}

function saveIndex(idx: Record<QorboboSide, number>) {
  try {
    sessionStorage.setItem(INDEX_KEY, JSON.stringify(idx));
  } catch {
    /* ignore */
  }
}

function linesFor(side: QorboboSide) {
  return side === 'chap' ? CHAP_LINES : ONG_LINES;
}

function srcFor(side: QorboboSide, i: number) {
  return `${BASE}qorbobo/${side}-${i + 1}.mp3`;
}

/** Bosilganda keyingi gapni aytadi (aylanib). */
export function playQorboboVoice(side: QorboboSide): void {
  const lines = linesFor(side);
  const idx = loadIndex();
  const i = ((idx[side] % lines.length) + lines.length) % lines.length;
  idx[side] = i + 1;
  saveIndex(idx);

  try {
    if (current) {
      current.pause();
      current.src = '';
      current = null;
    }
  } catch {
    /* ignore */
  }

  const audio = new Audio(srcFor(side, i));
  audio.preload = 'auto';
  audio.volume = 1;
  current = audio;
  void audio.play().catch(() => {
    /* brauzer autoplay bloklashi mumkin — click orqali odatda ochiladi */
  });
}

export function qorboboLineCount(side: QorboboSide): number {
  return linesFor(side).length;
}
