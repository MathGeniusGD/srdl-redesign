const SOURCE = 'https://raw.githubusercontent.com/The-MathGenius-Demon-List/SRDL/main/data';
const CACHE_KEY = 'srdl-redesign-live-data-v1';
const CACHE_TTL = 20 * 60 * 1000;
const LIST_LIMIT = 300;
const state = { levels: [], players: [], corePlayers: [], activeFilter: 'all', selectedPlayer: 0, descending: false };
const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value = '') => String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const number = (value, fallback = 0) => Number.isFinite(Number(value)) ? Number(value) : fallback;
const percentFor = (level) => number(level.percentToQualify, 100);
const round3 = (value) => Math.round((value + Number.EPSILON) * 1000) / 1000;
const formatPoints = (value) => number(value).toLocaleString(undefined, { maximumFractionDigits: 3 });

function levelScore(basePoints, percent, qualify) {
  if (percent < qualify) return 0;
  if (percent >= 100) return Math.max(round3(basePoints), 0);
  const progressRatio = (percent - qualify) / (100 - qualify);
  return Math.max(round3(basePoints * (0.1 + progressRatio * 0.4)), 0);
}

function corePlacement(rank, percent, qualify) {
  const h = Math.min(Math.max(1, rank), LIST_LIMIT);
  if (percent >= 100) return h;
  if (percent < qualify || qualify >= 100 || percent <= 0) return null;
  const a = 2;
  const b = 3 + 8 / Math.sqrt(h);
  const exponent = Math.log(b / a) / Math.log(100 / qualify);
  return h * a * Math.pow(100 / percent, exponent);
}

function generalizedMeanMinusThird(values) {
  if (!values.length) return null;
  return Math.pow(values.reduce((sum, value) => sum + Math.pow(value, -1 / 3), 0) / values.length, -3);
}

async function getJson(path) {
  const response = await fetch(`${SOURCE}/${path}`, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status})`);
  return response.json();
}

async function loadLiveData() {
  const status = $('#data-status');
  const progress = $('#load-progress');
  status.innerHTML = '<span class="loading-dot"></span> LOADING SRDL DATA';
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached) {
      const parsed = JSON.parse(cached);
      if (Date.now() - parsed.savedAt < CACHE_TTL && parsed.levels?.length) {
        state.levels = parsed.levels;
        finishDataLoad('CACHED SRDL DATA');
        return;
      }
    }
  } catch { /* Ignore stale or unavailable local storage. */ }

  try {
    const [paths, rankMap] = await Promise.all([getJson('_list.json'), getJson('_aredl_ranks.json')]);
    if (!Array.isArray(paths) || !paths.length) throw new Error('The SRDL list is empty or unavailable.');
    const loaded = new Array(paths.length);
    let cursor = 0;
    let finished = 0;
    const workers = Array.from({ length: Math.min(18, paths.length) }, async () => {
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
        if (finished % 20 === 0 || finished === paths.length) progress.textContent = `Loading level data ${finished.toLocaleString()} / ${paths.length.toLocaleString()}…`;
      }
    });
    await Promise.all(workers);
    if (!loaded.some((level) => !level.loadError)) throw new Error('No individual level files could be loaded.');
    state.levels = assignLevelPoints(loaded);
    try { localStorage.setItem(CACHE_KEY, JSON.stringify({ savedAt: Date.now(), levels: state.levels })); } catch { /* The site still works when storage is full or disabled. */ }
    finishDataLoad();
  } catch (error) {
    status.innerHTML = '<span class="status-error-dot"></span> DATA LOAD FAILED';
    $('#level-list').innerHTML = `<div class="error-panel"><b>Could not load the live SRDL data.</b><span>${escapeHtml(error.message || 'Check your connection and reload the page.')}</span><button class="primary-button" id="retry-load">Try again</button><small>This prototype reads the current data files from the original SRDL GitHub repository.</small></div>`;
    $('#retry-load')?.addEventListener('click', loadLiveData);
  }
}

function assignLevelPoints(levels) {
  const validRanks = levels.map((level) => level.aredlRank).filter(Number.isFinite);
  const hardest = Math.min(...validRanks);
  const easiest = Math.max(...validRanks);
  const rankedValues = validRanks.map((aredlRank) => {
    const difficulty = Math.min(1, Math.max(0, (easiest - aredlRank) / Math.max(1, easiest - hardest)));
    return Math.max(round3(1 + 999 * Math.pow(difficulty, 4)), 0);
  }).sort((a, b) => b - a);
  const transitionStartRank = 200;
  const transitionEndRank = 282;
  const anchorPoints = rankedValues[Math.min(transitionEndRank - 1, rankedValues.length - 1)] || 1;
  const remainingLevels = rankedValues.length - transitionEndRank;
  let pointIndex = 0;
  return levels.map((level) => {
    if (!Number.isFinite(level.aredlRank)) return { ...level, basePoints: 0 };
    const position = ++pointIndex;
    const current = rankedValues[position - 1] || 1;
    let points = current;
    if (position > transitionStartRank && remainingLevels > 0) {
      const eased = 1 + (anchorPoints - 1) * Math.pow(Math.max(0, (rankedValues.length - position) / remainingLevels), 2.5);
      if (position <= transitionEndRank) {
        const t = (position - transitionStartRank) / (transitionEndRank - transitionStartRank);
        const smooth = t * t * (3 - 2 * t);
        points = current + smooth * (eased - current);
      } else points = eased;
    }
    return { ...level, basePoints: round3(points) };
  });
}

function finishDataLoad(label = 'LIVE SRDL DATA') {
  const levels = state.levels;
  const achievements = buildPlayerAchievements(levels);
  state.players = rankPlayers(achievements);
  state.corePlayers = buildCorePlayers(achievements, levels.length);
  $('#hero-level-count').textContent = levels.length.toLocaleString();
  $('#hero-player-count').textContent = state.players.length.toLocaleString();
  $('#hero-top-level').textContent = levels[0]?.name || '—';
  $('#hero-top-caption').textContent = levels[0] ? `#1 · ${formatPoints(levels[0].basePoints)} points` : 'no levels loaded';
  $('#filter-all-count').textContent = levels.length.toLocaleString();
  $('#total-count').textContent = levels.length.toLocaleString();
  $('#data-status').innerHTML = `<span class="live-dot"></span> ${label} · ${new Date().toLocaleDateString()}`;
  renderLevels();
  renderPlayers();
  renderCoreBoard();
  $('#spin').disabled = false;
}

