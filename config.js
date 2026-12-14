// Where the list data lives and how long the browser cache is trusted.

// Raw JSON from the SRDL repo: _list.json, _aredl_ranks.json and one file per level.
export const SOURCE = 'https://raw.githubusercontent.com/The-MathGenius-Demon-List/SRDL/main/data';
// localStorage key. Bump the version suffix whenever the cached data shape changes.
export const CACHE_KEY = 'srdl-redesign-live-data-v3';
// Cached data is reused for 20 minutes.
export const CACHE_TTL = 20 * 60 * 1000;
// CoreBoard: partial progress stops earning extra points at this %. Only a full clear gets full value.
export const CORE_PROGRESS_CAP = 99;
