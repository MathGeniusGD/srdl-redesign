// Stateful SRDL roulette run. Progress is entered manually and saved in this browser.
import { state } from '../state.js';
import { $ } from '../dom.js';
import { escapeHtml } from '../format.js';
import { safeExternalUrl } from '../urls.js';

const STORAGE_KEY = 'srdl-roulette-run-v2';
const DEFAULT_SCOPE = { main: true, extended: true, legacy: false };
let archivedRuns = [];
let run = loadRun();
let runHistorySort = 'newest';

function newRunId() {
  return Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 9);
}

function freshRun(scope = DEFAULT_SCOPE) {
  return { id: newRunId(), startedAt: Date.now(), endedAt: null, status: 'ready', targetPercent: 1, currentPath: null, pendingProgress: null, usedPaths: [], history: [], scope: { ...scope }, notice: '' };
}

function loadRun() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || ![1, 2].includes(saved.version) || !['ready', 'active', 'complete', 'gave-up', 'exhausted'].includes(saved.status)) return freshRun();
    archivedRuns = Array.isArray(saved.runs) ? saved.runs.filter((entry) => entry && typeof entry.id === 'string' && Array.isArray(entry.history)) : [];
    const scope = saved.scope && typeof saved.scope === 'object' ? saved.scope : DEFAULT_SCOPE;
    const restoredRun = {
      ...freshRun(scope),
      id: typeof saved.id === 'string' ? saved.id : newRunId(),
      startedAt: Number(saved.startedAt) || Date.now(),
      endedAt: Number(saved.endedAt) || null,
      status: saved.status,
      targetPercent: Math.max(1, Math.min(100, Math.floor(Number(saved.targetPercent) || 1))),
      currentPath: typeof saved.currentPath === 'string' ? saved.currentPath : null,
      pendingProgress: saved.pendingProgress == null ? null : String(saved.pendingProgress),
      usedPaths: Array.isArray(saved.usedPaths) ? saved.usedPaths.filter((path) => typeof path === 'string') : [],
      history: Array.isArray(saved.history) ? saved.history.filter((entry) => entry && typeof entry.name === 'string') : [],
      notice: typeof saved.notice === 'string' ? saved.notice : '',
    };
    if (saved.version === 1 && !['ready', 'active'].includes(restoredRun.status) && restoredRun.history.length) archivedRuns.unshift(JSON.parse(JSON.stringify(restoredRun)));
    return restoredRun;
  } catch (error) {
    console.warn('Could not read the saved roulette run.', error);
    return freshRun();
  }
}

function saveRun() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 2, ...run, runs: archivedRuns }));
  } catch (error) {
    console.warn('Could not save the roulette run in this browser.', error);
  }
}

function readScope() {
  return {
    main: $('#roulette-main').checked,
    extended: $('#roulette-extended').checked,
    legacy: $('#roulette-legacy').checked,
  };
}

function inScope(level) {
  if (level.loadError || !level.path) return false;
  if (level.rank <= 100) return run.scope.main;
  if (level.rank <= 300) return run.scope.extended;
  return run.scope.legacy;
}

function availableLevels() {
  const used = new Set(run.usedPaths);
  return state.levels.filter((level) => inScope(level) && !used.has(String(level.path)));
}

function rankTier(rank) {
  if (rank === 1) return 'tier-apex';
  if (rank <= 20) return 'tier-mythic';
  if (rank <= 50) return 'tier-legendary';
  if (rank <= 100) return 'tier-epic';
  if (rank <= 200) return 'tier-rare';
  if (rank <= 350) return 'tier-uncommon';
  return 'tier-common';
}

function runScore(savedRun) {
  return runEntries(savedRun).reduce((highest, entry) => Math.max(highest, Number(entry.achieved) || 0), 0);
}

function averageRank(savedRun) {
  const ranks = runEntries(savedRun).map((entry) => Number(entry.rank)).filter((rank) => Number.isFinite(rank) && rank > 0);
  return ranks.length ? ranks.reduce((total, rank) => total + rank, 0) / ranks.length : Infinity;
}

