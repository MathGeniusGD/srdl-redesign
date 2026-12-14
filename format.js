// Small pure helpers for numbers and labels.

// Escapes text before it is dropped into an innerHTML template string.
export const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// Number() that returns `fallback` instead of NaN/Infinity for missing or junk values.
export const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;

// Rounds to 3 decimals. The EPSILON nudge stops float noise like 1.0005 rounding down.
export const round3 = (value) => Math.round((value + Number.EPSILON) * 1000) / 1000;

// Points as a locale string with exactly 2 decimals (e.g. 1,000.00).
export const formatPoints = (value) => number(value).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });

// CoreBoard points use the same display format as list points.
export const formatCorePoints = formatPoints;

// Maps a list rank to a tier name. The `.tier-*` classes in styles.css colour rank pills from this.
export function rankTier(rank) {
  if (rank === 1) return 'apex';
  if (rank <= 20) return 'mythic';
  if (rank <= 50) return 'legendary';
  if (rank <= 100) return 'epic';
  if (rank <= 200) return 'rare';
  if (rank <= 350) return 'uncommon';
  return 'common';
}

// '35–100%' for a run that started partway, otherwise '100%'.
export function recordProgressLabel(record) {
  return record.startPercent !== undefined
    ? `${record.startPercent}–${record.endPercent}%`
    : `${record.endPercent}%`;
}

// Same as recordProgressLabel, but also copes with off-list records that only have `percent`.
export function coreProgressLabel(record) {
  return record.startPercent !== undefined
    ? `${record.startPercent}–${record.endPercent}%`
    : `${record.endPercent ?? record.percent}%`;
}

// '#12' for list levels; off-list levels get a prefix and keep up to 2 decimals (they sit between two list ranks).
export function coreRankLabel(record) {
  const rank = Number.isInteger(record.rank) ? record.rank : Number(record.rank.toFixed(2));
  return `${record.isOffList ? '≈' : ''}#${rank}`;
}
