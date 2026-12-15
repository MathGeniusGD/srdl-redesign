// The Stats Viewer: player list and the selected player's profile.
import { state } from '../state.js';
import { $ } from '../dom.js';
import { escapeHtml, formatPoints, rankTier, recordProgressLabel } from '../format.js';
import { playerFlag } from '../flags.js';
import { safeExternalUrl } from '../urls.js';


export function renderPlayers() {
  $('#player-list').innerHTML = state.players.length ? state.players.map((player, index) => `<button class="player-row ${index === state.selectedPlayer ? 'selected' : ''}" data-player="${index}"><span class="player-rank">#${index + 1}</span><span class="player-name">${playerFlag(player.user)}<b>${escapeHtml(player.user)}</b></span><span class="player-total">${formatPoints(player.total)}<small> pts</small></span></button>`).join('') : '<div class="empty-state">No SRDL records found.</div>';
  $('#player-list').querySelectorAll('.player-row').forEach((button) => button.addEventListener('click', () => {
    state.selectedPlayer = Number(button.dataset.player);
    renderPlayers();
  }));
  const player = state.players[state.selectedPlayer];
  if (!player) { $('#player-profile').innerHTML = '<div class="empty-state">No player selected.</div>'; return; }
  const sorted = [...player.achievements].sort((a, b) => a.rank - b.rank || b.percent - a.percent);
  const completions = sorted.filter((achievement) => achievement.isClear);
  const mainClears = completions.filter((achievement) => achievement.rank <= 100);
  const extendedClears = completions.filter((achievement) => achievement.rank > 100 && achievement.rank <= 300);
  const legacyClears = completions.filter((achievement) => achievement.rank > 300);
  const progressRecords = sorted.filter((achievement) => !achievement.isClear);
  const mainCount = completions.filter((achievement) => achievement.rank <= 100).length;
  const extendedCount = completions.filter((achievement) => achievement.rank > 100 && achievement.rank <= 300).length;
  const legacyCount = completions.filter((achievement) => achievement.rank > 300).length;
  const progress = Math.min(100, player.total / 50000 * 100);
  const achievementRow = (achievement) => {
    const tier = `tier-${rankTier(Number(achievement.rank) || 0)}`;
    const link = safeExternalUrl(achievement.link);
    const proofButton = link
      ? `<a class="record-link achievement-proof-link" href="${escapeHtml(link)}" target="_blank" rel="noreferrer" aria-label="Open ${escapeHtml(player.user)}’s ${escapeHtml(achievement.level)} record">↗</a>`
      : '<span class="record-link record-link-unavailable achievement-proof-link" aria-hidden="true">↗</span>';
    return `<div class="achievement-row"><span class="achievement-rank ${tier}">#${achievement.rank}</span><span class="achievement-level">${escapeHtml(achievement.level)}${achievement.type === 'verified' ? `<span class="achievement-verifier-check ${tier}" title="Verified by this player" aria-label="Verified by this player"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 12.5 9.25 18 20.5 6"/></svg></span>` : ''}</span><span class="achievement-percent ${tier} ${achievement.isClear ? 'complete' : ''}">${recordProgressLabel(achievement)}</span><span class="achievement-points">${formatPoints(achievement.points)}<small>pts</small></span><span class="achievement-proof-cell">${proofButton}</span></div>`;
  };
  const achievementGroup = (id, title, items) => items.length ? `<div class="achievement-section-heading" id="achievement-${id}">${title} (${items.length})</div>${items.map(achievementRow).join('')}` : '';
  $('#player-profile').innerHTML = `<div class="profile-topline"><div class="profile-identity"><span class="profile-rank-badge">#${state.selectedPlayer + 1}</span><div><h3>${escapeHtml(player.user)}${playerFlag(player.user)}</h3><div class="profile-counts"><button type="button" data-achievement-target="main" ${mainCount ? '' : 'disabled'}><b>${mainCount}</b> Main Lists</button><button type="button" data-achievement-target="extended" ${extendedCount ? '' : 'disabled'}><b>${extendedCount}</b> Extended Lists</button><button type="button" data-achievement-target="legacy" ${legacyCount ? '' : 'disabled'}><b>${legacyCount}</b> Legacy Lists</button></div></div></div><div class="profile-total"><span>LIST POINTS</span><b>${formatPoints(player.total)}</b><small>pts</small><div class="score-progress-meta"><span>${progress.toFixed(2)}% OF LIST COMPLETED</span><span>/ 50,000 PTS</span></div><div class="score-progress" role="progressbar" aria-label="Progress toward 50,000 list points" aria-valuemin="0" aria-valuemax="50000" aria-valuenow="${Math.min(50000, player.total)}"><span style="width:${progress}%"></span></div></div></div><div class="achievement-heading"><span>SDL RANK</span><span>LEVEL</span><span>RECORD</span><span>LEVEL POINTS</span><span aria-hidden="true"></span></div><div class="achievement-list">${achievementGroup('main','Main List',mainClears)}${achievementGroup('extended','Extended List',extendedClears)}${achievementGroup('legacy','Legacy List',legacyClears)}${achievementGroup('progress','Progress Records',progressRecords)}</div>`;
  $('#player-profile').querySelectorAll('[data-achievement-target]').forEach((button) => button.addEventListener('click', () => document.querySelector(`#achievement-${button.dataset.achievementTarget}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })));
}


