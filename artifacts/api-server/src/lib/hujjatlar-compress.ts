import type sharpType from "sharp";
import { PDFDocument, PDFName, PDFNumber, PDFRawStream, type PDFDict } from "pdf-lib";
import { logger } from "./logger";

type Sharp = typeof sharpType;
let sharpLoad: Promise<Sharp | null> | null = null;

/** VPS protsessori sharp binarini qo‘llamasligi mumkin — import xatosi API ni yiqitmasin */
function loadSharp(): Promise<Sharp | null> {
  if (!sharpLoad) {
    sharpLoad = import("sharp")
      .then((m) => (m.default ?? m) as unknown as Sharp)
      .catch((err) => {
        logger.warn({ err: (err as Error)?.message }, "sharp unavailable — image compression disabled");
        return null;
      });
  }
  return sharpLoad;
}

/** Matn o‘qiladigan bo‘lib qolishi uchun: A4 skan ~300 dpi ≈ 2480×3508 */
const IMAGE_MAX_SIDE = 2800;
const IMAGE_QUALITY = 84;
const PDF_IMAGE_MAX_SIDE = 2400;
const PDF_IMAGE_QUALITY = 80;
/** Bundan kichik PDF rasmlarini qayta kodlash foyda bermaydi */
const PDF_IMAGE_MIN_BYTES = 60 * 1024;
/** Kamida shuncha tejalsa siqilgan versiya olinadi */
const MIN_SAVING_RATIO = 0.03;

export type CompressResult = {
  buffer: Buffer;
  compressed: boolean;
  originalBytes: number;
};

function pick(original: Buffer, candidate: Buffer | null): CompressResult {
  const originalBytes = original.length;
  if (candidate && candidate.length > 0 && candidate.length < originalBytes * (1 - MIN_SAVING_RATIO)) {
    return { buffer: candidate, compressed: true, originalBytes };
  }
  return { buffer: original, compressed: false, originalBytes };
}

async function compressImage(buffer: Buffer, ext: string): Promise<Buffer | null> {
  const sharp = await loadSharp();
  if (!sharp) return null;
  const img = sharp(buffer, { failOn: "none" }).rotate().resize({
    width: IMAGE_MAX_SIDE,
    height: IMAGE_MAX_SIDE,
    fit: "inside",
    withoutEnlargement: true,
  });
  if (ext === "jpg" || ext === "jpeg") {
    return img.jpeg({ quality: IMAGE_QUALITY, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer();
  }
  if (ext === "png") {
    return img.png({ compressionLevel: 9, adaptiveFiltering: true, effort: 10 }).toBuffer();
  }
  if (ext === "webp") {
    return img.webp({ quality: IMAGE_QUALITY, effort: 6 }).toBuffer();
  }
  return null;
}

function filterNames(dict: PDFDict): string[] {
  const f = dict.lookup(PDFName.of("Filter"));
  if (!f) return [];
  if (f instanceof PDFName) return [f.asString()];
  const arr = f as unknown as { asArray?: () => unknown[] };
  if (typeof arr.asArray === "function") {
    return arr.asArray().map((x) => (x instanceof PDFName ? x.asString() : String(x)));
  }
  return [];
}

/** Faqat xavfsiz holatlar: bitta DCTDecode, RGB/Gray, 8 bit, Decode massivsiz */
async function recompressPdfImages(doc: PDFDocument): Promise<number> {
  const sharp = await loadSharp();
  if (!sharp) return 0;
  let replaced = 0;
  for (const [ref, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    if (dict.lookup(PDFName.of("Subtype")) !== PDFName.of("Image")) continue;
    const filters = filterNames(dict);
    if (filters.length !== 1 || filters[0] !== "/DCTDecode") continue;
    if (dict.lookup(PDFName.of("Decode")) || dict.lookup(PDFName.of("DecodeParms"))) continue;
    const bpc = dict.lookup(PDFName.of("BitsPerComponent"));
    if (!(bpc instanceof PDFNumber) || bpc.asNumber() !== 8) continue;
    const cs = dict.lookup(PDFName.of("ColorSpace"));
    const isRgb = cs === PDFName.of("DeviceRGB");
    const isGray = cs === PDFName.of("DeviceGray");
    if (!isRgb && !isGray) continue;
    const raw = Buffer.from(obj.contents);
    if (raw.length < PDF_IMAGE_MIN_BYTES) continue;

    try {
      const meta = await sharp(raw, { failOn: "none" }).metadata();
      const channels = meta.channels ?? 0;
      if ((isRgb && channels !== 3) || (isGray && channels !== 1)) continue;
      let pipeline = sharp(raw, { failOn: "none" }).resize({
        width: PDF_IMAGE_MAX_SIDE,
        height: PDF_IMAGE_MAX_SIDE,
        fit: "inside",
        withoutEnlargement: true,
      });
      if (isGray) pipeline = pipeline.toColourspace("b-w");
      const { data, info } = await pipeline
        .jpeg({ quality: PDF_IMAGE_QUALITY, mozjpeg: true })
        .toBuffer({ resolveWithObject: true });
      if (data.length >= raw.length * 0.9) continue;
      if ((isGray && info.channels !== 1) || (isRgb && info.channels !== 3)) continue;
      dict.set(PDFName.of("Width"), PDFNumber.of(info.width));
      dict.set(PDFName.of("Height"), PDFNumber.of(info.height));
      dict.set(PDFName.of("Length"), PDFNumber.of(data.length));
      doc.context.assign(ref, PDFRawStream.of(dict, new Uint8Array(data)));
      replaced++;
    } catch {
      /* shu rasmni o‘tkazib yuboramiz */
    }
  }
  return replaced;
}

async function compressPdf(buffer: Buffer): Promise<Buffer | null> {
  // Qayta saqlash raqamli imzoni buzadi
  if (buffer.includes("/ByteRange") || buffer.includes("/Type /Sig") || buffer.includes("/Type/Sig")) return null;
  const doc = await PDFDocument.load(buffer, { updateMetadata: false });
  if (doc.isEncrypted) return null;
  const pages = doc.getPageCount();
  await recompressPdfImages(doc);
  const out = Buffer.from(await doc.save({ useObjectStreams: true, updateFieldAppearances: false }));
  const check = await PDFDocument.load(out, { updateMetadata: false });
  if (check.getPageCount() !== pages) return null;
  return out;
}

/** Hujjatni sifatini saqlagan holda kichraytiradi; xato bo‘lsa asl fayl qaytadi */
export async function compressHujjatBuffer(buffer: Buffer, ext: string): Promise<CompressResult> {
  const e = ext.toLowerCase();
  try {
    if (["jpg", "jpeg", "png", "webp"].includes(e)) return pick(buffer, await compressImage(buffer, e));
    if (e === "pdf") return pick(buffer, await compressPdf(buffer));
  } catch (err) {
    logger.warn({ err, ext: e, bytes: buffer.length }, "hujjat compress skipped");
  }
  return pick(buffer, null);
}
