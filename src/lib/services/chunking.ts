const TARGET_CHUNK_SIZE = 1500;
const CHUNK_OVERLAP = 200;
const MIN_CHUNK_SIZE = 100;

export interface TextChunk {
  text: string;
  index: number;
  tokenCount: number;
  pageNumber?: number;
  sectionTitle?: string;
  headingPath?: string;
}

const HEADING_PATTERNS = [
  /^#{1,6}\s+(.+)$/m,
  /^(?:Chapter|Section|Part)\s+\d+[.:]\s*(.+)$/im,
  /^(?:\d+\.)+\s+(.+)$/m,
  /^[A-Z][A-Z\s]{4,}$/m,
];

export function chunkText(text: string, pageCount?: number): TextChunk[] {
  const sections = splitIntoSections(text);
  const chunks: TextChunk[] = [];
  let globalIndex = 0;

  for (const section of sections) {
    const sectionChunks = chunkSection(section.text, TARGET_CHUNK_SIZE, CHUNK_OVERLAP);

    for (const chunkText of sectionChunks) {
      if (chunkText.trim().length < MIN_CHUNK_SIZE) continue;

      const pageNumber = pageCount
        ? estimatePageNumber(text, chunkText, pageCount)
        : undefined;

      chunks.push({
        text: chunkText.trim(),
        index: globalIndex++,
        tokenCount: Math.ceil(chunkText.length / 4),
        pageNumber,
        sectionTitle: section.title || undefined,
        headingPath: section.headingPath || undefined,
      });
    }
  }

  return chunks;
}

interface Section {
  title: string;
  headingPath: string;
  text: string;
}

function splitIntoSections(text: string): Section[] {
  const lines = text.split("\n");
  const sections: Section[] = [];
  let currentTitle = "";
  let currentPath = "";
  let currentLines: string[] = [];
  const pathStack: string[] = [];

  for (const line of lines) {
    const heading = detectHeading(line);
    if (heading) {
      if (currentLines.length > 0) {
        sections.push({
          title: currentTitle,
          headingPath: currentPath,
          text: currentLines.join("\n"),
        });
      }
      const headingLevel = getHeadingLevel(line);
      while (pathStack.length >= headingLevel) pathStack.pop();
      pathStack.push(heading);
      currentTitle = heading;
      currentPath = pathStack.join(" > ");
      currentLines = [line];
    } else {
      currentLines.push(line);
    }
  }

  if (currentLines.length > 0) {
    sections.push({
      title: currentTitle,
      headingPath: currentPath,
      text: currentLines.join("\n"),
    });
  }

  if (sections.length === 0) {
    sections.push({ title: "", headingPath: "", text });
  }

  return sections;
}

function detectHeading(line: string): string | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  for (const pattern of HEADING_PATTERNS) {
    const match = trimmed.match(pattern);
    if (match) return (match[1] || trimmed).trim();
  }

  return null;
}

function getHeadingLevel(line: string): number {
  const trimmed = line.trim();
  const mdMatch = trimmed.match(/^(#{1,6})\s/);
  if (mdMatch) return mdMatch[1].length;
  if (/^(?:Chapter|Part)\s/i.test(trimmed)) return 1;
  if (/^(?:Section)\s/i.test(trimmed)) return 2;
  const numMatch = trimmed.match(/^(\d+(?:\.\d+)*)\s/);
  if (numMatch) return numMatch[1].split(".").length;
  if (/^[A-Z][A-Z\s]{4,}$/.test(trimmed)) return 1;
  return 1;
}

function chunkSection(text: string, targetSize: number, overlap: number): string[] {
  if (text.length <= targetSize) return [text];

  const chunks: string[] = [];
  const paragraphs = text.split(/\n\n+/);
  let current = "";

  for (const paragraph of paragraphs) {
    if (current.length + paragraph.length > targetSize && current.length >= MIN_CHUNK_SIZE) {
      chunks.push(current);
      const overlapText = current.slice(-overlap);
      current = overlapText + "\n\n" + paragraph;
    } else {
      current = current ? current + "\n\n" + paragraph : paragraph;
    }
  }

  if (current.trim().length >= MIN_CHUNK_SIZE) {
    chunks.push(current);
  } else if (chunks.length > 0) {
    chunks[chunks.length - 1] += "\n\n" + current;
  } else {
    chunks.push(current);
  }

  return chunks;
}

function estimatePageNumber(fullText: string, chunkText: string, totalPages: number): number {
  const startPos = fullText.indexOf(chunkText.slice(0, 80));
  if (startPos === -1) return 1;
  const ratio = startPos / fullText.length;
  return Math.max(1, Math.ceil(ratio * totalPages));
}
