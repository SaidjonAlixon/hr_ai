/** Hujjatlar katalogi — bo‘limlar va papkalar (seed) */

export type HujjatFolderSeed = {
  slug: string;
  title: string;
  description: string;
  iconTone: string;
  position: number;
};

export type HujjatSectionSeed = {
  slug: string;
  title: string;
  description: string;
  position: number;
  folders: HujjatFolderSeed[];
};

export const HUJJATLAR_CATALOG: HujjatSectionSeed[] = [
  {
    slug: "filiallar-va-bino",
    title: "Filiallar va bino hujjatlari",
    description: "Ijara, kadastr, kommunal va filial ochilish hujjatlari",
    position: 1,
    folders: [
      {
        slug: "arendatorlar",
        title: "1. Arendatorlar",
        description: "Ijaraga beruvchilar ma’lumotlari, rekvizitlar va aloqa ma’lumotlari.",
        iconTone: "blue",
        position: 1,
      },
      {
        slug: "ijara-shartnomalari",
        title: "2. Ijara shartnomalari",
        description: "Filiallar bo‘yicha ijara shartnomalari, muddatlar va qo‘shimcha kelishuvlar.",
        iconTone: "rose",
        position: 2,
      },
      {
        slug: "filial-hujjatlari",
        title: "3. Filial hujjatlari",
        description: "Filial manzili, ochilish hujjatlari, topshirish-qabul qilish dalolatnomalari.",
        iconTone: "green",
        position: 3,
      },
      {
        slug: "kadastr-va-mulk",
        title: "4. Kadastr va mulk",
        description: "Bino kadastri, mulk huquqi va foydalanish hujjatlari.",
        iconTone: "purple",
        position: 4,
      },
      {
        slug: "kommunal-xizmatlar",
        title: "5. Kommunal xizmatlar",
        description: "Elektr, suv, gaz, internet shartnomalari va hisob-kitob hujjatlari.",
        iconTone: "orange",
        position: 5,
      },
      {
        slug: "tamirlash-va-jihozlar",
        title: "6. Ta’mirlash va jihozlar",
        description: "Ta’mirlash dalolatnomalari, texnik xizmat va jihozlar hujjatlari.",
        iconTone: "teal",
        position: 6,
      },
    ],
  },
  {
    slug: "litsenziya-va-standartlar",
    title: "Litsenziya va farmatsevtika standartlari",
    description: "Litsenziya, GPP/GDP, tekshiruv va sertifikatlar",
    position: 2,
    folders: [
      {
        slug: "litsenziyalar",
        title: "7. Litsenziyalar",
        description: "Faoliyat litsenziyalari, ilovalar va amal qilish muddatlari.",
        iconTone: "purple",
        position: 1,
      },
      {
        slug: "gpp-sop",
        title: "8. GPP (SOP)",
        description: "Yaxshi dorixona amaliyoti va standart operatsion protseduralar.",
        iconTone: "green",
        position: 2,
      },
      {
        slug: "gdp",
        title: "9. GDP",
        description: "Dori vositalarini saqlash va tarqatish bilan bog‘liq standartlar hamda hujjatlar.",
        iconTone: "orange",
        position: 3,
      },
      {
        slug: "tekshiruvlar",
        title: "10. Tekshiruvlar",
        description: "Tekshiruv dalolatnomalari, aniqlangan kamchiliklar va bartaraf etish hujjatlari.",
        iconTone: "blue",
        position: 4,
      },
      {
        slug: "sanitariya-va-xavfsizlik",
        title: "11. Sanitariya va xavfsizlik",
        description: "Tozalik, dezinfeksiya, yong‘in xavfsizligi va nazorat jurnallari.",
        iconTone: "rose",
        position: 5,
      },
      {
        slug: "sertifikatlar",
        title: "12. Sertifikatlar",
        description: "Mahsulot sifati, muvofiqlik hujjatlari va tegishli sertifikatlar.",
        iconTone: "teal",
        position: 6,
      },
    ],
  },
  {
    slug: "xodimlar-va-hr",
    title: "Xodimlar va HR hujjatlari",
    description: "Shaxsiy papkalar, shartnomalar, buyruqlar va arizalar",
    position: 3,
    folders: [
      {
        slug: "xodimlar-hujjatlari",
        title: "13. Xodimlar hujjatlari",
        description: "Shaxsiy hujjatlar va xodimlarning elektron yig‘majildlari.",
        iconTone: "blue",
        position: 1,
      },
      {
        slug: "mehnat-shartnomalari",
        title: "14. Mehnat shartnomalari",
        description: "Mehnat shartnomalari, qo‘shimcha kelishuvlar va bekor qilish hujjatlari.",
        iconTone: "rose",
        position: 2,
      },
      {
        slug: "buyruqlar",
        title: "15. Buyruqlar",
        description: "Ishga qabul qilish, lavozim, filial, ta’til va ishdan bo‘shatish buyruqlari.",
        iconTone: "green",
        position: 3,
      },
      {
        slug: "lavozim-yoriqnomalari",
        title: "16. Lavozim yo‘riqnomalari",
        description: "Farmasevt, mudir, koordinator, omborchi va boshqa lavozimlar vazifalari.",
        iconTone: "purple",
        position: 4,
      },
      {
        slug: "oqitish-va-attestatsiya",
        title: "17. O‘qitish va attestatsiya",
        description: "O‘quv materiallari, test natijalari, malaka va attestatsiya hujjatlari.",
        iconTone: "orange",
        position: 5,
      },
      {
        slug: "arizalar",
        title: "18. Arizalar",
        description: "Xodimlarning yozma arizalari, tushuntirish xatlari va bildirishnomalari.",
        iconTone: "teal",
        position: 6,
      },
    ],
  },
];

export const HUJJATLAR_ALLOWED_EXTS = new Set([
  "pdf",
  "png",
  "jpg",
  "jpeg",
  "webp",
  "doc",
  "docx",
  "xls",
  "xlsx",
  "csv",
  "txt",
]);

export function mimeForExt(ext: string): string {
  const e = ext.toLowerCase();
  const map: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    webp: "image/webp",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    csv: "text/csv",
    txt: "text/plain",
  };
  return map[e] || "application/octet-stream";
}
