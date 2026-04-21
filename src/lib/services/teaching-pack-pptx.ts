// ───────────────────────────────────────────────────────────────────────────
//  teaching-pack-pptx.ts
//
//  Pure PPTX rendering. Pure function — no DB, no auth, no streaming.
//
//  Visual style: clean modern academic deck.
//    • Title slide: full-bleed off-white, bold serif title, slim accent
//      bar, course/week metadata at the bottom.
//    • Content slides: white master, indigo accent bar on the left edge,
//      title in bold sans, bullets in regular sans with ample line-height,
//      footer with course code and slide-number / total.
//    • Speaker notes go in PowerPoint's notes pane.
// ───────────────────────────────────────────────────────────────────────────

import PptxGenJS from "pptxgenjs";

import type { SlideSpec } from "./teaching-pack-generator";

export interface PptxHeader {
  courseCode: string;
  courseTitle: string;
  weekLabel?: string | null;
}

// ── Theme constants ───────────────────────────────────────────────────────
const ACCENT = "4F46E5"; // Indigo-600 — the one accent color we use.
const INK = "0F172A"; // Slate-900 — primary text.
const INK_MUTED = "475569"; // Slate-600 — secondary text.
const RULE = "E2E8F0"; // Slate-200 — hairline rules.
const TITLE_BG = "F8FAFC"; // Slate-50 — title slide background.

// LAYOUT_WIDE is 13.33 × 7.5 inches (16:9).
const W = 13.33;
const H = 7.5;
const MARGIN_X = 0.6;
const CONTENT_X = 0.95; // leaves room for the left accent bar
const TITLE_TOP = 0.55;
const BODY_TOP = 1.55;

const FONT = "Helvetica Neue";

/// Returns the .pptx file as a Buffer (Node) ready to stream as an HTTP
/// response body.
export async function renderPptx(
  slides: SlideSpec[],
  header: PptxHeader
): Promise<Buffer> {
  const pptx = new PptxGenJS();
  pptx.layout = "LAYOUT_WIDE";
  pptx.title = `${header.courseCode} — Teaching Pack`;
  pptx.author = header.courseCode;

  renderTitleSlide(pptx, header);

  const total = slides.length;
  for (let i = 0; i < total; i++) {
    renderContentSlide(pptx, slides[i], i + 1, total, header);
  }

  const result = (await pptx.write({ outputType: "nodebuffer" })) as Buffer;
  return result;
}

// ── Title slide ───────────────────────────────────────────────────────────

function renderTitleSlide(pptx: PptxGenJS, header: PptxHeader): void {
  const s = pptx.addSlide();
  s.background = { color: TITLE_BG };

  // Top accent bar.
  s.addShape("rect", {
    x: 0,
    y: 0,
    w: W,
    h: 0.18,
    fill: { color: ACCENT },
    line: { color: ACCENT, width: 0 },
  });

  // Course code small-caps eyebrow.
  s.addText(header.courseCode.toUpperCase(), {
    x: MARGIN_X,
    y: 2.4,
    w: W - MARGIN_X * 2,
    h: 0.4,
    fontSize: 16,
    bold: true,
    color: ACCENT,
    fontFace: FONT,
    charSpacing: 4,
  });

  // Course title — the headliner.
  s.addText(header.courseTitle, {
    x: MARGIN_X,
    y: 2.85,
    w: W - MARGIN_X * 2,
    h: 1.6,
    fontSize: 54,
    bold: true,
    color: INK,
    fontFace: FONT,
    valign: "top",
  });

  // Week label / subtitle.
  if (header.weekLabel) {
    s.addText(header.weekLabel, {
      x: MARGIN_X,
      y: 4.55,
      w: W - MARGIN_X * 2,
      h: 0.6,
      fontSize: 22,
      color: INK_MUTED,
      fontFace: FONT,
    });
  }

  // Hairline rule.
  s.addShape("line", {
    x: MARGIN_X,
    y: 6.3,
    w: 1.2,
    h: 0,
    line: { color: ACCENT, width: 2 },
  });

  // Footer line — generated-with attribution + date stamp.
  s.addText(
    [
      { text: "Teaching pack", options: { bold: true, color: INK } },
      { text: "  •  MasterAlp", options: { color: INK_MUTED } },
    ],
    {
      x: MARGIN_X,
      y: 6.55,
      w: W - MARGIN_X * 2,
      h: 0.4,
      fontSize: 12,
      fontFace: FONT,
    }
  );
}

