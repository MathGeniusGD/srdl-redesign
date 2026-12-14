// Loading the SRDL data: browser cache first, otherwise the repo's JSON files.
import { SOURCE, CACHE_KEY, CACHE_TTL } from './config.js';
import { state } from './state.js';
import { $ } from './dom.js';
import { number, escapeHtml } from './format.js';
import { assignLevelPoints } from './scoring.js';

// How many level files are requested at the same time.
const MAX_PARALLEL_FETCHES = 18;

async function getJson(path) {
  const response = await fetch(`${SOURCE}/${path}`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response.json();
}

// The cached level list if it is still fresh, otherwise null.
function readCachedLevels() {
  const cached = localStorage.getItem(CACHE_KEY);
  if (!cached) return null;
  const parsed = JSON.parse(cached);
  const isFresh = Date.now() - parsed.savedAt < CACHE_TTL;
  return isFresh && parsed.levels?.length ? parsed.levels : null;
}

function cacheLevels(levels) {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), levels }));
  } catch (error) {
    console.warn('Could not cache SRDL data (storage full or disabled); continuing without the cache.', error);
  }
}

// Downloads every level file with a small pool of workers. A level that fails to load becomes a placeholder
// (loadError: true) so one missing file doesn't take the whole list down.
async function fetchLevels(paths, rankMap, onProgress) {
  const loaded = new Array(paths.length);
  let cursor = 0;
  let finished = 0;
  const worker = async () => {
    while (cursor < paths.length) {
      const index = cursor++;
      const path = paths[index];
      try {
        const source = await getJson(`${encodeURIComponent(path)}.json`);
        loaded[index] = { ...source, path, rank: index + 1, aredlRank: number(rankMap?.[path]?.rank, NaN), records: Array.isArray(source.records) ? source.records : [] };
      } catch (error) {
        loaded[index] = { path, rank: index + 1, name: path, author: '—', verifier: '', percentToQualify: 100, records: [], loadError: true };
        console.warn(`SRDL level data unavailable for ${path}`, error);
      }
      finished++;
      if (finished % 20 === 0 || finished === paths.length) onProgress(finished, paths.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(MAX_PARALLEL_FETCHES, paths.length) }, worker));
  return loaded;
}

// Fills state.levels (from cache or the network), then calls onLoaded to build and render everything.
export async function loadLiveData(onLoaded) {
  const progress = $('#load-progress');
  try {
    const cachedLevels = readCachedLevels();
    if (cachedLevels) {
      state.levels = cachedLevels;
      await onLoaded();
      return;
    }
  } catch (error) {
    console.warn('Cached SRDL data was unusable; fetching a fresh copy.', error);
  }

  try {
    const [paths, rankMap] = await Promise.all([getJson('_list.json'), getJson('_aredl_ranks.json')]);
    if (!Array.isArray(paths) || !paths.length) throw new Error('The SRDL list is empty or unavailable.');
    const loaded = await fetchLevels(paths, rankMap, (done, total) => {
      progress.textContent = `Loading level data ${done.toLocaleString()} / ${total.toLocaleString()}…`;
    });
    if (!loaded.some((level) => !level.loadError)) throw new Error('No individual level files could be loaded.');
    state.levels = assignLevelPoints(loaded);
    cacheLevels(state.levels);
    await onLoaded();
  } catch (error) {
    $('#level-list').innerHTML = `<div class="error-panel"><b>Could not load the live SRDL data.</b><span>${escapeHtml(error.message || 'Check your connection and reload the page.')}</span><button class="primary-button" id="retry-load">Try again</button><small>This prototype reads the current data files from the original SRDL GitHub repository.</small></div>`;
    $('#retry-load')?.addEventListener('click', () => loadLiveData(onLoaded));
  }
}

// Optional hand-added CoreBoard records for levels that aren't on the list. A missing file (404) is normal.
export async function getCoreExtraRecords() {
  try {
    const response = await fetch('./coreboard-extra-records.json', { cache: 'no-cache' });
    if (response.status === 404) return [];
    if (!response.ok) throw new Error(`Could not load optional CoreBoard records (${response.status})`);
    const data = await response.json();
    return Array.isArray(data.records) ? data.records : [];
  } catch (error) {
    console.warn('Optional off-list CoreBoard records unavailable', error);
    return [];
  }
}