function runEntries(savedRun) {
  const entries = [...(savedRun.history || [])];
  if (savedRun.status === 'gave-up' && Array.isArray(savedRun.usedPaths)) {
    const finalPath = savedRun.usedPaths[savedRun.usedPaths.length - 1];
    if (finalPath && !entries.some((entry) => entry.path === finalPath)) {
      const level = state.levels.find((item) => String(item.path) === String(finalPath));
      if (level) entries.push({ path: finalPath, id: level.id, rank: level.rank, name: level.name, author: level.author, verification: level.verification, target: savedRun.targetPercent, achieved: 0, cleared: false });
    }
  }
  if (savedRun.status === 'active' && savedRun.currentPath && savedRun.pendingProgress !== null) {
    const achieved = Number(savedRun.pendingProgress);
    const level = state.levels.find((item) => String(item.path) === savedRun.currentPath);
    if (level && Number.isInteger(achieved) && achieved >= 1 && achieved <= 100) {
      entries.push({ path: savedRun.currentPath, id: level.id, rank: level.rank, name: level.name, author: level.author, verification: level.verification, target: savedRun.targetPercent, achieved, cleared: false, inProgress: true });
    }
  }
  return entries;
}

function archiveCurrentRun() {
  run.endedAt = Date.now();
  if (!run.savedToHistory) {
    archivedRuns.unshift(JSON.parse(JSON.stringify(run)));
    run.savedToHistory = true;
  }
  saveRun();
}

function findRun(id) {
  return archivedRuns.find((entry) => entry.id === id) || (run.id === id && run.status === 'active' ? run : null);
}

function savedRuns() {
  const entries = [...archivedRuns];
  if (run.status === 'active' && !entries.some((entry) => entry.id === run.id)) entries.unshift(run);
  return entries;
}

function selectNextLevel() {
  const candidates = availableLevels();
  if (!candidates.length) {
    run.status = 'exhausted';
    run.currentPath = null;
    run.notice = 'There are no unused levels left in the selected lists.';
    archiveCurrentRun();
    renderRoulette();
    return;
  }
  const chosen = candidates[Math.floor(Math.random() * candidates.length)];
  run.currentPath = String(chosen.path);
  run.usedPaths.push(String(chosen.path));
  run.status = 'active';
  saveRun();
  renderRoulette();
}

function beginRun() {
  if (!state.levels.length) return;
  const scope = readScope();
  if (!scope.main && !scope.extended && !scope.legacy) {
    $('#roulette-ready-message').textContent = 'Select at least one list before starting.';
    return;
  }
  run = freshRun(scope);
  run.status = 'active';
  run.notice = '';
  selectNextLevel();
}

function recordProgress() {
  const level = state.levels.find((item) => String(item.path) === run.currentPath);
  if (!level || run.status !== 'active') return;
  const achieved = Number($('#roulette-achieved').value);
  if (!Number.isInteger(achieved) || achieved < 1 || achieved > 100) {
    $('#roulette-feedback').textContent = 'Enter a whole-number percentage from 1 to 100.';
    $('#roulette-feedback').classList.add('error');
    $('#roulette-achieved').focus();
    return;
  }
  if (achieved < run.targetPercent) {
    $('#roulette-feedback').textContent = 'You need at least ' + run.targetPercent + '% to clear this step.';
    $('#roulette-feedback').classList.add('error');
    $('#roulette-achieved').focus();
    return;
  }

  const completedTarget = run.targetPercent;
  run.history.push({ path: run.currentPath, id: level.id, rank: level.rank, name: level.name, author: level.author, verification: level.verification, target: completedTarget, achieved: achieved, cleared: true });
  run.pendingProgress = null;
  if (achieved >= 100) {
    run.status = 'complete';
    run.currentPath = null;
    run.targetPercent = 100;
    run.notice = 'You reached 100% and completed the roulette run.';
    archiveCurrentRun();
    renderRoulette();
    return;
  }

  run.targetPercent = achieved + 1;
  run.currentPath = null;
  run.notice = '';
  selectNextLevel();
}