// ── Content slide ─────────────────────────────────────────────────────────

function renderContentSlide(
  pptx: PptxGenJS,
  spec: SlideSpec,
  index: number,
  total: number,
  header: PptxHeader
): void {
  const s = pptx.addSlide();
  s.background = { color: "FFFFFF" };

  // Left accent bar — the visual signature of the deck.
  s.addShape("rect", {
    x: 0,
    y: 0,
    w: 0.18,
    h: H,
    fill: { color: ACCENT },
    line: { color: ACCENT, width: 0 },
  });

  // Eyebrow: slide N / Total in small-caps grey.
  s.addText(
    `Slide ${String(index).padStart(2, "0")} / ${String(total).padStart(2, "0")}`,
    {
      x: CONTENT_X,
      y: TITLE_TOP - 0.05,
      w: 4,
      h: 0.3,
      fontSize: 10,
      bold: true,
      color: INK_MUTED,
      fontFace: FONT,
      charSpacing: 3,
    }
  );

  // Slide title.
  s.addText(spec.title || `Slide ${index}`, {
    x: CONTENT_X,
    y: TITLE_TOP + 0.2,
    w: W - CONTENT_X - MARGIN_X,
    h: 0.85,
    fontSize: 30,
    bold: true,
    color: INK,
    fontFace: FONT,
    valign: "top",
  });

  // Hairline rule under the title.
  s.addShape("line", {
    x: CONTENT_X,
    y: TITLE_TOP + 1.05,
    w: W - CONTENT_X - MARGIN_X,
    h: 0,
    line: { color: RULE, width: 1 },
  });

  // Bullets.
  const bullets = spec.bullets.length ? spec.bullets : [" "];
  s.addText(
    bullets.map((b) => {
      // Allow indented sub-bullets via leading "  •" or "  -".
      const isSub = /^\s{2,}[•\-*]/.test(b);
      const text = isSub ? b.replace(/^\s+[•\-*]\s*/, "") : b;
      return {
        text,
        options: {
          bullet: isSub
            ? { code: "25CB" /* hollow circle */, indent: 24 }
            : { code: "2022" /* solid bullet */, indent: 12 },
          color: INK,
          paraSpaceAfter: 10,
        },
      };
    }),
    {
      x: CONTENT_X,
      y: BODY_TOP + 0.15,
      w: W - CONTENT_X - MARGIN_X - 0.2,
      h: H - BODY_TOP - 1.0,
      fontSize: 20,
      color: INK,
      fontFace: FONT,
      valign: "top",
    }
  );

  // Footer hairline + footer text.
  s.addShape("line", {
    x: CONTENT_X,
    y: H - 0.55,
    w: W - CONTENT_X - MARGIN_X,
    h: 0,
    line: { color: RULE, width: 1 },
  });

  const footerLeft = [header.courseCode, header.weekLabel]
    .filter(Boolean)
    .join("  ·  ");
  s.addText(footerLeft, {
    x: CONTENT_X,
    y: H - 0.45,
    w: W - CONTENT_X - 2.5,
    h: 0.3,
    fontSize: 10,
    color: INK_MUTED,
    fontFace: FONT,
  });
  s.addText(`${index} / ${total}`, {
    x: W - 2.5 - MARGIN_X,
    y: H - 0.45,
    w: 2.5,
    h: 0.3,
    fontSize: 10,
    color: INK_MUTED,
    fontFace: FONT,
    align: "right",
  });

  if (spec.notes && spec.notes.trim()) {
    s.addNotes(spec.notes);
  }
}
