/** Which documents a view of the library shows, and in what order. */
const plain = (text) => text.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
export const changedAt = ({ text, pdf }) => text ?? pdf;
/** 'none', 'old' when the text is newer than its page, 'ready', or 'only' for a PDF without a text. */
export const pageState = ({ text, pdf }) => (text === null ? 'only' : pdf === null ? 'none' : pdf < text ? 'old' : 'ready');

const ORDERS = {
  recent: (a, b) => changedAt(b) - changedAt(a),
  name: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }),
};

export const isIn = ({ folder }, place) => place === null || folder === place || folder.startsWith(`${place}/`);

/** @param {{place: string | null, words: string, sort: keyof ORDERS}} view `place` is a folder, or null for everything */
export function arrange(items, { place, words, sort }) {
  const wanted = plain(words).split(/\s+/).filter(Boolean);
  return items.filter((item) => isIn(item, place) && wanted.every((word) => plain(`${item.folder} ${item.name}`).includes(word))).toSorted(ORDERS[sort] ?? ORDERS.recent);
}

const DAY = 86_400_000;
/** "14:05" today, "Yesterday", "3 Mar", or "3 Mar 2025". */
export function dateText(time, now = Date.now()) {
  const date = new Date(time), midnight = new Date(now).setHours(0, 0, 0, 0);
  if (time >= midnight) return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (time >= midnight - DAY) return 'Yesterday';
  return date.toLocaleDateString([], { day: 'numeric', month: 'short', ...(date.getFullYear() !== new Date(now).getFullYear() && { year: 'numeric' }) });
}
