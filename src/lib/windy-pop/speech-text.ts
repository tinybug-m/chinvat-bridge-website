// What Windy Pup says aloud: a reply's Markdown as plain sentences, cut into pieces the voice service accepts.
// Pure, so tests run it directly.

/** The longest piece. The first ones are shorter: Windy starts talking sooner, and the next piece is ready before the last one ends. */
export const PART_CHARS = 120;
const EARLY_CHARS = [60, 45, 75];
const MIN_CHARS = 8;
/**
 * First sentences recorded in advance (public/windy-pop/openers, one file each), so they play at once while the next piece
 * is being made. The chat asks the model to begin with one that fits. After a change: record_openers.py of the voice service.
 */
export const OPENERS = [
  "Yes, we can help with that!",
  "Yes, we can build that for you!",
  "Yes, that's something we do.",
  "Yes, that's right.",
  "No, that's not something we do.",
  "Not quite, but let me explain.",
  "That depends on a few things.",
  "It depends on the project.",
  "Good question, let me explain.",
  "I'm not completely sure about that.",
  "Sorry, I can't help with that one.",
  "Sorry about that, let me try again.",
  "Hello there, nice to meet you!",
  "Hi, I'm Windy, nice to meet you!",
  "You're very welcome!",
  "Thank you, that's kind of you!",
  "Of course, happy to help.",
  "Here's how that works.",
  "It checks quite a few things.",
  "There are a few ways to do that.",
  "I understand, that sounds frustrating.",
  "That sounds like a good plan.",
  "Tell me a little more about it.",
  "The team can help you with that.",
  "Let me walk you through it.",
];
const clipName = (text: string) => text.toLowerCase().replace(/'/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const CLIPS = new Set(OPENERS.map(clipName));
/** The recording of an opener, by name (the model may end it with "." for "!"); undefined for any other text. */
export const openerClip = (text: string): string | undefined => (/[.!]$/.test(text) && CLIPS.has(clipName(text)) ? clipName(text) : undefined);
const MAX_PARTS = 8;
/** Long replies are read to about here, at the end of a sentence; the rest stays on the screen. */
export const SPOKEN_CHARS = 420;

/** Markdown to speech: links by their label, no symbols, emoji or [stage directions], list items as sentences. */
export function speakable(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/https?:\/\/(www\.)?/g, "")
    .replace(/[[\]<>{}|*_`~#]/g, " ")
    .replace(/[‘’]/g, "'")
    .replace(/[\u2010\u2011]/g, "-")
    .replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu, " ")
    .split(/\n+/)
    .map((line) => line.replace(/^\s*(?:[-•+]|\d+[.)])\s+/, "").replace(/\s+/g, " ").trim())
    .filter((line) => /[\p{L}\p{N}]/u.test(line))
    .map((line) => (/[.!?:;,…]["”’)]?$/.test(line) ? line : `${line}.`))
    .join(" ");
}

/** The part of a reply still being written that will not change any more: up to its last finished sentence or line. */
function settled(markdown: string): string {
  // Code is never read; a block that is still open may turn out to be long.
  const closed = markdown.replace(/```[\s\S]*?```/g, " ");
  const fence = closed.indexOf("```");
  const text = fence < 0 ? closed : closed.slice(0, fence);
  const ends = [...text.matchAll(/[.!?…]["”’)*_]*\s|\n/g)];
  const last = ends.at(-1);
  return last ? text.slice(0, last.index + last[0].length) : "";
}

/** Words a speaker may take a breath before. */
const BREATH = /\s(?=(?:and|but|or|so|because|which|while|when|where|if|then|from|including|such as)\s)/g;

/** Second best, for a long sentence without any of those. */
const SMALL_BREATH = /\s(?=(?:for|with|that|using|around|through|by|to|into|on)\s)/g;

/** Where to cut a sentence that is too long for its piece: at a comma or a breath, else (only when it must) at a space. */
function cutAt(text: string, size: number): number {
  const comma = text.slice(0, size).lastIndexOf(", ") + 1;
  if (comma >= 20) return comma;
  const last = (words: RegExp, most: number) => [...text.matchAll(words)].map((m) => m.index).filter((at) => at >= 20 && at <= most && text.length - at >= 12).at(-1);
  const breath = last(BREATH, size + 20) ?? (text.length > size + 15 ? last(SMALL_BREATH, size + 5) : undefined);
  if (breath) return breath;
  if (text.length <= PART_CHARS) return text.length;
  // One less: the cut may add a comma.
  const head = text.slice(0, PART_CHARS - 1);
  return head.lastIndexOf(", ") + 1 || head.lastIndexOf(" ") + 1 || PART_CHARS - 1;
}

/**
 * The spoken pieces, in order: whole sentences where they fit, else cut at a comma or a space. With `done` false the reply
 * is still being written: only pieces that later text cannot change are returned, so they can be spoken already.
 */
export function speechParts(markdown: string, done = true): string[] {
  // A sentence ends at a stop followed by a space, so "£1.50" and "example.co.uk" stay whole.
  const sentences = speakable(done ? markdown : settled(markdown)).split(/(?<=[.!?…]["”’)]*)\s+/).filter(Boolean);
  const parts: string[] = [];
  let total = 0;
  let open = "";
  const size = () => EARLY_CHARS[parts.length] ?? PART_CHARS;
  const close = () => {
    if (open) parts.push(open);
    open = "";
  };
  for (const sentence of sentences) {
    if (total && total + sentence.length > SPOKEN_CHARS) break;
    total += sentence.length;
    if (open && open.length + 1 + sentence.length > size()) close();
    let rest = sentence;
    while (rest.length > size()) {
      const cut = cutAt(rest, size());
      const head = rest.slice(0, cut).trim();
      // A comma keeps the voice up: the sentence goes on in the next piece.
      parts.push(cut < rest.length && /[\p{L}\p{N}]$/u.test(head) ? `${head},` : head);
      rest = rest.slice(cut).trim();
      // One endless sentence still stops.
      if (parts.length >= MAX_PARTS) return parts;
    }
    if (rest) open = open ? `${open} ${rest}` : rest;
    // The early pieces go as soon as they hold a sentence.
    if (parts.length < EARLY_CHARS.length && open.length >= MIN_CHARS) close();
  }
  if (done) close();
  return parts;
}
