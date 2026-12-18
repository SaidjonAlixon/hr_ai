import { useHujjatDocPreview } from "@/lib/hujjatlar-api";

const DOC_CSS = `
  html, body { margin: 0; padding: 0; background: #f8fafc; color: #0f172a; }
  body { font-family: "Segoe UI", Calibri, Arial, sans-serif; font-size: 15px; line-height: 1.55; }
  .page { max-width: 820px; margin: 0 auto; padding: 28px 32px 40px; background: #fff; min-height: 70vh; box-shadow: 0 0 0 1px #e2e8f0; }
  p { margin: 0 0 0.75em; }
  h1, h2, h3, h4 { margin: 1em 0 0.45em; line-height: 1.25; }
  table { border-collapse: collapse; width: 100%; margin: 0.75em 0; }
  td, th { border: 1px solid #cbd5e1; padding: 6px 8px; vertical-align: top; }
  img { max-width: 100%; height: auto; }
  a { color: #0f766e; }
  ul, ol { margin: 0 0 0.75em 1.25em; }
`;

export function HujjatDocPreview({ fileId }: { fileId: number }) {
  const q = useHujjatDocPreview(fileId, true);

  if (q.isLoading) {
    return <p className="px-4 py-10 text-center text-sm text-muted-foreground">Hujjat ochilmoqda…</p>;
  }
  if (q.isError || !q.data?.html) {
    return (
      <p className="px-4 py-10 text-center text-sm text-rose-600">
        {q.error instanceof Error ? q.error.message : "Hujjat ochilmadi"}
      </p>
    );
  }

  const srcDoc = `<!doctype html><html><head><meta charset="utf-8"><style>${DOC_CSS}</style></head><body><div class="page">${q.data.html}</div></body></html>`;

  return (
    <iframe
      title="Word hujjat"
      sandbox=""
      srcDoc={srcDoc}
      className="h-[75vh] w-full border-0 bg-slate-100"
    />
  );
}
