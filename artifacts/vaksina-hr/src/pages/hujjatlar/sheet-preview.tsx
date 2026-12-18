import { useMemo, useState } from "react";
import { useHujjatSheetPreview } from "@/lib/hujjatlar-api";
import { cn } from "@/lib/utils";

function colLabel(index: number) {
  let n = index + 1;
  let label = "";
  while (n > 0) {
    const rem = (n - 1) % 26;
    label = String.fromCharCode(65 + rem) + label;
    n = Math.floor((n - 1) / 26);
  }
  return label;
}

export function HujjatSheetPreview({ fileId }: { fileId: number }) {
  const q = useHujjatSheetPreview(fileId, true);
  const sheets = q.data?.sheets ?? [];
  const [active, setActive] = useState(0);
  const sheet = sheets[Math.min(active, Math.max(sheets.length - 1, 0))];
  const colCount = useMemo(() => {
    if (!sheet) return 0;
    return Math.min(sheet.totalCols || sheet.rows[0]?.length || 0, 40);
  }, [sheet]);

  if (q.isLoading) {
    return <p className="px-4 py-10 text-center text-sm text-muted-foreground">Jadval ochilmoqda…</p>;
  }
  if (q.isError || !sheet) {
    return (
      <p className="px-4 py-10 text-center text-sm text-rose-600">
        {q.error instanceof Error ? q.error.message : "Jadval ochilmadi"}
      </p>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {sheets.length > 1 ? (
        <div className="flex gap-1 overflow-x-auto border-b border-border px-3 py-2">
          {sheets.map((item, index) => (
            <button
              key={`${item.name}-${index}`}
              type="button"
              onClick={() => setActive(index)}
              className={cn(
                "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold",
                index === active
                  ? "bg-teal-700 text-white"
                  : "bg-muted text-foreground hover:bg-muted/80",
              )}
            >
              {item.name}
            </button>
          ))}
        </div>
      ) : null}
      {sheet.truncated ? (
        <p className="border-b border-border px-4 py-2 text-xs text-muted-foreground">
          Ko‘rish uchun birinchi {sheet.rows.length} qator va {colCount} ustun chiqarildi. To‘liq fayl:{" "}
          {sheet.totalRows} qator, {sheet.totalCols} ustun.
        </p>
      ) : null}
      {sheet.rows.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-muted-foreground">Bu varaq bo‘sh.</p>
      ) : (
        <div className="min-h-0 flex-1 overflow-auto">
          <table className="min-w-full border-collapse text-left text-xs">
            <thead className="sticky top-0 z-10 bg-muted">
              <tr>
                <th className="border border-border px-2 py-1.5 font-semibold text-muted-foreground">#</th>
                {Array.from({ length: colCount }, (_, index) => (
                  <th
                    key={index}
                    className="border border-border px-2 py-1.5 font-semibold text-muted-foreground"
                  >
                    {colLabel(index)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="odd:bg-background even:bg-muted/40">
                  <td className="border border-border px-2 py-1 text-muted-foreground">{rowIndex + 1}</td>
                  {Array.from({ length: colCount }, (_, colIndex) => (
                    <td
                      key={colIndex}
                      className="max-w-[240px] truncate border border-border px-2 py-1 text-foreground"
                      title={row[colIndex] || ""}
                    >
                      {row[colIndex] || ""}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
