// The CoreBoard table and its per-player breakdown popup.
import { state } from '../state.js';
import { $ } from '../dom.js';
import { coreProgressLabel, coreRankLabel, escapeHtml, formatCorePoints, rankTier } from '../format.js';
import { playerFlag } from '../flags.js';


export function renderCoreBoard() {
  $('#coreboard-list').innerHTML = state.corePlayers.length ? state.corePlayers.map((player, index) => `<button class="coreboard-row" type="button" data-core-player="${index}" aria-label="Open CoreBoard profile for ${escapeHtml(player.user)}"><span class="cb-rank">#${index + 1}</span><b class="cb-player">${playerFlag(player.user)}${escapeHtml(player.user)}</b><strong class="cb-score">${player.score.toFixed(2)}</strong><strong class="cb-points">${formatCorePoints(player.corePoints)} <small>pts</small></strong><span class="cb-records">${player.top.map((record) => `<span class="cb-record" title="${record.isOffList ? `Equivalent placement ${coreRankLabel(record)}` : `SRDL ${coreRankLabel(record)}`} · ${coreProgressLabel(record)} · ${formatCorePoints(record.points)} CoreBoard pts"><b class="cb-record-rank tier-${rankTier(record.rank)}">${coreRankLabel(record)}</b> ${escapeHtml(record.level)}${record.percent < 100 ? ` <em><strong>${coreProgressLabel(record)}</strong></em>` : ''}</span>`).join('')}${player.top.length < 10 ? `<span class="cb-missing">${10 - player.top.length} open slot${player.top.length === 9 ? '' : 's'} counted at #${player.fallbackRank}</span>` : ''}</span></button>`).join('') : '<div class="empty-state">No progress records are available for the CoreBoard yet.</div>';
}

export function openCoreProfile(index) {
  const player = state.corePlayers[index];
  if (!player) return;
  const rank = index + 1;
  const baseline = player.fallbackRank;
  const slots = [...player.top.map((record) => record.placement), ...Array(Math.max(0, 10 - player.top.length)).fill(baseline)];
  const inverseRootSum = slots.reduce((sum, placement) => sum + Math.pow(placement, -1 / 3), 0);
  const openSlots = 10 - player.top.length;
  const rows = player.top.map((record) => {
    const share = inverseRootSum ? Math.pow(record.placement, -1 / 3) / inverseRootSum * 100 : 0;
    return `<div class="core-profile-row"><span class="core-profile-placement">${record.placement.toFixed(2)}</span><span class="core-profile-level"><b><i class="cb-record-rank tier-${rankTier(record.rank)}">${coreRankLabel(record)}</i> ${escapeHtml(record.level)}</b><small><strong>${coreProgressLabel(record)}</strong> · ${formatCorePoints(record.points)} pts earned of ${formatCorePoints(record.basePoints)}</small></span><span class="core-profile-influence">${share.toFixed(1)}%<small>formula share</small></span></div>`;
  });
  $('#coreboard-profile-content').innerHTML = `<div class="core-profile-heading"><div><span class="profile-rank-badge">#${rank}</span><div><h2 id="coreboard-profile-title">${escapeHtml(player.user)}${playerFlag(player.user)}</h2><p>CoreBoard Performance Breakdown</p></div></div><div class="core-profile-score"><span>CORE SCORE</span><b>${player.score.toFixed(2)}</b><small>lower is stronger</small></div></div><div class="core-profile-summary"><div><span>RANK</span><b>#${rank}</b></div><div><span>ELIGIBLE RECORDS</span><b>${player.eligibleCount}</b></div><div><span>TOP 10 RECORDS</span><b>${player.top.length} / 10</b></div><div><span>POINTS FROM TOP 10</span><b>${formatCorePoints(player.corePoints)}</b></div></div><div class="core-profile-explainer">Core Score uses the inverse cube root mean of the ten strongest fractional placements; lower is stronger. Fractional placement is the level’s equivalent rank divided by progress squared, so 80% on #20 maps to #31.25. For continuous runs such as 35–100%, progress is the range length (65%); only 0–100% is a full clear. There is no qualify cutoff. Core Points increase proportionally with progress, reaching 90% of the level value at 99%; a full clear earns full points. “Formula share” shows each record’s contribution to Core Score. Core Points are a separate sum for these same counted achievements.</div><div class="core-profile-columns"><span>FRACTIONAL PLACEMENT</span><span>ACHIEVEMENT · AWARDED / POSSIBLE POINTS</span><span>FORMULA SHARE</span></div><div class="core-profile-records">${rows.join('') || '<div class="empty-state">No eligible records.</div>'}</div>${openSlots ? `<p class="core-profile-footnote">${openSlots} open slot${openSlots === 1 ? '' : 's'} use the bottom list placement (#${baseline}) and add 0 Core Points.</p>` : ''}`;
  $('#coreboard-modal').classList.add('open');
  $('#coreboard-modal').setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  $('#coreboard-modal-close').focus();
}

export function closeCoreProfile() {
  $('#coreboard-modal').classList.remove('open');
  $('#coreboard-modal').setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
}
