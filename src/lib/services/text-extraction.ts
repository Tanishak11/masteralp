import { readFile } from "fs/promises";
import path from "path";

export interface ExtractionResult {
  text: string;
  pageCount?: number;
  metadata?: Record<string, unknown>;
  parserUsed: string;
}

const MAX_TEXT_LENGTH = 500_000;

export async function extractText(source: string | Buffer, mimeType: string): Promise<ExtractionResult> {
  const buffer = Buffer.isBuffer(source)
    ? source
    : await readFile(path.resolve(source));

  switch (mimeType) {
    case "application/pdf":
      return extractFromPDF(buffer);
    case "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
      return extractFromDOCX(buffer);
    case "text/plain":
    case "text/markdown":
      return extractFromText(buffer);
    default:
      throw new Error(`Unsupported file type: ${mimeType}`);
  }
}

async function extractFromPDF(buffer: Buffer): Promise<ExtractionResult> {
  const { extractText: pdfExtract } = await import("unpdf");
  const data = await pdfExtract(new Uint8Array(buffer));

  const raw = Array.isArray(data.text) ? data.text.join("\n") : String(data.text ?? "");
  let text = cleanText(raw);
  if (text.length > MAX_TEXT_LENGTH) text = text.slice(0, MAX_TEXT_LENGTH);

  return {
    text,
    pageCount: data.totalPages ?? undefined,
    parserUsed: "unpdf",
  };
}

async function extractFromDOCX(buffer: Buffer): Promise<ExtractionResult> {
  const mammoth = await import("mammoth");
  const result = await mammoth.extractRawText({ buffer });

  let text = cleanText(result.value ?? "");
  if (text.length > MAX_TEXT_LENGTH) text = text.slice(0, MAX_TEXT_LENGTH);

  return {
    text,
    metadata: { messages: result.messages },
    parserUsed: "mammoth",
  };
}

async function extractFromText(buffer: Buffer): Promise<ExtractionResult> {
  let text = cleanText(buffer.toString("utf-8"));
  if (text.length > MAX_TEXT_LENGTH) text = text.slice(0, MAX_TEXT_LENGTH);

  return {
    text,
    parserUsed: "plaintext",
  };
}

function cleanText(raw: string): string {
  return raw
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .replace(/\t/g, "  ")
    .replace(/[^\S\n]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^ +| +$/gm, "")
    .trim();
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}

export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}
