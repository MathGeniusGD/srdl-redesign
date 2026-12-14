// Entry point: wires up the page, then loads the data.
import { state } from './state.js';
import { $ } from './dom.js';
import { formatPoints } from './format.js';
import { buildCorePlayers, buildPlayerAchievements, rankPlayers } from './scoring.js';
import { getCoreExtraRecords, loadLiveData } from './data.js';
import { copyTextToClipboard } from './clipboard.js';
import { closeLevel, renderLevels } from './views/levels.js';
import { renderPlayers } from './views/players.js';
import { closeCoreProfile, openCoreProfile, renderCoreBoard } from './views/coreboard.js';


// Runs once the level data is in state: builds the rankings, fills the hero numbers, renders every view.
async function showLoadedData() {
  const levels = state.levels;
  const achievements = buildPlayerAchievements(levels);
  state.players = rankPlayers(achievements);
  state.coreExtraRecords = await getCoreExtraRecords();
  state.corePlayers = buildCorePlayers(levels, achievements, state.coreExtraRecords);
  $('#hero-level-count').textContent = levels.length.toLocaleString();
  $('#hero-player-count').textContent = state.players.length.toLocaleString();
  const recordCount = levels.reduce((count, level) => count + level.records.length + (level.verifier ? 1 : 0), 0);
  $('#hero-record-count').textContent = recordCount.toLocaleString();
  $('#hero-top-level').textContent = levels[0]?.name || '—';
  $('#hero-top-caption').textContent = levels[0] ? `#1 · ${formatPoints(levels[0].basePoints)} points` : 'no levels loaded';
  $('#filter-all-count').textContent = levels.length.toLocaleString();
  $('#total-count').textContent = levels.length.toLocaleString();
  renderLevels();
  renderPlayers();
  renderCoreBoard();
  $('#spin').disabled = false;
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
$('#sort-select').addEventListener('change', (event) => { state.sortMode = event.target.value; renderLevels(); });
$('#theme-toggle').addEventListener('click', () => document.body.classList.toggle('light'));
$('#modal-close').addEventListener('click', closeLevel);
$('#modal-scrim').addEventListener('click', closeLevel);
$('#coreboard-list').addEventListener('click', (event) => {
  const row = event.target.closest('[data-core-player]');
  if (row) openCoreProfile(Number(row.dataset.corePlayer));
});
$('#coreboard-modal-close').addEventListener('click', closeCoreProfile);
$('#coreboard-modal-scrim').addEventListener('click', closeCoreProfile);
$('#copy-id-button').addEventListener('click', async () => {
  const label = $('#copy-id-label');
  const original = 'Click to copy';
  label.textContent = await copyTextToClipboard($('#detail-id').textContent) ? 'Copied!' : 'Copy failed';
  window.setTimeout(() => { label.textContent = original; }, 1500);
});
$('#detail-records').addEventListener('click', (event) => {
  const button = event.target.closest('.record-profile-link');
  if (!button) return;
  const playerIndex = state.players.findIndex((player) => player.user.toLocaleLowerCase() === button.dataset.playerName.toLocaleLowerCase());
  if (playerIndex < 0) return;
  state.selectedPlayer = playerIndex;
  closeLevel();
  renderPlayers();
  showPage('players');
});
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if ($('#level-modal').classList.contains('open')) closeLevel();
  if ($('#coreboard-modal').classList.contains('open')) closeCoreProfile();
});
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

const heroVideo = $('.hero-video');
const motionPreference = window.matchMedia('(prefers-reduced-motion: reduce)');
if (heroVideo && motionPreference.matches) heroVideo.pause();
motionPreference.addEventListener('change', (event) => {
  if (!heroVideo) return;
  if (event.matches) heroVideo.pause();
  else heroVideo.play().catch(() => {});
});

loadLiveData(showLoadedData);