function buildPlayerAchievements(levels) {
  const byPlayer = new Map();
  const add = (user, level, percent, link, type) => {
    if (!user) return;
    const key = user.trim().toLocaleLowerCase();
    if (!key) return;
    if (!byPlayer.has(key)) byPlayer.set(key, { user: user.trim(), achievements: [] });
    const player = byPlayer.get(key);
    if (user.trim().length > player.user.length) player.user = user.trim();
    const points = levelScore(level.basePoints, percent, percentFor(level));
    const duplicate = player.achievements.find((item) => item.path === level.path && item.percent === percent);
    if (duplicate) {
      if (type === 'verified') duplicate.type = 'verified';
      if (!duplicate.link && link) duplicate.link = link;
      return;
    }
    player.achievements.push({ rank: level.rank, path: level.path, level: level.name, percent, qualify: percentFor(level), points, type, link: link || '' });
  };
  levels.forEach((level) => {
    level.records.forEach((record) => add(record.user, level, number(record.percent), record.link, number(record.percent) === 100 ? 'completed' : 'progress'));
    if (level.verifier) add(level.verifier, level, 100, level.verification, 'verified');
  });
  return byPlayer;
}

function rankPlayers(achievementMap) {
  return [...achievementMap.values()].map((player) => {
    const achievements = [...player.achievements].sort((a, b) => b.points - a.points || a.rank - b.rank);
    const weighted = achievements.reduce((sum, achievement, index) => {
      const position = index + 1;
      const multiplier = position <= 20 ? 1 : Math.pow(0.71068712, (position - 20) / 20);
      const value = achievement.points * multiplier;
      return sum + (achievement.percent === 100 && value > 0 ? Math.max(value, 0.1) : value);
    }, 0);
    return { user: player.user, achievements, total: round3(weighted) };
  }).sort((a, b) => b.total - a.total || a.user.localeCompare(b.user));
}

function buildCorePlayers(achievementMap, levelCount) {
  const byPlayer = [...achievementMap.values()].map((player) => {
    const strongestByLevel = new Map();
    player.achievements.forEach((achievement) => {
      if (achievement.percent < achievement.qualify) return;
      const placement = corePlacement(achievement.rank, achievement.percent, achievement.qualify);
      if (placement === null || !Number.isFinite(placement)) return;
      const current = strongestByLevel.get(achievement.path);
      if (!current || placement < current.placement) strongestByLevel.set(achievement.path, { ...achievement, placement });
    });
    const top = [...strongestByLevel.values()].sort((a, b) => a.placement - b.placement).slice(0, 10);
    const coreSlots = [...top.map((record) => record.placement), ...Array(Math.max(0, 10 - top.length)).fill(Math.min(levelCount || LIST_LIMIT, LIST_LIMIT))];
    return { user: player.user, top, score: generalizedMeanMinusThird(coreSlots), achievementCount: strongestByLevel.size };
  });
  return byPlayer.filter((player) => player.achievementCount > 0).sort((a, b) => a.score - b.score || a.user.localeCompare(b.user));
}

