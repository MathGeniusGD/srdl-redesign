// Stateful SRDL roulette run. Progress is entered manually and saved in this browser.
import { state } from '../state.js';
import { $ } from '../dom.js';
import { escapeHtml } from '../format.js';
import { safeExternalUrl } from '../urls.js';

const STORAGE_KEY = 'srdl-roulette-run-v2';
const DEFAULT_SCOPE = { main: true, extended: true, legacy: false };
let run = loadRun();

function freshRun(scope = DEFAULT_SCOPE) {
  return { status: 'ready', targetPercent: 1, currentPath: null, usedPaths: [], history: [], scope: { ...scope }, notice: '' };
}

function loadRun() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    if (!saved || saved.version !== 1 || !['ready', 'active', 'complete', 'gave-up', 'exhausted'].includes(saved.status)) return freshRun();
    const scope = saved.scope && typeof saved.scope === 'object' ? saved.scope : DEFAULT_SCOPE;
    return {
      ...freshRun(scope),
      status: saved.status,
      targetPercent: Math.max(1, Math.min(100, Math.floor(Number(saved.targetPercent) || 1))),
      currentPath: typeof saved.currentPath === 'string' ? saved.currentPath : null,
      usedPaths: Array.isArray(saved.usedPaths) ? saved.usedPaths.filter((path) => typeof path === 'string') : [],
      history: Array.isArray(saved.history) ? saved.history.filter((entry) => entry && typeof entry.name === 'string') : [],
      notice: typeof saved.notice === 'string' ? saved.notice : '',
    };
  } catch (error) {
    console.warn('Could not read the saved roulette run.', error);
    return freshRun();
  }
}

function saveRun() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, ...run }));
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
  if (level.rank <= 75) return run.scope.main;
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

function selectNextLevel() {
  const candidates = availableLevels();
  if (!candidates.length) {
    run.status = 'exhausted';
    run.currentPath = null;
    run.notice = 'There are no unused levels left in the selected lists.';
    saveRun();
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
  run.history.push({ path: run.currentPath, id: level.id, rank: level.rank, name: level.name, target: completedTarget, achieved: achieved });
  if (achieved >= 100) {
    run.status = 'complete';
    run.currentPath = null;
    run.targetPercent = 100;
    run.notice = 'You reached 100% and completed the roulette run.';
    saveRun();
    renderRoulette();
    return;
  }

  run.targetPercent = achieved + 1;
  run.currentPath = null;
  run.notice = achieved > completedTarget
    ? 'You reached ' + achieved + '%, so the next target is ' + run.targetPercent + '%. Skipped percentages stay skipped.'
    : 'Step cleared. Your next target is ' + run.targetPercent + '%.';
  selectNextLevel();
}

function giveUp() {
  if (run.status !== 'active') return;
  run.status = 'gave-up';
  run.currentPath = null;
  const highest = run.history.reduce((max, entry) => Math.max(max, Number(entry.achieved) || 0), 0);
  run.notice = 'Run ended after reaching ' + highest + '% of the roulette.';
  saveRun();
  renderRoulette();
}

function startAnotherRun() {
  run = freshRun(readScope());
  saveRun();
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
      '</b><small>Target ' + Number(entry.target) + '% · reached ' + Number(entry.achieved) +
      '%</small></span><span class="roulette-history-percent">' + Number(entry.achieved) + '%</span></li>';
  }).join('');
  history.querySelectorAll('.roulette-history-thumb img').forEach((image) => image.addEventListener('error', () => image.remove(), { once: true }));
}

function renderCurrentLevel(level) {
  const safeId = /^\d+$/.test(String(level.id ?? '')) ? String(level.id) : '';
  const verification = safeExternalUrl(level.verification);
  const image = safeId ? '<img id="roulette-level-thumb" src="https://levelthumbs.prevter.me/thumbnail/' + safeId + '" alt="" />' : '';
  $('#roulette-level-card').innerHTML =
    '<div class="roulette-level-art"><span class="roulette-rank ' + rankTier(Number(level.rank) || 0) + '">#' + (Number(level.rank) || '—') + '</span>' + image + '</div>' +
    '<div class="roulette-level-copy"><span class="roulette-level-rank roulette-rank ' + rankTier(Number(level.rank) || 0) + '">#' + (Number(level.rank) || '—') + '</span>' +
    '<h3>' + escapeHtml(level.name) + '</h3><p>by ' + escapeHtml(level.author || 'Unknown creator') + '</p>' +
    '<small>Level ID: ' + escapeHtml(level.id || '—') + '</small>' +
    (verification ? '<a href="' + escapeHtml(verification) + '" target="_blank" rel="noreferrer">Watch verification ↗</a>' : '') +
    '</div>';
  const thumb = $('#roulette-level-thumb');
  thumb?.addEventListener('error', () => thumb.classList.add('thumbnail-error'), { once: true });
}

export function renderRoulette() {
  const setup = $('#roulette-ready');
  if (!setup) return;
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
      saveRun();
      return renderRoulette();
    }
    const highest = run.history.reduce((max, entry) => Math.max(max, Number(entry.achieved) || 0), 0);
    $('#roulette-target').textContent = run.targetPercent + '%';
    $('#roulette-highest').textContent = highest + '%';
    const track = $('.roulette-progress-track');
    track.setAttribute('aria-valuenow', String(highest));
    $('#roulette-progress-fill').style.width = highest + '%';
    $('#roulette-achieved').value = String(run.targetPercent);
    $('#roulette-achieved').min = String(run.targetPercent);
    $('#roulette-achieved').max = '100';
    $('#roulette-feedback').textContent = run.notice;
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
  $('#roulette-achieved').addEventListener('keydown', (event) => {
    if (event.key === 'Enter') recordProgress();
  });
  $('#roulette-give-up').addEventListener('click', giveUp);
  $('#roulette-new-run').addEventListener('click', startAnotherRun);
  for (const id of ['roulette-main', 'roulette-extended', 'roulette-legacy']) {
    $('#' + id).addEventListener('change', () => {
      if (run.status === 'active') return;
      run.scope = readScope();
      saveRun();
    });
  }
  renderRoulette();
}

