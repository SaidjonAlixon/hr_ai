import { pool } from "@workspace/db";

const SQL = `
CREATE TABLE IF NOT EXISTS online_taqdimotlar (
  id SERIAL PRIMARY KEY,
  position INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  youtube_url TEXT NOT NULL DEFAULT '',
  youtube_id TEXT NOT NULL DEFAULT '',
  slides_url TEXT NOT NULL DEFAULT '',
  drive_file_id TEXT NOT NULL DEFAULT '',
  slides_kind TEXT NOT NULL DEFAULT 'file',
  questions_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  pass_score INTEGER NOT NULL DEFAULT 70,
  published BOOLEAN NOT NULL DEFAULT FALSE,
  mandatory BOOLEAN NOT NULL DEFAULT FALSE,
  created_by_id INTEGER,
  updated_by_id INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS online_taqdimotlar_pos_idx ON online_taqdimotlar (position, id);
CREATE TABLE IF NOT EXISTS online_taqdimot_progress (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  taqdimot_id INTEGER NOT NULL,
  opened_at TIMESTAMPTZ,
  last_seen_at TIMESTAMPTZ,
  video_percent INTEGER NOT NULL DEFAULT 0,
  video_done BOOLEAN NOT NULL DEFAULT FALSE,
  video_done_at TIMESTAMPTZ,
  slides_opened BOOLEAN NOT NULL DEFAULT FALSE,
  slides_opened_at TIMESTAMPTZ,
  test_attempts INTEGER NOT NULL DEFAULT 0,
  last_score INTEGER,
  best_score INTEGER,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  passed_at TIMESTAMPTZ,
  failed_attempts INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS online_taqdimot_progress_user_lesson_uidx
  ON online_taqdimot_progress (user_id, taqdimot_id);
CREATE INDEX IF NOT EXISTS online_taqdimot_progress_lesson_idx ON online_taqdimot_progress (taqdimot_id);
CREATE TABLE IF NOT EXISTS online_taqdimot_finish (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL,
  completed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  telegram_sent BOOLEAN NOT NULL DEFAULT FALSE,
  telegram_error TEXT NOT NULL DEFAULT '',
  report_text TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS online_taqdimot_finish_user_uidx ON online_taqdimot_finish (user_id);
CREATE TABLE IF NOT EXISTS online_taqdimot_announces (
  id SERIAL PRIMARY KEY,
  mode TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  taqdimot_id INTEGER,
  sent_by_id INTEGER,
  target_count INTEGER NOT NULL DEFAULT 0,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

let ready: Promise<void> | null = null;

export function ensureOnlineTaqdimotSchema(): Promise<void> {
  if (!ready) {
    ready = pool
      .query(SQL)
      .then(() => undefined)
      .catch((err: unknown) => {
        ready = null;
        throw err;
      });
  }
  return ready ?? Promise.resolve();
}
