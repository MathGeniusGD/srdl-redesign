// The level list and the level detail popup.
import { state } from '../state.js';
import { $ } from '../dom.js';
import { escapeHtml, formatPoints, rankTier, recordProgressLabel } from '../format.js';
import { recordVideoUrl, safeExternalUrl, youtubeId } from '../urls.js';
import { playerFlag } from '../flags.js';
import { levelScore, normalizeRecordProgress, percentFor, victorCount } from '../scoring.js';


export function renderLevels() {
  const query = $('#search').value.trim().toLocaleLowerCase();
  const filtered = state.levels.filter((level) => {
    const inFilter = state.activeFilter === 'all' || (state.activeFilter === 'top75' && level.rank <= 100) || (state.activeFilter === 'extended' && level.rank > 100 && level.rank <= 300) || (state.activeFilter === 'rest' && level.rank > 300);
    return inFilter && (!query || `${level.name} ${level.author} ${level.creators?.join(' ') || ''}`.toLocaleLowerCase().includes(query));
  });
  const sorted = [...filtered].sort((a, b) => {
    if (state.sortMode === 'rank-desc') return b.rank - a.rank;
    if (state.sortMode === 'name-asc') return a.name.localeCompare(b.name);
    if (state.sortMode === 'name-desc') return b.name.localeCompare(a.name);
    if (state.sortMode === 'victors-desc') return victorCount(b) - victorCount(a) || a.rank - b.rank;
    if (state.sortMode === 'victors-asc') return victorCount(a) - victorCount(b) || a.rank - b.rank;
    return a.rank - b.rank;
  });
  $('#level-list').innerHTML = sorted.length ? sorted.map((level) => {
    const video = youtubeId(level.verification);
    const thumb = video ? `<img class="thumb-image" src="https://img.youtube.com/vi/${video}/mqdefault.jpg" alt="" loading="lazy" referrerpolicy="no-referrer" />` : '';
    const victors = victorCount(level);
    return `<button class="level-row tier-${rankTier(level.rank)}" data-path="${escapeHtml(level.path)}"><span class="rank-pill">#${level.rank}</span><span class="level-title"><span class="level-thumb ${level.rank % 3 === 0 ? 'alt' : level.rank % 3 === 1 ? 'pink' : ''}"><span class="thumb-fallback">${String(level.rank).padStart(2, '0')}</span>${thumb}</span><span class="level-copy"><span class="level-name">${escapeHtml(level.name)}</span><span class="level-creator">by ${escapeHtml(level.author || 'Unknown creator')}</span></span></span><span class="level-points">${formatPoints(level.basePoints)}<small> pts</small></span><span class="record-count">${victors.toLocaleString()} <small>${victors === 1 ? 'victor' : 'victors'}</small></span></button>`;
  }).join('') : '<div class="list-footer">No matching levels. Try another search or category.</div>';
  $('#shown-count').textContent = sorted.length.toLocaleString();
  $('#level-list').querySelectorAll('.thumb-image').forEach((image) => {
    image.addEventListener('load', () => image.closest('.level-thumb')?.classList.add('has-thumbnail'), { once: true });
    image.addEventListener('error', () => image.closest('.level-thumb')?.classList.add('thumbnail-error'), { once: true });
    if (image.complete && image.naturalWidth) image.closest('.level-thumb')?.classList.add('has-thumbnail');
  });
  $('#level-list').querySelectorAll('.level-row').forEach((button) => button.addEventListener('click', () => openLevel(button.dataset.path)));
}

