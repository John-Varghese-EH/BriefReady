"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Shield, Trash2, Undo2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export interface RedactionBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function normalizeRedactionBox(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  maxWidth: number,
  maxHeight: number
): RedactionBox | null {
  const x1 = Math.max(0, Math.min(maxWidth, Math.min(startX, endX)));
  const y1 = Math.max(0, Math.min(maxHeight, Math.min(startY, endY)));
  const x2 = Math.max(0, Math.min(maxWidth, Math.max(startX, endX)));
  const y2 = Math.max(0, Math.min(maxHeight, Math.max(startY, endY)));
  const width = x2 - x1;
  const height = y2 - y1;
  if (width < 6 || height < 6) return null;
  return { x: x1, y: y1, width, height };
}

export function burnRedactionsOntoContext(
  ctx: CanvasRenderingContext2D,
  boxes: readonly RedactionBox[]
): void {
  for (const box of boxes) {
    ctx.save();
    ctx.fillStyle = "#161614";
    ctx.fillRect(box.x, box.y, box.width, box.height);
    ctx.restore();
  }
}

interface ScreenshotRedactionModalProps {
  file: File | null;
  onCancel: () => void;
  onConfirm: (redactedFile: File) => void;
}

export function ScreenshotRedactionModal({
  file,
  onCancel,
  onConfirm,
}: ScreenshotRedactionModalProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const dragStartRef = useRef<{ x: number; y: number } | null>(null);

  const [boxes, setBoxes] = useState<RedactionBox[]>([]);
  const [draftBox, setDraftBox] = useState<RedactionBox | null>(null);
  const [loadedSize, setLoadedSize] = useState<{ width: number; height: number } | null>(null);

  useEffect(() => {
    if (!file) {
      imageRef.current = null;
      return;
    }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      imageRef.current = img;
      const maxDim = 2048;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      setLoadedSize({ width, height });
      setBoxes([]);
      setDraftBox(null);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      onConfirm(file);
    };
    img.src = url;
    return () => {
      URL.revokeObjectURL(url);
    };
  }, [file, onConfirm]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img || !loadedSize) return;
    canvas.width = loadedSize.width;
    canvas.height = loadedSize.height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, loadedSize.width, loadedSize.height);
    burnRedactionsOntoContext(ctx, boxes);
    if (draftBox) {
      ctx.save();
      ctx.fillStyle = "rgba(22, 22, 20, 0.55)";
      ctx.strokeStyle = "#ffffff";
      ctx.lineWidth = Math.max(2, Math.round(loadedSize.width / 400));
      ctx.fillRect(draftBox.x, draftBox.y, draftBox.width, draftBox.height);
      ctx.strokeRect(draftBox.x, draftBox.y, draftBox.width, draftBox.height);
      ctx.restore();
    }
  }, [loadedSize, boxes, draftBox]);

  const toCanvasCoords = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas || !loadedSize) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    return {
      x: ((clientX - rect.left) / rect.width) * loadedSize.width,
      y: ((clientY - rect.top) / rect.height) * loadedSize.height,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = pt;
    setDraftBox(null);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current || !loadedSize) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (!pt) return;
    setDraftBox(
      normalizeRedactionBox(
        dragStartRef.current.x,
        dragStartRef.current.y,
        pt.x,
        pt.y,
        loadedSize.width,
        loadedSize.height
      )
    );
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragStartRef.current || !loadedSize) return;
    const pt = toCanvasCoords(e.clientX, e.clientY);
    if (pt) {
      const box = normalizeRedactionBox(
        dragStartRef.current.x,
        dragStartRef.current.y,
        pt.x,
        pt.y,
        loadedSize.width,
        loadedSize.height
      );
      if (box) setBoxes((prev) => [...prev, box]);
    }
    dragStartRef.current = null;
    setDraftBox(null);
  };

  const handleApply = () => {
    if (!file) return;
    const img = imageRef.current;
    if (!img || !loadedSize || boxes.length === 0) {
      onConfirm(file);
      return;
    }

    const outCanvas = document.createElement("canvas");
    outCanvas.width = loadedSize.width;
    outCanvas.height = loadedSize.height;
    const ctx = outCanvas.getContext("2d");
    if (!ctx) {
      onConfirm(file);
      return;
    }
    ctx.drawImage(img, 0, 0, loadedSize.width, loadedSize.height);
    burnRedactionsOntoContext(ctx, boxes);

    const encode = (mime: "image/webp" | "image/jpeg", quality: number) =>
      new Promise<Blob | null>((resolve) =>
        outCanvas.toBlob((blob) => resolve(blob), mime, quality)
      );

    void (async () => {
      let blob = await encode("image/webp", 0.85);
      let ext = "webp";
      let outMime = "image/webp";
      if (!blob || blob.size > 1.5 * 1024 * 1024) {
        blob = await encode("image/jpeg", 0.85);
        ext = "jpg";
        outMime = "image/jpeg";
      }
      if (blob && blob.size > 1.5 * 1024 * 1024) {
        blob = await encode("image/jpeg", 0.72);
      }
      if (!blob) {
        onConfirm(file);
        return;
      }
      onConfirm(
        new File([blob], file.name.replace(/\.[^.]+$/, `.${ext}`), {
          type: outMime,
        })
      );
    })();
  };

  return (
    <Dialog.Root
      open={Boolean(file)}
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="no-print fixed inset-0 z-50 bg-black/55 backdrop-blur-[2px]" />
        <Dialog.Content className="no-print fixed left-1/2 top-1/2 z-50 flex max-h-[90dvh] w-[min(94vw,680px)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-hairline bg-surface p-4 shadow-2xl focus:outline-none sm:p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <Dialog.Title className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Shield className="h-4 w-4 text-[var(--ev-confirmed-ink)]" strokeWidth={1.5} />
                <span>Redact Screenshot Before OCR</span>
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-xs leading-relaxed text-ink-secondary">
                Drag boxes over names, phone numbers, or headers. Masked pixels are burned out locally in your browser before uploading.
              </Dialog.Description>
            </div>
            <button
              type="button"
              onClick={onCancel}
              aria-label="Cancel screenshot upload"
              className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-hairline text-ink-secondary hover:border-strong hover:text-ink"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>
          </div>

          <div className="mt-3 flex min-h-0 flex-1 items-center justify-center overflow-auto rounded-xl border border-hairline bg-subtle/60 p-2">
            <canvas
              ref={canvasRef}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              className="max-h-[54dvh] max-w-full cursor-crosshair touch-none rounded-lg border border-hairline"
              aria-label="Screenshot redaction canvas"
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={boxes.length === 0}
                onClick={() => setBoxes((prev) => prev.slice(0, -1))}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink-secondary hover:border-strong hover:text-ink disabled:opacity-45"
              >
                <Undo2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Undo</span>
              </button>
              <button
                type="button"
                disabled={boxes.length === 0}
                onClick={() => setBoxes([])}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-hairline bg-surface px-2.5 text-xs font-medium text-ink-secondary hover:border-strong hover:text-ink disabled:opacity-45"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Clear</span>
              </button>
              <span className="ml-1 font-mono text-[10px] text-ink-muted">
                {boxes.length} mask{boxes.length === 1 ? "" : "s"}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onCancel}
                className="h-8 rounded-lg border border-hairline bg-surface px-3 text-xs font-medium text-ink-secondary hover:border-strong hover:text-ink"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleApply}
                className="h-8 rounded-lg bg-accent px-3.5 text-xs font-semibold text-accent-ink hover:opacity-90"
              >
                Apply &amp; Scan
              </button>
            </div>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