function giveUp() {
  if (run.status !== 'active') return;
  const level = state.levels.find((item) => String(item.path) === run.currentPath);
  const enteredProgress = Number(run.pendingProgress);
  const achieved = run.pendingProgress !== null && Number.isInteger(enteredProgress) && enteredProgress >= 0 && enteredProgress <= 100 ? enteredProgress : 0;
  if (level) {
    run.history.push({ path: run.currentPath, id: level.id, rank: level.rank, name: level.name, author: level.author, verification: level.verification, target: run.targetPercent, achieved, cleared: false });
  }
  run.pendingProgress = null;
  run.status = 'gave-up';
  run.currentPath = null;
  const highest = runScore(run);
  run.notice = 'Run ended after reaching ' + highest + '% of the roulette.';
  archiveCurrentRun();
  renderRoulette();
}

function startAnotherRun() {
  beginRun();
}

function renderHistory() {
  const history = $('#roulette-history-list');
  const entries = [...run.history].reverse();
  $('#roulette-history-count').textContent = run.history.length + ' ' + (run.history.length === 1 ? 'level' : 'levels');
  $('#roulette-history-empty').classList.toggle('hidden', entries.length > 0);
  history.innerHTML = entries.map((entry) => {
    const rank = Number(entry.rank) || 0;
    const liveLevel = state.levels.find((level) => String(level.path) === entry.path);
    const id = /^\d+$/.test(String(entry.id ?? liveLevel?.id ?? '')) ? String(entry.id ?? liveLevel.id) : '';
    const thumbnail = id ? '<img src="https://levelthumbs.prevter.me/thumbnail/' + id + '" alt="" loading="lazy" />' : '';
    return '<li><span class="roulette-history-thumb">' + thumbnail + '</span><span class="roulette-history-level"><b><span class="roulette-rank ' + rankTier(rank) + '">#' + (rank || '—') + '</span> · ' + escapeHtml(entry.name) +
      '</b><small>Target ' + Number(entry.target) + '%</small><b class="roulette-history-reached">Reached ' + Number(entry.achieved) +
      '%</b></span><span class="roulette-history-percent">' + Number(entry.achieved) + '%</span></li>';
  }).join('');
  history.querySelectorAll('.roulette-history-thumb img').forEach((image) => image.addEventListener('error', () => image.remove(), { once: true }));
}

function renderCurrentLevel(level) {
  const safeId = /^\d+$/.test(String(level.id ?? '')) ? String(level.id) : '';
  const verification = safeExternalUrl(level.verification);
  const image = safeId ? '<img id="roulette-level-thumb" src="https://levelthumbs.prevter.me/thumbnail/' + safeId + '" alt="" />' : '';
  $('#roulette-level-card').innerHTML =
    '<div class="roulette-level-art">' + image + '</div>' +
    '<div class="roulette-level-copy"><span class="roulette-level-rank roulette-rank ' + rankTier(Number(level.rank) || 0) + '">#' + (Number(level.rank) || '—') + '</span>' +
    '<h3>' + escapeHtml(level.name) + '</h3><p>by ' + escapeHtml(level.author || 'Unknown creator') + '</p>' +
    '<small>Level ID: ' + escapeHtml(level.id || '—') + '</small>' +
    (verification ? '<a href="' + escapeHtml(verification) + '" target="_blank" rel="noreferrer">Watch verification ↗</a>' : '') +
    '</div>';
  const thumb = $('#roulette-level-thumb');
  thumb?.addEventListener('error', () => thumb.classList.add('thumbnail-error'), { once: true });
}

function renderArchiveControls() {
  const best = savedRuns().sort((a, b) => runScore(b) - runScore(a))[0];
  $('#roulette-high-score-value').textContent = best && runScore(best) > 0 ? runScore(best) + '%' : '—';
  $('#roulette-run-count').textContent = String(savedRuns().length);
}

function runStatusLabel(savedRun) {
  if (savedRun.status === 'active') return 'In progress';
  if (savedRun.status === 'complete') return 'Completed';
  if (savedRun.status === 'gave-up') return 'Gave up';
  if (savedRun.status === 'exhausted') return 'Level pool exhausted';
  return 'Ended';
}