export function openLevel(path) {
  const level = state.levels.find((item) => item.path === path);
  if (!level) return;
  $('#detail-rank').textContent = `#${level.rank}`;
  $('#detail-rank').className = `detail-placement-badge tier-${rankTier(level.rank)}`;
  $('#detail-points').parentElement.className = `detail-points tier-${rankTier(level.rank)}`;
  $('#detail-points').textContent = formatPoints(level.basePoints);
  $('#detail-name').textContent = level.name;
  $('#detail-creator').textContent = level.author || 'Unknown creator';
  $('#detail-verifier').textContent = level.verifier || 'Unknown';
  $('#verified-by').classList.toggle('hidden', !level.verifier);
  $('#detail-qualify').textContent = `${percentFor(level)}%`;
  const qualifyPoints = $('#qualify-points');
  const qualifyingPercent = percentFor(level);
  qualifyPoints.classList.toggle('hidden', qualifyingPercent >= 100);
  qualifyPoints.textContent = qualifyingPercent < 100 ? `${formatPoints(levelScore(level.basePoints, qualifyingPercent, qualifyingPercent))} pts at qualify` : '';
  $('#detail-id').textContent = level.id || '—';
  const coverThumb = $('#detail-cover-thumb');
  const safeLevelId = /^\d+$/.test(String(level.id ?? '')) ? String(level.id) : '';
  if (safeLevelId) {
    coverThumb.classList.remove('thumbnail-error', 'loaded');
    coverThumb.onload = () => coverThumb.classList.add('loaded');
    coverThumb.onerror = () => coverThumb.classList.add('thumbnail-error');
    coverThumb.src = `https://levelthumbs.prevter.me/thumbnail/${safeLevelId}`;
  } else {
    coverThumb.removeAttribute('src');
    coverThumb.classList.remove('loaded', 'thumbnail-error');
  }
  const records = level.records.map((record) => {
    const progress = normalizeRecordProgress(record);
    return progress ? { user: record.user, ...progress, label: recordProgressLabel(progress), link: recordVideoUrl(record), isVerifier: Boolean(level.verifier && record.user?.toLocaleLowerCase() === level.verifier.toLocaleLowerCase() && progress.isClear) } : null;
  }).filter(Boolean);
  if (level.verifier && !records.some((record) => record.user?.toLocaleLowerCase() === level.verifier.toLocaleLowerCase() && record.isClear)) {
    const progress = normalizeRecordProgress({ percent: 100 });
    records.unshift({ user: level.verifier, ...progress, label: recordProgressLabel(progress), link: level.verification, isVerifier: true });
  }
  $('#detail-record-count').textContent = records.length.toLocaleString();
  $('#records-title').textContent = `Records (${records.length.toLocaleString()})`;
  $('#detail-records').innerHTML = records.length ? records.map((record) => {
    const recordUrl = safeExternalUrl(record.link);
    const playerName = `<button class="record-player-name record-profile-link" type="button" data-player-name="${escapeHtml(record.user)}">${playerFlag(record.user)}${escapeHtml(record.user)}</button>`;
    return `<div class="detail-record ${record.isVerifier ? 'verifier-record' : record.isClear ? 'clear-record' : 'progress-record'}"><span class="percent">${record.label}</span>${playerName}<span class="record-badge" title="${record.isVerifier ? 'Level verifier' : record.isClear ? 'Completed' : 'Progress'}">${record.isVerifier ? '<span class="clean-check" aria-hidden="true"></span> VERIFIED' : record.isClear ? '<span aria-hidden="true">◆</span> CLEAR' : '<span aria-hidden="true">↗</span> PROGRESS'}</span>${recordUrl ? `<a class="record-link" href="${escapeHtml(recordUrl)}" target="_blank" rel="noreferrer" aria-label="Watch ${escapeHtml(record.user)}’s ${record.label} record">↗</a>` : '<span class="record-link record-link-unavailable" aria-hidden="true">↗</span>'}</div>`;
  }).join('') : '<div class="empty-state">No records have been added yet.</div>';
  const video = youtubeId(level.verification);
  const player = $('#verification-player');
  const iframe = $('#verification-iframe');
  if (video) {
    iframe.src = `https://www.youtube-nocookie.com/embed/${video}?rel=0`;
    iframe.title = `${level.name} verification by ${level.verifier || 'the verifier'}`;
    player.classList.remove('hidden');
  } else {
    iframe.removeAttribute('src');
    player.classList.add('hidden');
  }
  const watch = $('#watch-button');
  const verificationUrl = safeExternalUrl(level.verification);
  if (verificationUrl) { watch.href = verificationUrl; watch.classList.remove('hidden'); } else watch.classList.add('hidden');
  $('#level-modal').classList.add('open');
  $('#level-modal').setAttribute('aria-hidden', 'false');
  document.body.classList.add('modal-open');
  $('#modal-close').focus();
}

export function closeLevel() {
  $('#level-modal').classList.remove('open');
  $('#level-modal').setAttribute('aria-hidden', 'true');
  document.body.classList.remove('modal-open');
  $('#verification-iframe').removeAttribute('src');
}

