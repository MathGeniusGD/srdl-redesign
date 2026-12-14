// Scoring rules for the main list (SRDL points) and the CoreBoard. Pure functions: data in, numbers out.
import { number, round3 } from './format.js';
import { safeExternalUrl, recordVideoUrl } from './urls.js';
import { CORE_PROGRESS_CAP } from './config.js';

// Player ranking: the best 20 achievements count fully, later ones fade by this factor every 20 positions.
const FULL_VALUE_RECORDS = 20;
const DECAY_STEP = 20;
const DECAY_PER_STEP = 0.71068712;

// Percent a record must reach to count on this level (levels without a value need a full clear).
export const percentFor = (level) => number(level.percentToQualify, 100);

// Points for one record on a list level.
//   below the qualify %       -> 0
//   from qualify % up to 99%  -> scales linearly from 10% to 50% of the level's base points
//   a full 100% clear         -> all of the base points
// TODO(why): explain the 10%-50% band for partial progress.
export function levelScore(basePoints, percent, qualify) {
  if (percent < qualify) return 0;
  if (percent >= 100) return Math.max(round3(basePoints), 0);
  const progressRatio = (percent - qualify) / (100 - qualify);
  return Math.max(round3(basePoints * (0.1 + progressRatio * 0.4)), 0);
}

// CoreBoard points: no qualify cutoff. Progress earns up to 90% of the level's value, reached at CORE_PROGRESS_CAP (99%);
// only a full clear earns 100%.
export function coreBoardPoints(basePoints, percent) {
  const progress = Math.min(100, Math.max(0, number(percent)));
  if (progress >= 100) return Math.max(round3(number(basePoints)), 0);
  const progressReward = 0.9 * Math.min(progress, CORE_PROGRESS_CAP) / CORE_PROGRESS_CAP;
  return Math.max(round3(number(basePoints) * progressReward), 0);
}

// Turns a record into a "fractional placement" on the list. A clear keeps the level's rank (clamped to 1..maxRank),
// 0% doesn't count, and partial progress is rank / progress^2, capped at maxRank. Example: 80% on #20 -> 20 / 0.64 = 31.25.
// TODO(why): explain choosing progress squared.
export function corePlacement(rank, percent, maxRank) {
  const h = Math.min(Math.max(1, rank), Math.max(1, maxRank));
  if (percent >= 100) return h;
  if (percent <= 0) return null;
  const progress = percent / 100;
  return Math.min(maxRank, h / (progress * progress));
}

// Power mean with exponent -1/3: (mean of x^(-1/3))^(-3). With a negative exponent the small (hard) placements dominate,
// so a couple of very hard records move the score more than many easy ones. Lower score = stronger player.
// TODO(why): explain choosing -1/3.
export function generalizedMeanMinusThird(values) {
  if (!values.length) return null;
  return Math.pow(values.reduce((sum, value) => sum + Math.pow(value, -1 / 3), 0) / values.length, -3);
}

// Unique players with a full 0-100% clear, plus the verifier.
export function victorCount(level) {
  const victors = new Set(level.records.filter((record) => number(record.percent) === 100 && number(record.startPercent) === 0).map((record) => record.user?.trim().toLocaleLowerCase()).filter(Boolean));
  if (level.verifier) victors.add(level.verifier.trim().toLocaleLowerCase());
  return victors.size;
}