function renderLevels() {
  const query = $('#search').value.trim().toLocaleLowerCase();
  const filtered = state.levels.filter((level) => {
    const inFilter = state.activeFilter === 'all' || (state.activeFilter === 'top75' && level.rank <= 75) || (state.activeFilter === 'extended' && level.rank > 75 && level.rank <= 300) || (state.activeFilter === 'rest' && level.rank > 300);
    return inFilter && (!query || `${level.name} ${level.author} ${level.creators?.join(' ') || ''}`.toLocaleLowerCase().includes(query));
  });
  const sorted = state.descending ? [...filtered].reverse() : filtered;
  $('#level-list').innerHTML = sorted.length ? sorted.map((level) => `<button class="level-row" data-path="${escapeHtml(level.path)}"><span class="rank-pill">#${level.rank}</span><span class="level-title"><span class="level-thumb ${level.rank % 3 === 0 ? 'alt' : level.rank % 3 === 1 ? 'pink' : ''}">${String(level.rank).padStart(2, '0')}</span><span class="level-copy"><span class="level-name">${escapeHtml(level.name)}</span><span class="level-creator">by ${escapeHtml(level.author || 'Unknown creator')}</span></span></span><span class="level-points">${formatPoints(level.basePoints)}<small> pts</small></span><span class="record-count">${level.records.length.toLocaleString()} <small>records</small></span></button>`).join('') : '<div class="list-footer">No matching levels. Try another search or category.</div>';
  $('#shown-count').textContent = sorted.length.toLocaleString();
  $('#level-list').querySelectorAll('.level-row').forEach((button) => button.addEventListener('click', () => openLevel(button.dataset.path)));
}

function openLevel(path) {
  const level = state.levels.find((item) => item.path === path);
  if (!level) return;
  $('#detail-rank').textContent = `#${level.rank}`;
  $('#detail-points').textContent = formatPoints(level.basePoints);
  $('#detail-name').textContent = level.name;
  $('#detail-creator').textContent = level.author || 'Unknown creator';
  $('#detail-verifier').textContent = level.verifier || '—';
  $('#detail-qualify').textContent = `${percentFor(level)}%+`;
  $('#detail-id').textContent = level.id || '—';
  $('#detail-record-count').textContent = level.records.length.toLocaleString();
  $('#detail-chip').textContent = level.rank === 1 ? 'CURRENT #1' : `SRDL RANK #${level.rank}`;
  $('#cover-rank').textContent = `${String(level.rank).padStart(2, '0')} / ${state.levels.length.toLocaleString()}`;
  $('#cover-art').innerHTML = `${escapeHtml(level.name.slice(0, 12))}<br/><i>SRDL #${level.rank}</i>`;
  const records = level.records.map((record) => ({ user: record.user, percent: number(record.percent), link: record.link, type: number(record.percent) === 100 ? 'Completed' : 'Progress' }));
  if (level.verifier && !records.some((record) => record.user?.toLocaleLowerCase() === level.verifier.toLocaleLowerCase() && record.percent === 100)) records.push({ user: level.verifier, percent: 100, link: level.verification, type: 'Verified clear' });
  records.sort((a, b) => b.percent - a.percent || a.user.localeCompare(b.user));
  $('#detail-records').innerHTML = records.length ? records.map((record) => `<div class="detail-record"><span class="percent">${record.percent}%</span><span><strong>${escapeHtml(record.user)}</strong><small>${escapeHtml(record.type)} · ${formatPoints(levelScore(level.basePoints, record.percent, percentFor(level)))} pts</small></span>${record.link ? `<a href="${escapeHtml(record.link)}" target="_blank" rel="noreferrer" aria-label="Watch ${escapeHtml(record.user)}’s record">↗</a>` : '<span class="record-no-link">—</span>'}</div>`).join('') : '<div class="empty-state">No records have been added yet.</div>';
  const watch = $('#watch-button');
  if (level.verification) { watch.href = level.verification; watch.classList.remove('hidden'); } else watch.classList.add('hidden');
  $('#level-modal').classList.add('open');
  $('#level-modal').setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  $('#modal-close').focus();
}

function closeLevel() {
  $('#level-modal').classList.remove('open');
  $('#level-modal').setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}

