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
 * A sentence like "They are A, B, C and D." as { intro, items }, or null when it is not a clear list.
 * Needs at least four short items that look like names, so ordinary sentences with a few commas are left alone.
 */
export function asList(sentence) {
  const s = sentence.trim().replace(/[.!]$/, '');
  const colon = s.indexOf(':');
  const m = colon > 0 ? [null, s.slice(0, colon), s.slice(colon + 1)] : s.match(/^(.{0,60}?\b(?:are|include|includes|including))\s+(.+)$/i);
  if (!m) return null;
  const intro = m[1].trim();
  let items = m[2].split(/,\s+(?:and\s+)?/).map((x) => x.trim()).filter(Boolean);
  if (items.length >= 3 && !/,\s+and\s/.test(m[2])) {
    const last = items[items.length - 1].split(/\s+and\s+/);
    if (last.length === 2) items = [...items.slice(0, -1), ...last];
  }
  const names = items.filter((x) => /^[A-Z0-9]/.test(x)).length; // product and supplier names start with a capital
  if (names * 2 < items.length || intro.split(/\s+/).length > 9 || items.length < 4 || items.some((x) => x.split(/\s+/).length > 8 || /[.?]\s/.test(x))) return null;
  return { intro, items };
}

const ONLY_A_POINTER = /^(they|these|those|those items|these items) (are|include)$/i;

/**
 * The blocks of an answer: [{ type: 'p' | 'li', text }].
 * A sentence that lists four or more things becomes a line and one bullet per thing.
 * Otherwise a longer answer becomes a lead sentence, one bullet for each detail,
 * and a closing question (such as "Want me to narrow the search?") as its own line.
 */
export function toBlocks(text) {
  const blocks = [];
  for (const paragraph of String(text || '').split(/\n+/).map((p) => p.trim()).filter(Boolean)) {
    const parts = sentences(paragraph);
    const lists = parts.map(asList);
    if (lists.some(Boolean)) {
      parts.forEach((part, i) => {
        const list = lists[i];
        if (!list) {
          blocks.push({ type: 'p', text: part });
          return;
        }
        const before = blocks[blocks.length - 1];
        if (ONLY_A_POINTER.test(list.intro) && before?.type === 'p') before.text = before.text.replace(/[.:]?$/, ':');
        else blocks.push({ type: 'p', text: `${list.intro}:` });
        list.items.forEach((item) => blocks.push({ type: 'li', text: item }));
      });
      continue;
    }
    if (parts.length < 4) {
      blocks.push({ type: 'p', text: paragraph });
      continue;
    }
    const closing = parts[parts.length - 1].endsWith('?') ? parts.pop() : null;
    blocks.push({ type: 'p', text: parts[0] });
    parts.slice(1).forEach((x) => blocks.push({ type: 'li', text: x }));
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
