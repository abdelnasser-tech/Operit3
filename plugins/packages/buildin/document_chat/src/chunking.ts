/**
 * Document chunking for Document Chat (NotebookLM / PrivateGPT style).
 *
 * Markdown is split on ATX headings first, so every chunk carries the
 * section it came from and answers can cite "file > section". Plain text
 * is split on blank lines. Chunks never exceed maxChars and consecutive
 * chunks overlap by `overlap` characters at a word boundary, so an answer
 * spanning a boundary is still found in one piece.
 */

export interface DocChunk {
  id: string;
  file: string;
  /** Heading path, e.g. "Install > Android", or the file name for plain text. */
  section: string;
  text: string;
  charStart: number;
}

interface Section {
  heading: string;
  body: string;
  start: number;
}

function splitIntoSections(file: string, content: string): Section[] {
  const lines = content.split("\n");
  const sections: Section[] = [];
  const headingStack: string[] = [];
  let currentLines: string[] = [];
  let currentStart = 0;
  let offset = 0;
  const flush = (): void => {
    const body = currentLines.join("\n");
    if (body.trim() !== "" || sections.length === 0) {
      const heading = headingStack.length > 0 ? headingStack.join(" > ") : file.split("/").pop() || file;
      sections.push({ heading, body, start: currentStart });
    }
    currentLines = [];
  };
  for (const line of lines) {
    const heading = /^(#{1,6})\s+(.+?)\s*$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      headingStack.length = level - 1;
      headingStack[level - 1] = heading[2].trim();
      currentStart = offset;
    } else {
      currentLines.push(line);
    }
    offset += line.length + 1;
  }
  flush();
  return sections;
}

function splitSectionIntoChunks(file: string, section: Section, maxChars: number, overlap: number, counter: { n: number }): DocChunk[] {
  const chunks: DocChunk[] = [];
  const paragraphs = section.body.split(/\n\s*\n/).map((p) => p.trim()).filter((p) => p !== "");
  let current = "";
  let currentStart = section.start;
  const emit = (text: string, start: number): void => {
    if (text.trim() === "") return;
    counter.n++;
    chunks.push({ id: `${file}#${counter.n}`, file, section: section.heading, text, charStart: start });
  };
  for (const paragraph of paragraphs) {
    const candidate = current === "" ? paragraph : `${current}\n\n${paragraph}`;
    if (candidate.length <= maxChars) {
      current = candidate;
      continue;
    }
    if (current !== "") {
      emit(current, currentStart);
      // Overlap: carry the tail of the emitted chunk into the next one.
      const tail = current.slice(-Math.min(overlap, current.length));
      const boundary = tail.search(/\s/);
      const carried = boundary === -1 ? tail : tail.slice(boundary + 1);
      currentStart = currentStart + current.length - carried.length;
      current = carried ? `${carried}\n\n${paragraph}` : paragraph;
    } else {
      current = paragraph;
    }
    // A single paragraph longer than maxChars is hard-split at word boundaries.
    while (current.length > maxChars) {
      let cut = current.lastIndexOf(" ", maxChars);
      if (cut <= 0) cut = maxChars;
      emit(current.slice(0, cut), currentStart);
      currentStart += cut;
      current = current.slice(cut).trimStart();
    }
  }
  if (current.trim() !== "") emit(current, currentStart);
  return chunks;
}

/** Split one document into citable chunks. Empty documents produce no chunks. */
export function chunkDocument(file: string, content: string, maxChars: number, overlap: number): DocChunk[] {
  if (content.trim() === "") return [];
  const safeMax = Math.max(200, Math.floor(maxChars));
  const safeOverlap = Math.max(0, Math.min(Math.floor(overlap), Math.floor(safeMax / 2)));
  const counter = { n: 0 };
  const chunks: DocChunk[] = [];
  for (const section of splitIntoSections(file, content)) {
    chunks.push(...splitSectionIntoChunks(file, section, safeMax, safeOverlap, counter));
  }
  return chunks;
}
