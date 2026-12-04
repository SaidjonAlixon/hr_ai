/**
 * O‘zbekistonga mos ochiq aksiyalar / promokodlar.
 * Manba: rasmiy saytlar + aggregatorlar (dekabr 2026).
 * Yandex Market UZ 2026-11-10 da yopilgan — o‘rniga Eats / Plus / Music.
 * Uchinchi tomon — muddat/shart o‘zgarishi mumkin.
 */

export type SovgaPromo = {
  id: string;
  brand: string;
  /** Nusxalanadigan kod; null = kod kerak emas (karta/aksiya) */
  code: string | null;
  title: string;
  benefit: string;
  howTo: string;
  /** Qisqa foyda izohi */
  why: string;
  url?: string;
  expiresNote: string;
};

/** Kam, lekin aniqroq manbali takliflar */
export const SOVGA_PROMO_CATALOG: readonly SovgaPromo[] = [
  /* —— Payme —— */
  {
    id: 'payme-tickets-20',
    brand: 'Payme',
    code: null,
    title: 'Kino chiptalariga keshbek',
    benefit: '20% keshbek',
    why: 'payme tickets orqali kinoga chipta olsangiz — keshbek qaytadi (kod kerak emas).',
    howTo:
      'Payme ilovasida «payme tickets»ni oching → seansni tanlang → Payme bilan to‘lang → keshbekni ilovada tekshiring.',
    url: 'https://payme.uz',
    expiresNote: 'Payme rasmiy e’lon (kodsiz aksiya) — muddat o‘zgarishi mumkin',
  },
  {
    id: 'payme-plus-30',
    brand: 'Payme',
    code: null,
    title: 'payme Plus 30 kun bepul',
    benefit: '30 kun sinov',
    why: 'Yangi obunachilar uchun «Hammasi ichida» — o‘tkazma, keshbek va Yandex Plus imkoniyatlari.',
    howTo:
      'Payme yoki TBC ilovasida Plus / «Hammasi ichida»ni oching → yangi obunachi sifatida 30 kunlik bepul sinovni ulang. Keyin bekor qilish mumkin.',
    url: 'https://blog.payme.uz/uz/edinaya-podpiska-payme-plus-i-tbc-plus/',
    expiresNote: 'Yangi mijozlar uchun; keyin ~39 990–44 990 so‘m/oy (31.12.2026 gacha maxsus narx)',
  },
  {
    id: 'payme-tez-qr',
    brand: 'Payme',
    code: null,
    title: 'Tez QR + UZCARD keshbek',
    benefit: '3% keshbek',
    why: 'UZCARD bilan Tez QR to‘lovlarida keshbek — do‘konlarda tez to‘lash foydali.',
    howTo:
      'Payme’da UZCARD kartani ulang → Tez QR orqali to‘lov qiling → keshbek shartlarini ilova/blogda tekshiring.',
    url: 'https://blog.payme.uz/uz/',
    expiresNote: 'UZCARD × Payme qo‘shma aksiya — shartlar blogda yangilanadi',
  },

  /* —— Click —— */
  {
    id: 'click-welcome',
    brand: 'Click',
    code: null,
    title: 'Welcome Bonus',
    benefit: '3 mln gacha 0%',
    why: 'Yangi foydalanuvchiga 30 kun ichida 3 000 000 so‘mgacha komissiyasiz o‘tkazma (rasmiy aksiya).',
    howTo:
      'Click SuperAppni yuklang → ro‘yxat + identifikatsiya → «Bonusni olish» / Claim bonus. Faqat birinchi marta identifikatsiya qilganlarga.',
    url: 'https://click.uz',
    expiresNote: 'Dasturga qo‘shilish: 2026-yil 31-dekabrgacha (click.uz e’lon)',
  },

  /* —— Yandex Plus / Music —— */
  {
    id: 'yandex-plus-2llb',
    brand: 'Yandex Plus',
    code: '2LLB6BFJNY',
    title: 'Plus 30 kun + Music',
    benefit: '30 kun bepul',
    why: 'Yandex Music, Kinopoisk va Go imtiyozlari — faqat Plus’ga birinchi marta ulanuvchilar (UZ).',
    howTo:
      'plus.yandex.uz/uz/gift oching → Yandex ID bilan kiring → «Promo-kodni kiriting»ga 2LLB6BFJNY → Faollashtirish. Avto-yangilanishni keyin o‘chirish mumkin.',
    url: 'https://plus.yandex.uz/uz/gift',
    expiresNote: 'Yangi Plus foydalanuvchilar; muddat tekshiruvi ~31.12.2026',
  },
  {
    id: 'yamusic-yil-oxiri',
    brand: 'Yandex Music',
    code: null,
    title: 'Yil oxirigacha tinglash',
    benefit: 'Bepul sinov',
    why: 'Rasmiy taklif: yil oxirigacha tinglash, keyin avto-obuna — Music uchun eng oddiy yo‘l.',
    howTo:
      'plus.yandex.uz Music taklifini oching → akkauntga kiring → shartlarni o‘qing va ulang. Obunani sozlamadan bekor qilish mumkin.',
    url: 'https://plus.yandex.uz/action/music/vibe-ru/',
    expiresNote: '«Yil oxirigacha» — keyin ~9 999 so‘m/oy (avto)',
  },

  /* —— Yandex Go / Eats (Market yopilgan) —— */
  {
    id: 'yango-visa-comfort',
    brand: 'Yandex Go',
    code: null,
    title: 'Visa bilan Comfort −50%',
    benefit: '4 ta safarga −50%',
    why: 'Kod kerak emas — Visa bilan Comfort/Comfort+da birinchi safarlar arzonroq.',
    howTo:
      'Yandex Go’da Visa kartani ulang → Comfort yoki Comfort+ → Visa bilan to‘lang. Chegirma bir safarga max ~30 000 so‘m.',
    url: 'https://go.yandex',
    expiresNote: '2026-yil 31-dekabrgacha (Visa birinchi to‘lov sharti)',
  },
  {
    id: 'yandex-eda-ukhtqm',
    brand: 'Yandex Eats',
    code: 'UKHTQM',
    title: 'Birinchi buyurtma chegirmasi',
    benefit: '−45 000 so‘m',
    why: 'Yangi foydalanuvchiga ovqat/do‘kon buyurtmasida yirik chegirma (Market o‘rniga Eats ishlaydi).',
    howTo:
      'Yandex Go → Eats yoki Yandex Eats → savat → «Promokodlar»ga UKHTQM → bank kartasi bilan to‘lang. Summa kamayganini to‘lovdan oldin tekshiring.',
    url: 'https://eda.yandex',
    expiresNote: '2026-yil 31-dekabrgacha · yangi foydalanuvchi · odatda ~90 000+ so‘m buyurtma',
  },

  /* —— Marketpleys (Uzum / Asaxiy) —— */
  {
    id: 'uzum-vita50k',
    brand: 'Uzum Market',
    code: '037D4-VITA50K',
    title: 'Vitamin Shop chegirmasi',
    benefit: '−50 000 so‘m',
    why: 'Vitamin va kosmetika uchun aniq summali chegirma — savatda tejaladi.',
    howTo:
      'Uzum Marketda Vitamin Shop tovarini savatga qo‘ying → buyurtmada «Promokod» maydoniga kodni yozing → chegirma summada ko‘rinsin.',
    url: 'https://uzum.uz',
    expiresNote: '2026-yil 31-dekabrgacha (sotuvchi sharti)',
  },
  {
    id: 'asaxiy-xayr26',
    brand: 'Asaxiy',
    code: 'XAYR26',
    title: 'Gadjetlarga chegirma',
    benefit: '−100 000 so‘m',
    why: 'Asaxiy’da gadjet xaridida yirik chegirma — bir marta qo‘llanadi.',
    howTo:
      'asaxiy.uz yoki Asaxiy ilovasida gadjetni savatga qo‘ying → «Promokod» maydoniga XAYR26 → «Qo‘llash».',
    url: 'https://asaxiy.uz',
    expiresNote: 'Aksiya tugashi e’lon qilinishi mumkin — to‘lovdan oldin tekshiring',
  },
  {
    id: 'asaxiy-smart',
    brand: 'Asaxiy',
    code: 'XAYMAYLI34',
    title: 'Smartfonlarga chegirma',
    benefit: '−100 000 so‘m',
    why: 'Smartfon olmoqchi bo‘lsangiz — savatda sezilarli tejash.',
    howTo:
      'Asaxiy’da smartfonni tanlang → savatda promokod maydoniga XAYMAYLI34 → chegirma qo‘llanganini tekshiring.',
    url: 'https://asaxiy.uz',
    expiresNote: 'Aksiya tugashi e’lon qilinishi mumkin — to‘lovdan oldin tekshiring',
  },
] as const;

/** ~28% omad — hammaga emas, lekin sovg‘a (tilak) hammaga chiqadi */
export const SOVGA_PROMO_CHANCE = 0.28;

function hashSeed(parts: string[]): number {
  let h = 2166136261;
  for (const p of parts) {
    for (let i = 0; i < p.length; i++) {
      h ^= p.charCodeAt(i);
      h = Math.imul(h, 16777619);
    }
    h ^= 0xff;
  }
  return h >>> 0;
}

/** Ochish vaqti + foydalanuvchi bo‘yicha barqaror: qayta ochganda o‘sha promo */
export function pickSovgaPromo(userKey: string, openedAt: number): SovgaPromo | null {
  const roll = hashSeed([userKey, String(openedAt), 'promo-roll']) % 10000;
  if (roll >= Math.floor(SOVGA_PROMO_CHANCE * 10000)) return null;
  const idx = hashSeed([userKey, String(openedAt), 'promo-pick']) % SOVGA_PROMO_CATALOG.length;
  return SOVGA_PROMO_CATALOG[idx] ?? null;
}

export function promoById(id: string | null | undefined): SovgaPromo | null {
  if (!id) return null;
  return SOVGA_PROMO_CATALOG.find((p) => p.id === id) ?? null;
}