function formatRunDate(timestamp) {
  const date = new Date(Number(timestamp) || Date.now());
  return date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

function showRunList() {
  const items = savedRuns().sort((a, b) => Number(b.startedAt) - Number(a.startedAt));
  const comparators = {
    'highest-score': (a, b) => runScore(b) - runScore(a) || Number(b.startedAt) - Number(a.startedAt),
    'lowest-score': (a, b) => runScore(a) - runScore(b) || Number(b.startedAt) - Number(a.startedAt),
    newest: (a, b) => Number(b.startedAt) - Number(a.startedAt),
    oldest: (a, b) => Number(a.startedAt) - Number(b.startedAt),
    hardest: (a, b) => averageRank(a) - averageRank(b) || runScore(b) - runScore(a) || Number(b.startedAt) - Number(a.startedAt),
  };
  items.sort(comparators[runHistorySort] || comparators.newest);
  const select = '<label class="roulette-history-sort">Sort runs<select id="roulette-history-sort"><option value="highest-score"' + (runHistorySort === 'highest-score' ? ' selected' : '') + '>Highest score</option><option value="lowest-score"' + (runHistorySort === 'lowest-score' ? ' selected' : '') + '>Lowest score</option><option value="newest"' + (runHistorySort === 'newest' ? ' selected' : '') + '>Newest runs</option><option value="oldest"' + (runHistorySort === 'oldest' ? ' selected' : '') + '>Oldest runs</option><option value="hardest"' + (runHistorySort === 'hardest' ? ' selected' : '') + '>Hardest runs · avg. rank</option></select></label>';
  const rows = items.map((entry) => {
    const rank = averageRank(entry);
    const rankText = Number.isFinite(rank) ? ' · avg. rank #' + Math.round(rank) : '';
    return '<button class="roulette-archive-run" type="button" data-run-id="' + escapeHtml(entry.id) + '"><span><b>' + escapeHtml(runStatusLabel(entry)) + '</b><small>' + escapeHtml(formatRunDate(entry.startedAt)) + ' · ' + runEntries(entry).length + ' levels' + rankText + '</small></span><strong>' + runScore(entry) + '%</strong></button>';
  }).join('');
  $('#roulette-archive-content').innerHTML = '<span class="roulette-kicker">SDL EXTREME DEMON ROULETTE</span><h2 id="roulette-archive-title">Run History</h2><p class="roulette-archive-intro">All attempts saved in this browser.</p>' + select + '<p class="roulette-sort-note">Hardest runs are sorted by lowest average SRDL rank.</p>' +
    (items.length ? '<div class="roulette-archive-runs">' + rows + '</div>' : '<div class="roulette-archive-empty">No runs yet. Your attempts will appear here when you start playing.</div>');
}

function showRunDetails(id, fromHistory = false) {
  const savedRun = findRun(id);
  if (!savedRun) return showRunList();
  const entries = runEntries(savedRun);
  const poolNames = ['main', 'extended', 'legacy'].filter((key) => savedRun.scope?.[key]).map((key) => key[0].toUpperCase() + key.slice(1)).join(', ') || 'None';
  const levelRows = entries.map((entry, index) => {
    const rank = Number(entry.rank) || 0;
    const safeId = /^\d+$/.test(String(entry.id ?? '')) ? String(entry.id) : '';
    const image = safeId ? '<span class="roulette-detail-thumb"><img src="https://levelthumbs.prevter.me/thumbnail/' + safeId + '" alt="" loading="lazy" /></span>' : '<span class="roulette-detail-thumb"></span>';
    const verification = safeExternalUrl(entry.verification);
    const progressLabel = entry.inProgress ? 'in progress' : entry.cleared === false ? 'target failed' : 'target reached';
    return '<article class="roulette-detail-level">' + image + '<div class="roulette-detail-level-copy"><span class="roulette-detail-step">LEVEL ' + (index + 1) + ' · TARGET ' + Number(entry.target) + '%</span><h3><span class="roulette-rank ' + rankTier(rank) + '">#' + (rank || '—') + '</span> · ' + escapeHtml(entry.name) + '</h3><p>by ' + escapeHtml(entry.author || 'Unknown creator') + (safeId ? ' · ' + escapeHtml(safeId) : '') + '</p>' + (verification ? '<a href="' + escapeHtml(verification) + '" target="_blank" rel="noreferrer">Watch verification ↗</a>' : '') + '</div><div class="roulette-detail-result ' + (entry.cleared === false && !entry.inProgress ? 'missed' : '') + '"><span>' + Number(entry.achieved) + '%</span><small>' + progressLabel + '</small></div></article>';
  }).join('');
  $('#roulette-archive-content').innerHTML = (fromHistory ? '<button class="roulette-archive-back" type="button" data-archive-back>← Run History</button>' : '') + '<span class="roulette-kicker">SDL EXTREME DEMON ROULETTE</span>' + (fromHistory ? '<span class="roulette-kicker">' + escapeHtml(runStatusLabel(savedRun).toUpperCase()) + '</span>' : '<span class="roulette-kicker">PERSONAL BEST</span>') + '<h2 id="roulette-archive-title">Run Details</h2><p class="roulette-archive-intro">' + escapeHtml(formatRunDate(savedRun.startedAt)) + ' · ' + escapeHtml(poolNames) + '</p><div class="roulette-detail-summary"><div><span>HIGH SCORE</span><b>' + runScore(savedRun) + '%</b></div><div><span>LEVELS ATTEMPTED</span><b>' + entries.length + '</b></div><div><span>RUN RESULT</span><b>' + escapeHtml(runStatusLabel(savedRun)) + '</b></div></div><div class="roulette-detail-levels">' + (levelRows || '<p class="roulette-archive-empty">No level progress was recorded for this run.</p>') + '</div>';
  $('#roulette-archive-content').querySelectorAll('.roulette-detail-thumb img').forEach((image) => image.addEventListener('error', () => image.remove(), { once: true }));
}

function openArchive(view = 'history') {
  const modal = $('#roulette-archive-modal');
  if (view === 'best') {
    const best = savedRuns().sort((a, b) => runScore(b) - runScore(a))[0];
    if (best) showRunDetails(best.id);
    else showRunList();
  } else {
    showRunList();
  }
  modal.classList.add('open');
  modal.setAttribute('aria-hidden', 'false');
  $('#roulette-archive-close').focus();
}

function closeArchive() {
  const modal = $('#roulette-archive-modal');
  modal.classList.remove('open');
  modal.setAttribute('aria-hidden', 'true');
}

export function renderRoulette() {
  const setup = $('#roulette-ready');
  if (!setup) return;
  renderArchiveControls();
  if (!state.levels.length) {
    $('#roulette-start').disabled = true;
    $('#roulette-ready-message').textContent = 'The current SRDL list is still loading.';
  } else if (run.status === 'ready') {
    $('#roulette-start').disabled = false;
    $('#roulette-ready-message').textContent = 'Reach the target on each level. If you go past it, your next target moves to one percent above the progress you reached.';
  }

  for (const [id, key] of [['roulette-main', 'main'], ['roulette-extended', 'extended'], ['roulette-legacy', 'legacy']]) {
    const input = $('#' + id);
    input.checked = Boolean(run.scope[key]);
    input.disabled = run.status === 'active';
  }
  $('#roulette-list-options').classList.toggle('roulette-options-locked', run.status === 'active');
  const isReady = run.status === 'ready';
  const isActive = run.status === 'active';
  const isEnded = !isReady && !isActive;
  setup.classList.toggle('hidden', !isReady);
  $('#roulette-active').classList.toggle('hidden', !isActive);
  $('#roulette-ended').classList.toggle('hidden', !isEnded);

  if (isActive) {
    const level = state.levels.find((item) => String(item.path) === run.currentPath);
    if (!level) {
      run.status = 'exhausted';
      run.currentPath = null;
      run.notice = 'The current level is no longer available in the live SRDL data. Start a new run to continue.';
      archiveCurrentRun();
      return renderRoulette();
    }
    const highest = run.history.reduce((max, entry) => Math.max(max, Number(entry.achieved) || 0), 0);
    $('#roulette-target').textContent = run.targetPercent + '%';
    $('#roulette-highest').textContent = highest + '%';
    const track = $('.roulette-progress-track');
    track.setAttribute('aria-valuenow', String(highest));
    $('#roulette-progress-fill').style.width = highest + '%';
    $('#roulette-achieved').value = run.pendingProgress ?? String(run.targetPercent);
    $('#roulette-achieved').min = String(run.targetPercent);
    $('#roulette-achieved').max = '100';
    $('#roulette-feedback').textContent = '';
    $('#roulette-feedback').classList.remove('error');
    $('#roulette-done').disabled = run.targetPercent > 100;
    renderCurrentLevel(level);
  } else if (isEnded) {
    const messages = {
      complete: ['RUN COMPLETE', 'You made it to 100%', 'Every roulette target is cleared. You finished the run without giving up.'],
      'gave-up': ['RUN ENDED', 'You gave up this run', run.notice || 'Start another run when you’re ready.'],
      exhausted: ['LEVEL POOL EMPTY', 'No unused levels remain', run.notice || 'Enable more list pools or start a fresh run.'],
    };
    const [kicker, title, message] = messages[run.status] || messages.exhausted;
    $('#roulette-ended-kicker').textContent = kicker;
    $('#roulette-ended-title').textContent = title;
    $('#roulette-ended-message').textContent = message;
    $('#roulette-new-run').textContent = 'Start a new run ↻';
  }
  renderHistory();
}

export function initRoulette() {
  $('#roulette-start').addEventListener('click', beginRun);
  $('#roulette-done').addEventListener('click', recordProgress);
  $('#roulette-achieved').addEventListener('input', (event) => {
    if (run.status !== 'active') return;
    run.pendingProgress = event.target.value;
    saveRun();
    renderArchiveControls();
  });
  $('#roulette-achieved').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') recordProgress();
  });
  $('#roulette-give-up').addEventListener('click', giveUp);
  $('#roulette-new-run').addEventListener('click', startAnotherRun);
  $('#roulette-high-score').addEventListener('click', () => openArchive('best'));
  $('#roulette-run-history').addEventListener('click', () => openArchive('history'));
  $('#roulette-archive-close').addEventListener('click', closeArchive);
  $('#roulette-archive-scrim').addEventListener('click', closeArchive);
  $('#roulette-archive-content').addEventListener('click', (event) => {
    if (event.target.closest('[data-archive-back]')) return showRunList();
    const runButton = event.target.closest('[data-run-id]');
    if (runButton) showRunDetails(runButton.dataset.runId, true);
  });
  $('#roulette-archive-content').addEventListener('change', (event) => {
    if (event.target.id === 'roulette-history-sort') {
      runHistorySort = event.target.value;
      showRunList();
    }
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && $('#roulette-archive-modal').classList.contains('open')) closeArchive();
  });
  for (const id of ['roulette-main', 'roulette-extended', 'roulette-legacy']) {
    $('#' + id).addEventListener('change', () => {
      if (run.status === 'active') return;
      run.scope = readScope();
      saveRun();
    });
  }
  const gameCard = $('.roulette-game-card');
  const historyCard = $('.roulette-history-card');
  const syncRouletteCardHeights = () => {
    if (!gameCard || !historyCard) return;
    if (window.matchMedia('(max-width: 850px)').matches) {
      historyCard.style.height = '';
      return;
    }
    historyCard.style.height = gameCard.getBoundingClientRect().height + 'px';
  };
  if (gameCard && historyCard) {
    if ('ResizeObserver' in window) new ResizeObserver(syncRouletteCardHeights).observe(gameCard);
    window.addEventListener('resize', syncRouletteCardHeights, { passive: true });
    syncRouletteCardHeights();
  }
  renderRoulette();
}


