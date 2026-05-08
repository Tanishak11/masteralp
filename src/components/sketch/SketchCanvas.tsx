"use client";

import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import { Eraser, PenLine, RotateCcw, Trash2 } from "lucide-react";

import { cn } from "@/lib/utils";

/**
 * SketchCanvas — Phase 25 (Pillar 9) P-sketch/1.
 *
 * The 13th-question-type drawing primitive. Plan §4.9: HTML5 canvas
 * with pen + eraser + undo + clear; on submit the canvas is
 * rasterized and routed to the existing `analyze_student_work` vision
 * tool for grading.
 *
 * This first slice ships ONLY the drawing primitive — no question
 * pipeline wiring. The component exposes an imperative ref with
 * `getDataUrl()` so future slices can grab the PNG payload at submit
 * time without re-implementing the canvas read.
 *
 * Stroke history is kept as an array of point arrays so undo doesn't
 * need pixel-level diff — pop a stroke, repaint from history. Cheap
 * and exact.
 *
 * Drawing primitive design choices:
 *  - Pointer events (not mouse) so pen / touch / mouse all work uniformly.
 *  - 2× DPI scaling under the hood (dataUrl is sharp on retina exports).
 *  - Pen width fixed at 3px; eraser at 18px. No size picker — the plan
 *    deliberately skips polish to keep the primitive calm.
 *  - Eraser uses globalCompositeOperation = "destination-out" so it
 *    actually removes ink rather than painting over with white (which
 *    would survive vision-grading as a stroke).
 *
 * Out of scope for this slice (each is a clean follow-on):
 *  - Question pipeline integration (extendedType: SKETCH)
 *  - Upload pipeline (rasterize → GCS → SessionQuestion.sketchPngUrl)
 *  - Open-Response Grader at sketch rubric
 *  - Pen color / pen width pickers
 *  - Pinch-to-zoom on touch
 */

type Tool = "pen" | "eraser";
type Stroke = {
  tool: Tool;
  points: Array<{ x: number; y: number }>;
};

export type SketchCanvasHandle = {
  /** Returns the canvas as a PNG data URL. Empty canvas returns
   *  the dataUrl of the white background — callers should check
   *  `isEmpty()` first if they want to suppress empty submissions. */
  getDataUrl: () => string;
  /** True when no strokes have been drawn since the last clear. */
  isEmpty: () => boolean;
  /** Programmatic clear (e.g. on submit success). */
  clear: () => void;
};

export const SketchCanvas = forwardRef<
  SketchCanvasHandle,
  {
    /** Logical (CSS) width — actual canvas is 2× for retina sharpness. */
    width?: number;
    height?: number;
    className?: string;
  }
>(function SketchCanvas(
  { width = 720, height = 360, className },
  ref,
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const drawingRef = useRef<Stroke | null>(null);
  const [tool, setTool] = useState<Tool>("pen");
  const [, forceRender] = useState(0);

  const dpr = typeof window !== "undefined" ? window.devicePixelRatio || 1 : 1;

  // ─── Canvas wiring ──────────────────────────────────────────

  const repaint = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.save();
    // Reset transform before clearing — otherwise scale stacks.
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    const allStrokes = drawingRef.current
      ? [...strokesRef.current, drawingRef.current]
      : strokesRef.current;
    for (const s of allStrokes) {
      if (s.points.length === 0) continue;
      ctx.beginPath();
      ctx.moveTo(s.points[0].x, s.points[0].y);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i].x, s.points[i].y);
      }
      if (s.tool === "eraser") {
        ctx.globalCompositeOperation = "destination-out";
        ctx.lineWidth = 18;
        ctx.strokeStyle = "rgba(0,0,0,1)";
      } else {
        ctx.globalCompositeOperation = "source-over";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "#0a0a0a";
      }
      ctx.stroke();
    }
    ctx.restore();
  }, [dpr]);

  // Set up the HiDPI backing store + initial paint.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    repaint();
  }, [width, height, dpr, repaint]);

  // Pointer event handlers — translate page coords to canvas-local.
  const pointFromEvent = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    },
    [],
  );

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    canvasRef.current?.setPointerCapture(e.pointerId);
    drawingRef.current = { tool, points: [pointFromEvent(e)] };
    repaint();
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    drawingRef.current.points.push(pointFromEvent(e));
    repaint();
  };

  const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    canvasRef.current?.releasePointerCapture(e.pointerId);
    if (drawingRef.current.points.length > 1) {
      strokesRef.current.push(drawingRef.current);
    }
    drawingRef.current = null;
    forceRender((n) => n + 1); // re-render to refresh undo button enabled state
  };

  // ─── Imperative API ─────────────────────────────────────────

  useImperativeHandle(
    ref,
    () => ({
      getDataUrl: () => canvasRef.current?.toDataURL("image/png") ?? "",
      isEmpty: () => strokesRef.current.length === 0,
      clear: () => {
        strokesRef.current = [];
        drawingRef.current = null;
        repaint();
        forceRender((n) => n + 1);
      },
    }),
    [repaint],
  );

  // ─── Toolbar actions ────────────────────────────────────────

  function undo() {
    if (strokesRef.current.length === 0) return;
    strokesRef.current.pop();
    repaint();
    forceRender((n) => n + 1);
  }

  function clearAll() {
    strokesRef.current = [];
    drawingRef.current = null;
    repaint();
    forceRender((n) => n + 1);
  }

  // The ref is the source of truth for stroke history; every mutation
  // ends with forceRender(), so reading it during render is safe.
  // The general `react-hooks/refs` rule still flags this read.
  // eslint-disable-next-line react-hooks/refs
  const canUndo = strokesRef.current.length > 0;

  return (
    <div className={cn("inline-flex flex-col gap-2", className)}>
      <canvas
        ref={canvasRef}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        className={cn(
          "rounded-card border border-border bg-white shadow-[var(--depth-1)]",
          "touch-none cursor-crosshair",
        )}
        data-testid="sketch-canvas"
      />
      <div
        className="flex items-center gap-2"
        role="toolbar"
        aria-label="Sketch tools"
      >
        <ToolButton
          active={tool === "pen"}
          onClick={() => setTool("pen")}
          icon={<PenLine className="h-3.5 w-3.5" aria-hidden />}
          label="Pen"
        />
        <ToolButton
          active={tool === "eraser"}
          onClick={() => setTool("eraser")}
          icon={<Eraser className="h-3.5 w-3.5" aria-hidden />}
          label="Eraser"
        />
        <span className="mx-1 h-4 w-px bg-border" aria-hidden />
        <ToolButton
          active={false}
          disabled={!canUndo}
          onClick={undo}
          icon={<RotateCcw className="h-3.5 w-3.5" aria-hidden />}
          label="Undo"
        />
        <ToolButton
          active={false}
          disabled={!canUndo}
          onClick={clearAll}
          icon={<Trash2 className="h-3.5 w-3.5" aria-hidden />}
          label="Clear"
        />
      </div>
    </div>
  );
});

function ToolButton({
  active,
  disabled,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  disabled?: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-pill border px-2.5 py-1 text-[11px] font-semibold",
        "transition-colors",
        active
          ? "border-momentum bg-momentum/10 text-ink"
          : "border-border bg-card text-ink hover:bg-canvas",
        "disabled:cursor-not-allowed disabled:opacity-40",
      )}
    >
      {icon}
      {label}
    </button>
  );
}
