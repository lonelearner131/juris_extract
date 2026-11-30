"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Crosshair,
  FileWarning,
  SearchCheck,
  ZoomIn,
  ZoomOut,
} from "lucide-react";

interface HighlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface IndexedTextItem {
  start: number;
  end: number;
  rect: HighlightRect;
}

interface PdfHighlightViewerProps {
  pdfUrl: string;
  targetPage: number;
  verbatimQuote: string;
  onPageChange?: (page: number) => void;
}

function normalizeForMatch(input: string): string {
  return input
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/-\s+/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function findBestMatchRange(
  pageNormalized: string,
  quoteRaw: string,
): { start: number; end: number; mode: "exact" | "fuzzy" } | null {
  const quoteNorm = normalizeForMatch(quoteRaw);
  if (!quoteNorm || quoteNorm.length < 4 || !pageNormalized) return null;

  const exactIdx = pageNormalized.indexOf(quoteNorm);
  if (exactIdx !== -1) {
    return { start: exactIdx, end: exactIdx + quoteNorm.length, mode: "exact" };
  }

  // Fuzzy sliding-window token match for minor OCR/line-wrap discrepancies
  const quoteWords = quoteNorm.split(" ").filter((w) => w.length > 2);
  if (quoteWords.length < 3) return null;

  // Try matching substantial anchor slices from start/middle of quote
  const windowSizes = [
    Math.min(8, quoteWords.length),
    Math.min(5, quoteWords.length),
    Math.min(4, quoteWords.length),
  ];

  for (const winSize of windowSizes) {
    for (let i = 0; i <= quoteWords.length - winSize; i += 1) {
      const slice = quoteWords.slice(i, i + winSize).join(" ");
      const idx = pageNormalized.indexOf(slice);
      if (idx !== -1) {
        const estimatedEnd = Math.min(pageNormalized.length, idx + quoteNorm.length);
        return { start: idx, end: estimatedEnd, mode: "fuzzy" };
      }
    }
  }

  return null;
}

export function PdfHighlightViewer({
  pdfUrl,
  targetPage,
  verbatimQuote,
  onPageChange,
}: PdfHighlightViewerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const firstHighlightRef = useRef<HTMLDivElement | null>(null);
  const pdfDocRef = useRef<unknown>(null);

  const [numPages, setNumPages] = useState(0);
  const [currentPage, setCurrentPage] = useState(Math.max(1, targetPage || 1));
  const [scale, setScale] = useState(1.15);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const [highlights, setHighlights] = useState<HighlightRect[]>([]);
  const [matchMode, setMatchMode] = useState<"exact" | "fuzzy" | "none">("none");
  const [suggestedPage, setSuggestedPage] = useState<number | null>(null);

  useEffect(() => {
    const safeTarget = Math.max(1, targetPage || 1);
    setCurrentPage(numPages > 0 ? Math.min(safeTarget, numPages) : safeTarget);
  }, [targetPage, numPages]);

  // Load PDF document strictly on client side
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSuggestedPage(null);

    async function loadPdf() {
      try {
        const pdfjsLib = await import("pdfjs-dist");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        const loadingTask = pdfjsLib.getDocument({ url: pdfUrl });
        const doc = await loadingTask.promise;
        if (cancelled) {
          await doc.destroy();
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        setCurrentPage((prev) => Math.min(Math.max(1, prev), doc.numPages));
        setLoading(false);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : "Failed to load PDF document.");
          setLoading(false);
        }
      }
    }

    loadPdf();
    return () => {
      cancelled = true;
    };
  }, [pdfUrl]);

  const renderPage = useCallback(async () => {
    const doc = pdfDocRef.current as {
      numPages: number;
      getPage: (n: number) => Promise<{
        getViewport: (opts: { scale: number }) => {
          width: number;
          height: number;
          transform: number[];
        };
        render: (opts: {
          canvasContext: CanvasRenderingContext2D;
          viewport: unknown;
          transform?: number[];
        }) => { promise: Promise<void>; cancel: () => void };
        getTextContent: () => Promise<{
          items: Array<{
            str?: string;
            transform?: number[];
            width?: number;
            height?: number;
          }>;
        }>;
      }>;
    } | null;

    if (!doc || !canvasRef.current || currentPage < 1 || currentPage > doc.numPages) {
      return;
    }

    try {
      const pdfjsLib = await import("pdfjs-dist");
      const page = await doc.getPage(currentPage);
      const viewport = page.getViewport({ scale });
      const canvas = canvasRef.current;
      const context = canvas.getContext("2d");
      if (!context) return;

      const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;
      canvas.width = Math.floor(viewport.width * dpr);
      canvas.height = Math.floor(viewport.height * dpr);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      setViewportSize({ width: viewport.width, height: viewport.height });

      const renderTask = page.render({
        canvasContext: context,
        viewport,
        transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
      });
      await renderTask.promise;

      // Extract text items and map normalized character positions to bounding boxes
      const textContent = await page.getTextContent();
      const indexedItems: IndexedTextItem[] = [];
      let joined = "";

      for (const item of textContent.items) {
        const rawStr = item.str || "";
        const norm = normalizeForMatch(rawStr);
        if (!norm || !item.transform) continue;

        const tx = pdfjsLib.Util.transform(viewport.transform, item.transform);
        const fontHeight = Math.hypot(tx[2], tx[3]) || (item.height || 10) * scale;
        const boxWidth = Math.max(8, (item.width || rawStr.length * 4) * scale);
        const boxHeight = Math.max(10, fontHeight * 1.15);
        const left = tx[4];
        const top = tx[5] - fontHeight;

        const start = joined.length > 0 ? joined.length + 1 : 0;
        joined = joined.length > 0 ? `${joined} ${norm}` : norm;
        const end = joined.length;

        indexedItems.push({
          start,
          end,
          rect: { left, top, width: boxWidth, height: boxHeight },
        });
      }

      const match = findBestMatchRange(joined, verbatimQuote);
      if (match) {
        const matchedRects = indexedItems
          .filter((it) => it.end >= match.start && it.start <= match.end)
          .map((it) => it.rect);
        setHighlights(matchedRects);
        setMatchMode(match.mode);
        setSuggestedPage(null);
      } else {
        setHighlights([]);
        setMatchMode("none");

        // Search remaining pages quickly if quote was provided
        if (verbatimQuote.trim().length > 8 && doc.numPages > 1) {
          let foundOn: number | null = null;
          for (let p = 1; p <= doc.numPages; p += 1) {
            if (p === currentPage) continue;
            const otherPage = await doc.getPage(p);
            const tc = await otherPage.getTextContent();
            const text = normalizeForMatch(tc.items.map((i) => i.str || "").join(" "));
            if (findBestMatchRange(text, verbatimQuote)) {
              foundOn = p;
              break;
            }
          }
          setSuggestedPage(foundOn);
        }
      }
    } catch (err) {
      console.error("PDF page render error:", err);
    }
  }, [currentPage, scale, verbatimQuote]);

  useEffect(() => {
    if (!loading && !error) {
      renderPage();
    }
  }, [loading, error, renderPage]);

  useEffect(() => {
    if (highlights.length > 0 && firstHighlightRef.current) {
      firstHighlightRef.current.scrollIntoView({
        behavior: "smooth",
        block: "center",
      });
    }
  }, [highlights]);

  const goToPage = (nextPage: number) => {
    const clamped = Math.min(Math.max(1, nextPage), Math.max(1, numPages));
    setCurrentPage(clamped);
    onPageChange?.(clamped);
  };

  return (
    <div className="flex h-full flex-col rounded-md border border-[#E2E8F0] bg-white">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => goToPage(currentPage - 1)}
            disabled={currentPage <= 1 || loading}
            aria-label="Previous page"
            className="rounded border border-[#E2E8F0] bg-white p-1 text-[#475569] hover:border-[#CBD5E1] disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" strokeWidth={1.75} />
          </button>
          <span className="px-1.5 font-mono text-xs font-medium tabular-nums text-[#0F172A]">
            P.{String(currentPage).padStart(2, "0")} / {String(numPages || 1).padStart(2, "0")}
          </span>
          <button
            type="button"
            onClick={() => goToPage(currentPage + 1)}
            disabled={currentPage >= numPages || loading}
            aria-label="Next page"
            className="rounded border border-[#E2E8F0] bg-white p-1 text-[#475569] hover:border-[#CBD5E1] disabled:opacity-40"
          >
            <ChevronRight className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="flex items-center gap-2">
          {matchMode !== "none" ? (
            <span className="inline-flex items-center gap-1 rounded border border-[#FDBA74] bg-[#FFF7ED] px-2 py-0.5 font-mono text-[11px] font-medium text-[#C2410C]">
              <SearchCheck className="h-3.5 w-3.5 text-[#F38020]" strokeWidth={1.75} />
              {matchMode === "exact" ? "Exact Quote Match" : "Fuzzy Quote Match"} ({highlights.length})
            </span>
          ) : suggestedPage ? (
            <button
              type="button"
              onClick={() => goToPage(suggestedPage)}
              className="inline-flex items-center gap-1 rounded border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-0.5 font-mono text-[11px] font-medium text-[#0051C3] hover:bg-[#DBEAFE]"
            >
              <Crosshair className="h-3.5 w-3.5" strokeWidth={1.75} />
              Found on P.{String(suggestedPage).padStart(2, "0")} — Jump
            </button>
          ) : (
            <span className="inline-flex items-center gap-1 rounded border border-[#E2E8F0] bg-white px-2 py-0.5 font-mono text-[11px] text-[#64748B]">
              {verbatimQuote.trim() ? "No exact text match" : "Select an item to trace"}
            </span>
          )}

          <div className="flex items-center gap-1 border-l border-[#E2E8F0] pl-2">
            <button
              type="button"
              onClick={() => setScale((s) => Math.max(0.75, +(s - 0.15).toFixed(2)))}
              aria-label="Zoom out"
              className="rounded border border-[#E2E8F0] bg-white p-1 text-[#475569] hover:border-[#CBD5E1]"
            >
              <ZoomOut className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
            <span className="w-11 text-center font-mono text-[11px] tabular-nums text-[#475569]">
              {Math.round(scale * 100)}%
            </span>
            <button
              type="button"
              onClick={() => setScale((s) => Math.min(2, +(s + 0.15).toFixed(2)))}
              aria-label="Zoom in"
              className="rounded border border-[#E2E8F0] bg-white p-1 text-[#475569] hover:border-[#CBD5E1]"
            >
              <ZoomIn className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          </div>
        </div>
      </div>

      {/* PDF Canvas & Amber Highlight Overlay */}
      <div className="relative flex-1 overflow-auto bg-[#F1F5F9] p-4">
        {loading && (
          <div className="flex h-64 items-center justify-center font-mono text-xs text-[#64748B]">
            Loading PDF source document...
          </div>
        )}

        {error && (
          <div className="flex h-64 flex-col items-center justify-center gap-2 rounded border border-[#FECACA] bg-[#FEF2F2] p-4 text-center">
            <FileWarning className="h-5 w-5 text-[#DC2626]" strokeWidth={1.75} />
            <p className="text-xs font-medium text-[#DC2626]">{error}</p>
          </div>
        )}

        {!error && (
          <div
            className="relative mx-auto border border-[#CBD5E1] bg-white"
            style={{
              width: viewportSize.width || "auto",
              height: viewportSize.height || "auto",
              display: loading ? "none" : "block",
            }}
          >
            <canvas ref={canvasRef} className="block" />
            <div className="pointer-events-none absolute inset-0">
              {highlights.map((rect, idx) => (
                <div
                  key={`${rect.left}-${rect.top}-${idx}`}
                  ref={idx === 0 ? firstHighlightRef : undefined}
                  style={{
                    position: "absolute",
                    left: `${rect.left}px`,
                    top: `${rect.top}px`,
                    width: `${rect.width}px`,
                    height: `${rect.height}px`,
                    backgroundColor: "rgba(243, 128, 32, 0.30)",
                    borderLeft: "3px solid #F38020",
                    borderRadius: "2px",
                  }}
                />
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
