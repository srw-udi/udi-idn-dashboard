// lib/ai/markdown.ts — the small Markdown the chat answers use, parsed into
// blocks and inline pieces, so components/AiChat.tsx renders React elements and
// never raw HTML. Tolerant of a half-streamed answer. Pure.

export type Block =
  | { type: "h"; level: number; text: string }
  | { type: "p"; text: string }
  | { type: "ul"; items: string[] }
  | { type: "ol"; items: string[] }
  | { type: "table"; rows: string[][] }
  | { type: "code"; text: string };

const BULLET = /^\s*[-*•]\s+(.*)$/;
const NUMBER = /^\s*\d+[.)]\s+(.*)$/;
const HEADING = /^(#{1,4})\s+(.*)$/;
const ROW = /^\s*\|(.*)\|\s*$/;
const SEP = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

export function parseMarkdown(src: string): Block[] {
  const lines = src.replace(/\r\n/g, "\n").split("\n");
  const out: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }
    if (line.trim().startsWith("```")) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith("```")) body.push(lines[i++]);
      i++;
      out.push({ type: "code", text: body.join("\n") });
      continue;
    }
    const h = HEADING.exec(line);
    if (h) { out.push({ type: "h", level: h[1].length, text: h[2].trim() }); i++; continue; }
    if (ROW.test(line)) {
      const rows: string[][] = [];
      while (i < lines.length && (ROW.test(lines[i]) || SEP.test(lines[i]))) {
        if (!SEP.test(lines[i])) rows.push(ROW.exec(lines[i])![1].split("|").map((c) => c.trim()));
        i++;
      }
      out.push({ type: "table", rows });
      continue;
    }
    for (const [re, type] of [[BULLET, "ul"], [NUMBER, "ol"]] as const) {
      if (re.test(line)) {
        const items: string[] = [];
        while (i < lines.length && re.test(lines[i])) items.push(re.exec(lines[i++])![1].trim());
        out.push({ type, items });
        break;
      }
    }
    if (BULLET.test(line) || NUMBER.test(line)) continue;
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !HEADING.test(lines[i]) && !BULLET.test(lines[i]) && !NUMBER.test(lines[i]) && !ROW.test(lines[i]) && !lines[i].trim().startsWith("```")) para.push(lines[i++].trim());
    out.push({ type: "p", text: para.join("\n") });
  }
  return out;
}

export type Inline = { t: "text" | "b" | "i" | "code"; v: string };

/** **bold**, *italic* and `code`; anything unclosed stays text. */
export function parseInline(s: string): Inline[] {
  const out: Inline[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*\s][^*]*)\*|`([^`]+)`/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ t: "text", v: s.slice(last, m.index) });
    out.push(m[1] !== undefined ? { t: "b", v: m[1] } : m[2] !== undefined ? { t: "i", v: m[2] } : { t: "code", v: m[3] });
    last = re.lastIndex;
  }
  if (last < s.length) out.push({ t: "text", v: s.slice(last) });
  return out;
}