function renderPlayers() {
  $('#player-list').innerHTML = state.players.length ? state.players.map((player, index) => `<button class="player-row ${index === state.selectedPlayer ? 'selected' : ''}" data-player="${index}"><span class="player-rank">#${index + 1}</span><b>${escapeHtml(player.user)}</b><span class="player-total">${formatPoints(player.total)}<small> pts</small></span></button>`).join('') : '<div class="empty-state">No SRDL records found.</div>';
  $('#player-list').querySelectorAll('.player-row').forEach((button) => button.addEventListener('click', () => {
    state.selectedPlayer = Number(button.dataset.player);
    renderPlayers();
  }));
  const player = state.players[state.selectedPlayer];
  if (!player) { $('#player-profile').innerHTML = '<div class="empty-state">No player selected.</div>'; return; }
  const sorted = [...player.achievements].sort((a, b) => a.rank - b.rank || b.percent - a.percent);
  $('#player-profile').innerHTML = `<div class="profile-topline"><div><div class="eyebrow">PLAYER PROFILE · #${state.selectedPlayer + 1}</div><h3>${escapeHtml(player.user)}</h3><p class="profile-caption">${player.achievements.length.toLocaleString()} tracked records · every listed level and progress run</p></div><div class="profile-total"><span>LEADERBOARD SCORE</span><b>${formatPoints(player.total)}</b><small>points</small></div></div><div class="achievement-heading"><span>SRDL RANK</span><span>LEVEL</span><span>RECORD</span><span>LEVEL POINTS</span></div><div class="achievement-list">${sorted.map((achievement) => `<div class="achievement-row"><span class="achievement-rank">#${achievement.rank}</span><span class="achievement-level">${escapeHtml(achievement.level)}<small>${achievement.type === 'verified' ? 'Verified completion' : achievement.type === 'completed' ? 'Completed' : 'Progress record'}</small></span><span class="achievement-percent ${achievement.percent === 100 ? 'complete' : ''}">${achievement.percent}%</span><span class="achievement-points">${formatPoints(achievement.points)}<small>pts</small></span></div>`).join('')}</div>`;
}

function renderCoreBoard() {
  $('#coreboard-list').innerHTML = state.corePlayers.length ? state.corePlayers.map((player, index) => `<div class="coreboard-row"><span class="cb-rank">#${index + 1}</span><b class="cb-player">${escapeHtml(player.user)}</b><strong class="cb-score">${player.score.toFixed(2)}</strong><span class="cb-records">${player.top.map((record) => `<span class="cb-record" title="SRDL #${record.rank} · ${record.percent}%"><b>#${record.rank}</b> ${escapeHtml(record.level)} <em>${record.percent}%</em><small>${record.placement.toFixed(1)}</small></span>`).join('')}${player.top.length < 10 ? `<span class="cb-missing">${10 - player.top.length} open top-10 slot${player.top.length === 9 ? '' : 's'} counted at #${Math.min(state.levels.length, LIST_LIMIT)}</span>` : ''}</span></div>`).join('') : '<div class="empty-state">No qualifying SRDL achievements are available yet.</div>';
}

function showPage(page) {
  document.querySelectorAll('.nav-item').forEach((button) => button.classList.toggle('active', button.dataset.page === page));
  $('#list').classList.toggle('hidden', page !== 'list');
  $('#players').classList.toggle('hidden', page !== 'players');
  $('#coreboard').classList.toggle('hidden', page !== 'coreboard');
  $('#roulette').classList.toggle('hidden', page !== 'roulette');
  if (page === 'list') $('#list').scrollIntoView({ behavior: 'smooth', block: 'start' });
  else document.getElementById(page)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

document.querySelectorAll('[data-page]').forEach((button) => button.addEventListener('click', () => showPage(button.dataset.page)));
document.querySelector('[data-jump]').addEventListener('click', () => $('#list').scrollIntoView({ behavior: 'smooth' }));
$('#search').addEventListener('input', renderLevels);
document.querySelectorAll('.filter').forEach((button) => button.addEventListener('click', () => {
  state.activeFilter = button.dataset.filter;
  document.querySelectorAll('.filter').forEach((item) => item.classList.toggle('active', item === button));
  renderLevels();
}));
$('#sort-toggle').addEventListener('click', () => { state.descending = !state.descending; $('#sort-toggle').textContent = state.descending ? 'Rank ↑' : 'Rank ↓'; renderLevels(); });
$('#theme-toggle').addEventListener('click', () => document.body.classList.toggle('light'));
$('#modal-close').addEventListener('click', closeLevel);
$('#modal-scrim').addEventListener('click', closeLevel);
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && $('#level-modal').classList.contains('open')) closeLevel(); });
$('#spin').disabled = true;
$('#spin').addEventListener('click', () => {
  if (!state.levels.length) return;
  const button = $('#spin');
  const result = $('#roulette-result');
  button.disabled = true;
  result.textContent = 'Choosing…';
  window.setTimeout(() => {
    const level = state.levels[Math.floor(Math.random() * state.levels.length)];
    result.textContent = `#${level.rank} · ${level.name}`;
    button.disabled = false;
  }, 650);
});

loadLiveData();
