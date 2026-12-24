// Turns the assistant's plain-text answer into a few easy-to-read blocks.
// The answer is always plain sentences (the agents service removes markdown), so the layout is decided here.

// Words that end with a full stop but do not end a sentence ("Pvt. Ltd.").
const ABBREVIATIONS = new Set(['pvt', 'ltd', 'co', 'inc', 'mr', 'mrs', 'ms', 'dr', 'st', 'no', 'vs', 'etc']);

/** Splits one paragraph into sentences without breaking after "Pvt." or a single letter. */
export function sentences(text) {
  const parts = text.split(/(?<=[.!?])\s+(?=[A-Z0-9₹"'(])/);
  const out = [];
  for (const part of parts) {
    const prev = out[out.length - 1];
    const lastWord = prev?.split(/\s+/).pop().replace(/\.$/, '').toLowerCase();
    if (prev && prev.endsWith('.') && (ABBREVIATIONS.has(lastWord) || /^[a-z]$/i.test(lastWord))) {
      out[out.length - 1] = `${prev} ${part}`;
    } else {
      out.push(part);
    }
  }
  return out.map((s) => s.trim()).filter(Boolean);
}

/**
 * The blocks of an answer: [{ type: 'p' | 'li', text }].
 * Short answers stay as written. A longer one becomes a lead sentence, one bullet for each detail,
 * and a closing question (such as "Want me to narrow the search?") as its own line.
 */
export function toBlocks(text) {
  const blocks = [];
  for (const paragraph of String(text || '').split(/\n+/).map((p) => p.trim()).filter(Boolean)) {
    const parts = sentences(paragraph);
    if (parts.length < 4) {
      blocks.push({ type: 'p', text: paragraph });
      continue;
    }
    const closing = parts[parts.length - 1].endsWith('?') ? parts.pop() : null;
    blocks.push({ type: 'p', text: parts[0] });
    parts.slice(1).forEach((s) => blocks.push({ type: 'li', text: s }));
    if (closing) blocks.push({ type: 'p', text: closing });
  }
  return blocks;
}

/** Cuts the blocks after `count` characters, for the typing effect. */
export function reveal(blocks, count) {
  const out = [];
  let left = count;
  for (const b of blocks) {
    if (left <= 0) break;
    out.push(left >= b.text.length ? b : { ...b, text: b.text.slice(0, left) });
    left -= b.text.length;
  }
  return out;
}

export const lengthOf = (blocks) => blocks.reduce((n, b) => n + b.text.length, 0);

/** Splits a line so numbers, money and percentages can be shown in bold. */
export function pieces(text) {
  return text.split(/(₹\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?%?)/).map((value, i) => ({ value, strong: i % 2 === 1 }));
}

/** What Aura is doing, by seconds waited. */
export const STAGES = [
  [0, 'Understanding your question'],
  [2, 'Looking through the store data'],
  [7, 'Putting the answer together'],
  [20, 'Still working, this one is taking a little longer'],
];

export const stageAt = (seconds) => [...STAGES].reverse().find(([from]) => seconds >= from)[1];
