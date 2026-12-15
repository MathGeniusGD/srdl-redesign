import { state } from "./js/state.js";

const RUN_STORAGE_KEY = "srdl-roulette-run-v2";
let accountSnapshot = null;
let mounted = false;

const $ = (selector) => document.querySelector(selector);
const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (character) => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));
const percent = (run) => Math.max(0, ...(run.history || []).map((entry) => Number(entry.achieved) || 0));
const finished = (run) => ["complete", "gave-up", "exhausted"].includes(run?.status);
function rankTier(rank) {
  if (rank === 1) return "tier-apex";
  if (rank <= 20) return "tier-mythic";
  if (rank <= 50) return "tier-legendary";
  if (rank <= 100) return "tier-epic";
  if (rank <= 200) return "tier-rare";
  if (rank <= 350) return "tier-uncommon";
  return "tier-common";
}
const dateLabel = (stamp) => {
  const date = new Date(Number(stamp) || stamp || Date.now());
  return Number.isNaN(date.getTime()) ? "Date unavailable" : date.toLocaleString();
};
async function api(path, options = {}) {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...options,
    headers: { ...(options.body ? { "content-type": "application/json" } : {}), ...(options.headers || {}) },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
  return data;
}
function localFinishedRuns() {
  try {
    const saved = JSON.parse(localStorage.getItem(RUN_STORAGE_KEY) || "null");
    return (Array.isArray(saved?.runs) ? saved.runs : []).filter((run) => finished(run) && Array.isArray(run.history) && run.history.length);
  } catch {
    return [];
  }
}
function runOptionLabel(run) {
  const status = run.status === "complete" ? "Completed" : run.status === "gave-up" ? "Gave up" : "Pool exhausted";
  return `${status} · ${percent(run)}% · ${run.history.length} levels · ${dateLabel(run.endedAt || run.startedAt)}`;
}
function renderIdentity() {
  const host = $("#roulette-community-account");
  const user = accountSnapshot?.user;
  const account = accountSnapshot?.account;
  if (!user) {
    host.innerHTML = '<p>Sign in with Discord to link your Stats Viewer name and submit roulette runs.</p><a class="primary-button" href="/api/auth/discord">Sign in with Discord <span>↗</span></a>';
    return;
  }

  let body = `<p>Signed in as <b>${esc(user.username)}</b> <button class="roulette-community-link-button" data-action="logout" type="button">Sign out</button></p>`;
  if (account?.link_status === "approved" && account?.linked_player_name) {
    body += `<p class="roulette-community-status success">Linked to <b>${esc(account.linked_player_name)}</b>. You can submit your saved runs.</p>`;
    const runs = localFinishedRuns();
    body += runs.length
      ? `<label class="roulette-community-field">Finished run<select id="roulette-submit-run">${runs.map((run) => `<option value="${esc(run.id)}">${esc(runOptionLabel(run))}</option>`).join("")}</select></label><button class="primary-button" id="roulette-submit-run-button" type="button">Submit run to leaderboard <span>↑</span></button>`
      : '<p class="roulette-community-status">No finished local runs are saved in this browser yet.</p>';
  } else if (account?.link_status === "pending" && account?.linked_player_name) {
    body += `<p class="roulette-community-status">Player link request pending admin approval: <b>${esc(account.linked_player_name)}</b></p>`;
  } else {
    const players = [...new Set((state.players || []).map((player) => player.user).filter(Boolean))].sort((a, b) => a.localeCompare(b));
    body += '<p>Choose the name you use in the Stats Viewer. Your request must be approved by an SDL admin before you can submit runs.</p>';
    body += `<label class="roulette-community-field">Stats Viewer player<select id="roulette-link-player"><option value="">Choose a player…</option>${players.map((name) => `<option value="${esc(name)}">${esc(name)}</option>`).join("")}</select></label><button class="primary-button" id="roulette-link-player-button" type="button">Request player link</button>`;
  }
  host.innerHTML = body;
}
function renderAdmin() {
  const host = $("#roulette-community-admin");
  if (!accountSnapshot?.isAdmin) { host.innerHTML = ""; return; }
  host.innerHTML = '<h4>Player link requests</h4><div class="roulette-community-requests">Loading…</div>';
  api("/api/admin/link-requests").then(({ requests }) => {
    const list = $(".roulette-community-requests");
    if (!list) return;
    if (!requests.length) { list.innerHTML = '<p>No pending requests.</p>'; return; }
    list.innerHTML = requests.map((request) => `<div class="roulette-community-request"><span><b>${esc(request.linked_player_name)}</b><small>${esc(request.discord_username)} · Discord ID ${esc(request.discord_id)}</small></span><span><button type="button" data-action="review-link" data-decision="approved" data-discord-id="${esc(request.discord_id)}">Approve</button><button type="button" data-action="review-link" data-decision="rejected" data-discord-id="${esc(request.discord_id)}">Reject</button></span></div>`).join("");
  }).catch((error) => {
    const list = $(".roulette-community-requests");
    if (list) list.textContent = error.message;
  });
}
async function renderLeaderboard() {
  const host = $("#roulette-community-board");
  host.innerHTML = '<div class="roulette-community-loading">Loading submitted runs…</div>';
  try {
    const { entries, personalBest, totalPlayers } = await api("/api/leaderboard");
    if (!entries.length) {
      host.innerHTML = '<div class="roulette-community-loading">No runs have been submitted yet.</div>';
      return;
    }
    const row = (entry, personal = false) => `<tr class="${personal ? "roulette-community-personal-row" : ""}"><td>${Number(entry.overall_rank)}</td><td><b>${esc(entry.player_name)}</b>${personal ? '<small class="roulette-community-you">Your best</small>' : ""}</td><td class="roulette-community-score">${Number(entry.score).toFixed(2)}</td><td class="roulette-community-percent">${Number(entry.furthest_target)}%</td><td>${entry.average_cleared_rank == null ? "—" : `#${Number(entry.average_cleared_rank).toFixed(1)}`}</td><td>${Number(entry.levels_passed)}</td><td><button type="button" data-action="run-details" data-run-id="${esc(entry.id)}">Details</button></td></tr><tr class="roulette-community-details-row hidden" data-details-for="${esc(entry.id)}"><td colspan="7"></td></tr>`;
    const personalSection = personalBest
      ? `<tr class="roulette-community-personal-divider"><td colspan="7">Your best run outside the Top 20</td></tr>${row(personalBest, true)}`
      : "";
    host.innerHTML = `<div class="roulette-community-sort-note">All submitted runs are saved. Showing the Top 20 player bests${personalBest ? " plus your best outside the Top 20" : ""} · ${Number(totalPlayers)} ranked players</div><div class="roulette-community-score-method"><b>Run score</b> = 50% reach + 30% levels passed (out of 100) + 20% difficulty. Difficulty uses the average rank of cleared levels; #1 is hardest.</div><div class="roulette-community-table-wrap"><table><thead><tr><th>#</th><th>PLAYER</th><th>SCORE</th><th>REACH</th><th>AVG. CLEARED RANK</th><th>LEVELS PASSED</th><th></th></tr></thead><tbody>${entries.map((entry) => row(entry)).join("")}${personalSection}</tbody></table></div>`;
  } catch (error) {
    host.innerHTML = `<div class="roulette-community-loading error">${esc(error.message)}</div>`;
  }
}
async function refreshAccount() {
  accountSnapshot = await api("/api/auth/me");
  renderIdentity();
  renderAdmin();
}
function mount() {
  if (mounted || !$("#roulette .roulette-layout")) return;
  mounted = true;
  const section = document.createElement("section");
  section.className = "roulette-community";
  section.innerHTML = `<div class="roulette-community-heading"><div><span class="roulette-kicker">COMMUNITY</span><h3>Roulette Leaderboard</h3><p>Best submitted run per player. Runs are self-reported; player names require admin approval.</p></div><button class="roulette-community-refresh" data-action="refresh" type="button">Refresh</button></div><div class="roulette-community-columns"><section class="roulette-community-card"><h4>Discord account</h4><div id="roulette-community-account">Checking sign-in…</div></section><section class="roulette-community-card roulette-community-admin" id="roulette-community-admin"></section></div><section class="roulette-community-card"><div id="roulette-community-board"></div></section>`;
  $("#roulette .roulette-layout").insertAdjacentElement("afterend", section);
  section.addEventListener("click", onAction);
  renderLeaderboard();
  refreshAccount().catch((error) => { $("#roulette-community-account").textContent = error.message; });
  observeFinishedRuns();
  if (location.hash === "#roulette") document.querySelector('[data-page="roulette"]')?.click();
}
function observeFinishedRuns() {
  const endedPanel = $("#roulette-ended");
  if (!endedPanel) return;
  let refreshedRunId = "";
  const refreshForFinishedRun = () => {
    if (endedPanel.classList.contains("hidden")) return;
    try {
      const saved = JSON.parse(localStorage.getItem(RUN_STORAGE_KEY) || "null");
      const run = saved?.runs?.find((entry) => entry?.id === saved?.id) || saved;
      if (!run || !finished(run) || !run.id || run.id === refreshedRunId) return;
      refreshedRunId = run.id;
      renderIdentity();
      renderLeaderboard();
    } catch (error) {
      console.warn("Could not refresh the roulette community panel after a run ended.", error);
    }
  };
  new MutationObserver(refreshForFinishedRun).observe(endedPanel, { attributes: true, attributeFilter: ["class"] });
  refreshForFinishedRun();
}
async function onAction(event) {
  const button = event.target.closest("[data-action],#roulette-submit-run-button,#roulette-link-player-button");
  if (!button) return;
  const action = button.dataset.action;
  button.disabled = true;
  try {
    if (action === "refresh") {
      await Promise.all([renderLeaderboard(), refreshAccount()]);
    } else if (action === "logout") {
      await api("/api/auth/logout", { method: "POST" });
      await refreshAccount();
    } else if (button.id === "roulette-link-player-button") {
      const playerName = $("#roulette-link-player")?.value || "";
      if (!playerName) throw new Error("Choose your Stats Viewer name first.");
      await api("/api/account/link", { method: "POST", body: JSON.stringify({ playerName }) });
      await refreshAccount();
    } else if (button.id === "roulette-submit-run-button") {
      const id = $("#roulette-submit-run")?.value;
      const run = localFinishedRuns().find((entry) => entry.id === id);
      if (!run) throw new Error("That finished run is no longer saved in this browser.");
      await api("/api/runs", { method: "POST", body: JSON.stringify({ run }) });
      button.textContent = "Submitted!";
      await renderLeaderboard();
    } else if (action === "review-link") {
      await api("/api/admin/link-requests", { method: "POST", body: JSON.stringify({ discordId: button.dataset.discordId, decision: button.dataset.decision }) });
      renderAdmin();
    } else if (action === "run-details") {
      const row = document.querySelector(`[data-details-for="${CSS.escape(button.dataset.runId)}"]`);
      const cell = row?.querySelector("td");
      if (!row || !cell) return;
      if (!row.classList.contains("hidden")) { row.classList.add("hidden"); return; }
      const { run, levels } = await api("/api/runs/" + encodeURIComponent(button.dataset.runId));
      const reach = Math.max(0, Math.min(100, Number(run.furthest_target) || 0));
      const cleared = Math.max(0, Math.min(100, Number(run.levels_passed) || 0));
      const difficulty = Math.max(0, Math.min(100, Number(run.difficulty_score) || 0));
      const scoreParts = [
        { label: "Reach", value: `${reach}%`, detail: "highest progress reached", weight: 50, progress: reach, points: reach * 0.5 },
        { label: "Levels passed", value: `${cleared} / 100`, detail: "roulette levels cleared", weight: 30, progress: cleared, points: cleared * 0.3 },
        { label: "Difficulty", value: `${difficulty.toFixed(1)} / 100`, detail: "average rank of cleared levels", weight: 20, progress: difficulty, points: difficulty * 0.2 },
      ];
      cell.innerHTML = `<div class="roulette-community-detail-header"><div class="roulette-community-detail-identity"><b>${esc(run.player_name)}</b><span>${Number(run.furthest_target)}% Reached</span></div><div class="roulette-community-detail-total"><span>RUN SCORE</span><strong>${Number(run.score).toFixed(2)}</strong><small>out of 100</small></div></div><div class="roulette-community-score-breakdown">${scoreParts.map((part) => `<div class="roulette-community-score-card"><div class="roulette-community-score-card-top"><span>${part.label}</span><b>${part.weight}% weight</b></div><strong>${part.value}</strong><small>${part.detail}</small><div class="roulette-community-score-meter" role="progressbar" aria-label="${part.label} score" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${part.progress}"><span style="width:${part.progress}%"></span></div><small class="roulette-community-score-points">${part.points.toFixed(2)} score points</small></div>`).join("")}</div><ol>${levels.map((level) => `<li><span class="roulette-community-level-title"><b class="roulette-community-rank ${rankTier(Number(level.level_rank))}">#${Number(level.level_rank)}</b><span class="roulette-community-level-name">${esc(level.level_name)}</span></span><span>Target ${Number(level.target_percent)}% · <b class="${level.passed ? "" : "failed"}">${level.passed ? "Reached " : "Failed at "}${Number(level.achieved_percent)}%</b></span></li>`).join("")}</ol>`;
      row.classList.remove("hidden");
    }
  } catch (error) {
    window.alert(error.message);
  } finally {
    button.disabled = false;
  }
}
function waitForPlayers() {
  if (state.players?.length) return mount();
  const playerList = $("#player-list");
  if (playerList) {
    const observer = new MutationObserver(() => {
      if (state.players?.length) { observer.disconnect(); mount(); }
    });
    observer.observe(playerList, { childList: true, subtree: true });
  }
  let tries = 0;
  const timer = window.setInterval(() => {
    if (state.players?.length || ++tries > 120) {
      window.clearInterval(timer);
      mount();
    }
  }, 500);
}
waitForPlayers();
