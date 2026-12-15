PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS roulette_accounts (
  discord_id TEXT PRIMARY KEY,
  discord_username TEXT NOT NULL,
  discord_avatar TEXT,
  linked_player_name TEXT,
  link_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (link_status IN ('pending', 'approved', 'rejected')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS roulette_accounts_approved_player_unique
  ON roulette_accounts(linked_player_name COLLATE NOCASE)
  WHERE linked_player_name IS NOT NULL AND link_status = 'approved';

CREATE TABLE IF NOT EXISTS roulette_runs (
  id TEXT PRIMARY KEY,
  discord_id TEXT NOT NULL REFERENCES roulette_accounts(discord_id) ON DELETE CASCADE,
  player_name TEXT NOT NULL,
  result TEXT NOT NULL CHECK (result IN ('gave_up', 'completed')),
  started_at TEXT NOT NULL,
  finished_at TEXT NOT NULL,
  furthest_target INTEGER NOT NULL CHECK (furthest_target BETWEEN 1 AND 100),
  levels_passed INTEGER NOT NULL CHECK (levels_passed >= 0),
  score REAL,
  score_version INTEGER,
  submitted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS roulette_runs_leaderboard_idx
  ON roulette_runs(score DESC, furthest_target DESC, levels_passed DESC, finished_at ASC);
CREATE INDEX IF NOT EXISTS roulette_runs_player_idx
  ON roulette_runs(discord_id, finished_at DESC);

CREATE TABLE IF NOT EXISTS roulette_run_levels (
  run_id TEXT NOT NULL REFERENCES roulette_runs(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL CHECK (step_number > 0),
  level_id TEXT NOT NULL,
  level_name TEXT NOT NULL,
  level_rank INTEGER NOT NULL CHECK (level_rank > 0),
  pool TEXT NOT NULL CHECK (pool IN ('main', 'extended', 'legacy')),
  target_percent INTEGER NOT NULL CHECK (target_percent BETWEEN 1 AND 100),
  achieved_percent INTEGER NOT NULL CHECK (achieved_percent BETWEEN 0 AND 100),
  passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
  difficulty_value REAL NOT NULL,
  recorded_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (run_id, step_number),
  UNIQUE (run_id, level_id)
);

CREATE INDEX IF NOT EXISTS roulette_run_levels_rank_idx
  ON roulette_run_levels(level_rank);
