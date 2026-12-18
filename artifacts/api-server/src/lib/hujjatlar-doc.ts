import mammoth from "mammoth";
import WordExtractor from "word-extractor";

export const HUJJAT_DOC_EXTS = new Set(["docx", "doc"]);

const MAX_HTML_CHARS = 1_500_000;

const ALLOWED_TAGS = new Set([
  "p",
  "br",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "a",
  "img",
  "span",
  "div",
  "blockquote",
  "hr",
  "sub",
  "sup",
]);

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function safeUrl(value: string, image: boolean) {
  const url = value.trim();
  if (image) return /^data:image\/(png|jpe?g|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(url) ? url : "";
  if (/^(https?:|mailto:)/i.test(url)) return url;
  return "";
}

export function sanitizeHujjatDocHtml(html: string) {
  return html.replace(/<\/?([a-z0-9]+)([^>]*)>/gi, (full, rawTag: string, rawAttrs: string) => {
    const tag = rawTag.toLowerCase();
    const closing = full.startsWith("</");
    if (!ALLOWED_TAGS.has(tag)) return "";
    if (closing) return `</${tag}>`;
    if (tag === "br" || tag === "hr") return `<${tag}>`;

    const attrs: string[] = [];
    const attrRe = /([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
    let match: RegExpExecArray | null;
    while ((match = attrRe.exec(rawAttrs))) {
      const name = match[1].toLowerCase();
      const value = match[3] ?? match[4] ?? match[5] ?? "";
      if (tag === "a" && name === "href") {
        const href = safeUrl(value, false);
        if (href) attrs.push(`href="${escapeHtml(href)}"`, 'rel="noopener noreferrer"', 'target="_blank"');
      } else if (tag === "img" && name === "src") {
        const src = safeUrl(value, true);
        if (src) attrs.push(`src="${src}"`);
      } else if (tag === "img" && name === "alt") {
        attrs.push(`alt="${escapeHtml(value)}"`);
      } else if ((tag === "td" || tag === "th") && (name === "colspan" || name === "rowspan")) {
        if (/^\d{1,2}$/.test(value)) attrs.push(`${name}="${value}"`);
      }
    }
    if (tag === "img" && !attrs.some((item) => item.startsWith("src="))) return "";
    return attrs.length ? `<${tag} ${attrs.join(" ")}>` : `<${tag}>`;
  });
}

function textToHtml(text: string) {
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);
  if (!blocks.length) return "<p></p>";
  return blocks.map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`).join("");
}

export async function previewHujjatDoc(buffer: Buffer, ext: string): Promise<{ html: string }> {
  const kind = ext.toLowerCase();
  try {
    if (kind === "docx") {
      const result = await mammoth.convertToHtml({ buffer });
      const html = sanitizeHujjatDocHtml(result.value || "");
      if (!html.trim()) throw new Error("empty");
      return { html: html.length > MAX_HTML_CHARS ? `${html.slice(0, MAX_HTML_CHARS)}<p>Hujjatning qolgan qismi qisqartirildi.</p>` : html };
    }
    if (kind === "doc") {
      const extractor = new WordExtractor();
      const extracted = await extractor.extract(buffer);
      const body = String(extracted.getBody() || "").trim();
      if (!body) throw new Error("empty");
      return { html: textToHtml(body) };
    }
  } catch {
    throw new Error(
      kind === "doc"
        ? "Eski .doc faylni sahifada ochib bo‘lmadi. Uni .docx qilib saqlang yoki yuklab oling."
        : "Word hujjatini ochib bo‘lmadi",
    );
  }
  throw new Error("Bu fayl Word hujjati emas");
}