// Base points per level. Each level's AREDL rank is scaled to a 0-1 difficulty, then points = 1 + 999 * difficulty^4,
// so the very hardest levels are worth far more than the rest. Between SRDL ranks 200 and 282 that curve is blended
// (smoothstep) into an eased curve that runs down to 1 point at the bottom of the list.
// TODO(why): explain the power of 4 and the 200 / 282 transition points.
export function assignLevelPoints(levels) {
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

// Validates a record's percent / startPercent and normalises it. Returns null for invalid data.
// A run that started partway (e.g. 35-100%) counts its length (65), and only a 0-100% run is a real clear.
export function normalizeRecordProgress(record) {
  const endPercent = number(record.percent, NaN);
  const startPercent = number(record.startPercent, 0);
  if (!Number.isFinite(endPercent) || endPercent < 0 || endPercent > 100 || !Number.isFinite(startPercent) || startPercent < 0 || startPercent >= endPercent) return null;
  const hasStart = startPercent > 0;
  return {
    percent: hasStart ? endPercent - startPercent : endPercent,
    ...(hasStart ? { startPercent } : {}),
    endPercent,
    isClear: !hasStart && endPercent === 100
  };
}

// Groups every record (and each level's verification) by player, scored with levelScore.
export function buildPlayerAchievements(levels) {
  const byPlayer = new Map();
  const add = (user, level, progress, link, type) => {
    if (!user) return;
    const key = user.trim().toLocaleLowerCase();
    if (!key) return;
    if (!byPlayer.has(key)) byPlayer.set(key, { user: user.trim(), achievements: [] });
    const player = byPlayer.get(key);
    if (user.trim().length > player.user.length) player.user = user.trim();
    const minimumPercent = progress.startPercent > 0 ? 0 : percentFor(level);
    const points = levelScore(level.basePoints, progress.percent, minimumPercent);
    const duplicate = player.achievements.find((item) => item.path === level.path && item.startPercent === progress.startPercent && item.endPercent === progress.endPercent);
    if (duplicate) {
      if (type === 'verified') duplicate.type = 'verified';
      if (!duplicate.link && link) duplicate.link = link;
      return;
    }
    player.achievements.push({ rank: level.rank, path: level.path, level: level.name, ...progress, qualify: minimumPercent, points, basePoints: number(level.basePoints), type, link: link || '' });
  };
  levels.forEach((level) => {
    level.records.forEach((record) => {
      const progress = normalizeRecordProgress(record);
      if (progress) add(record.user, level, progress, recordVideoUrl(record), progress.isClear ? 'completed' : 'progress');
    });
    if (level.verifier) add(level.verifier, level, normalizeRecordProgress({ percent: 100 }), level.verification, 'verified');
  });
  return byPlayer;
}

// Sorts each player's achievements best-first and totals them. The best 20 count in full; each one after that is
// multiplied by 0.71068712^((position - 20) / 20), so extra clears keep adding points but with shrinking weight.
// TODO(why): explain the 20-record cutoff and the 0.71068712 decay.
export function rankPlayers(achievementMap) {
  return [...achievementMap.values()].map((player) => {
    const achievements = [...player.achievements].sort((a, b) => b.points - a.points || a.rank - b.rank);
    const weighted = achievements.reduce((sum, achievement, index) => {
      const position = index + 1;
      const multiplier = position <= FULL_VALUE_RECORDS ? 1 : Math.pow(DECAY_PER_STEP, (position - FULL_VALUE_RECORDS) / DECAY_STEP);
      const value = achievement.points * multiplier;
      return sum + (achievement.isClear && value > 0 ? Math.max(value, 0.1) : value);
    }, 0);
    return { user: player.user, achievements, total: round3(weighted) };
  }).sort((a, b) => b.total - a.total || a.user.localeCompare(b.user));
}

// Base points for a fractional rank, interpolated between the two nearest list levels (used for off-list records).
export function equivalentBasePoints(levels, rank) {
  const ranked = levels.filter((level) => Number.isFinite(level.basePoints)).sort((a, b) => a.rank - b.rank);
  if (!ranked.length) return 0;
  const lower = [...ranked].reverse().find((level) => level.rank <= rank) || ranked[0];
  const upper = ranked.find((level) => level.rank >= rank) || ranked.at(-1);
  if (lower.rank === upper.rank) return number(lower.basePoints);
  const ratio = (rank - lower.rank) / (upper.rank - lower.rank);
  return round3(number(lower.basePoints) + (number(upper.basePoints) - number(lower.basePoints)) * ratio);
}

// Finds the list level an off-list record is anchored to, by path or name. Must match exactly one level.
export function resolveCoreAnchor(levels, reference) {
  const key = String(reference || '').trim().toLocaleLowerCase();
  if (!key) return null;
  const matches = levels.filter((level) =>
    String(level.path || '').trim().toLocaleLowerCase() === key ||
    String(level.name || '').trim().toLocaleLowerCase() === key
  );
  return matches.length === 1 ? matches[0] : null;
}

// CoreBoard: each player's best placement per level, take their strongest 10, score with generalizedMeanMinusThird.
// Missing slots count as the bottom of the list. Off-list records (coreboard-extra-records.json) are placed between
// two anchor levels so they can still count.
// TODO(why): explain the top-10 cutoff.
export function buildCorePlayers(levels, achievementMap, extraRecords = []) {
  const fallbackRank = Math.max(1, levels.length);
  const coreAchievements = new Map([...achievementMap.entries()].map(([key, player]) => [key, { ...player, achievements: [...player.achievements] }]));
  extraRecords.forEach((record) => {
    const user = String(record.user || '').trim();
    const level = String(record.level || '').trim();
    const harderAnchor = resolveCoreAnchor(levels, record.harderAnchor);
    const easierAnchor = resolveCoreAnchor(levels, record.easierAnchor);
    const anchorPosition = number(record.anchorPosition, 0.5);
    const hasValidAnchors = harderAnchor && easierAnchor && harderAnchor.rank < easierAnchor.rank && anchorPosition >= 0 && anchorPosition <= 1;
    const rank = hasValidAnchors
      ? harderAnchor.rank + (easierAnchor.rank - harderAnchor.rank) * anchorPosition
      : NaN;
    const hasRange = record.startPercent !== undefined || record.endPercent !== undefined;
    const startPercent = hasRange ? number(record.startPercent, NaN) : undefined;
    const endPercent = hasRange ? number(record.endPercent ?? record.percent, NaN) : undefined;
    const percent = hasRange ? endPercent - startPercent : number(record.percent, NaN);
    if (!user || !level || !Number.isFinite(percent) || percent <= 0 || percent > 100 || !Number.isFinite(rank) || rank < 1 || rank > fallbackRank) return;
    if (hasRange && (!Number.isFinite(startPercent) || !Number.isFinite(endPercent) || startPercent < 0 || endPercent > 100 || endPercent <= startPercent)) return;
    const key = user.toLocaleLowerCase();
    if (!coreAchievements.has(key)) coreAchievements.set(key, { user, achievements: [] });
    const player = coreAchievements.get(key);
    const stableId = String(record.id || level).trim().toLocaleLowerCase();
    player.achievements.push({
      rank,
      path: `off-list:${stableId}`,
      level,
      percent,
      ...(hasRange ? { startPercent, endPercent } : {}),
      qualify: 0,
      points: 0,
      basePoints: equivalentBasePoints(levels, rank),
      type: percent === 100 ? 'completed' : 'progress',
      link: safeExternalUrl(record.proof || ''),
      isOffList: true,
      source: String(record.source || 'Off-list').trim()
    });
  });
  const byPlayer = [...coreAchievements.values()].map((player) => {
    const bestByLevel = new Map();
    player.achievements.forEach((achievement) => {
      const placement = corePlacement(achievement.rank, achievement.percent, fallbackRank);
      if (placement === null || !Number.isFinite(placement)) return;
      const points = coreBoardPoints(achievement.basePoints, achievement.percent);
      const current = bestByLevel.get(achievement.path);
      if (!current || placement < current.placement) bestByLevel.set(achievement.path, { ...achievement, points, placement });
    });
    const eligible = [...bestByLevel.values()].sort((a, b) => a.placement - b.placement || a.rank - b.rank);
    const top = eligible.slice(0, 10);
    const slots = [...top.map((record) => record.placement), ...Array(Math.max(0, 10 - top.length)).fill(fallbackRank)];
    const score = generalizedMeanMinusThird(slots);
    const corePoints = round3(top.reduce((sum, record) => sum + record.points, 0));
    return { user: player.user, top, score, corePoints, eligibleCount: eligible.length, fallbackRank };
  });
  return byPlayer.filter((player) => player.eligibleCount > 0).sort((a, b) => a.score - b.score || a.user.localeCompare(b.user));
}
