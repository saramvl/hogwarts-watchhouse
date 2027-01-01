PRAGMA foreign_keys = ON;
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS houses (
  id TEXT PRIMARY KEY CHECK (id IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  name_fa TEXT NOT NULL,
  name_en TEXT NOT NULL,
  trait TEXT NOT NULL DEFAULT '',
  points INTEGER NOT NULL DEFAULT 0 CHECK (points >= 0),
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'house', 'full')),
  admin_house TEXT CHECK (admin_house IS NULL OR admin_house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  house TEXT CHECK (house IS NULL OR house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  display_name TEXT NOT NULL DEFAULT '',
  age INTEGER CHECK (age IS NULL OR (age >= 5 AND age <= 120)),
  phone TEXT NOT NULL DEFAULT '',
  interests TEXT NOT NULL DEFAULT '',
  skills TEXT NOT NULL DEFAULT '',
  personal_points INTEGER NOT NULL DEFAULT 0 CHECK (personal_points >= 0),
  galleons INTEGER NOT NULL DEFAULT 50 CHECK (galleons >= 0),
  streak INTEGER NOT NULL DEFAULT 0 CHECK (streak >= 0),
  last_reward_date TEXT,
  is_seed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_house ON users(house);
CREATE INDEX IF NOT EXISTS idx_users_role ON users(role);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  user_agent TEXT NOT NULL DEFAULT '',
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_sessions_expires ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS password_resets (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS notebook_pages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  page_order INTEGER NOT NULL CHECK (page_order >= 0 AND page_order < 20),
  content TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL,
  UNIQUE (user_id, page_order),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS sorting_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  device_id TEXT NOT NULL,
  attempt_number INTEGER NOT NULL CHECK (attempt_number >= 1),
  house_result TEXT NOT NULL CHECK (house_result IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  runner_up TEXT NOT NULL CHECK (runner_up IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  is_hatstall INTEGER NOT NULL DEFAULT 0,
  scores_json TEXT NOT NULL,
  top_traits_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_sorting_attempts_user ON sorting_attempts(user_id);
CREATE INDEX IF NOT EXISTS idx_sorting_attempts_device ON sorting_attempts(device_id);

CREATE TABLE IF NOT EXISTS sorting_credits (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  device_id TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'code',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_sorting_credits_user ON sorting_credits(user_id);
CREATE INDEX IF NOT EXISTS idx_sorting_credits_device ON sorting_credits(device_id);

CREATE TABLE IF NOT EXISTS sorting_unlock_codes (
  id TEXT PRIMARY KEY,
  code_hash TEXT NOT NULL UNIQUE,
  payment_ref TEXT NOT NULL,
  used_by_user_id TEXT,
  used_by_device_id TEXT,
  used_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (used_by_user_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS daily_challenges (
  date_key TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  quests_json TEXT NOT NULL,
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS daily_quest_progress (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  date_key TEXT NOT NULL,
  quest_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0 CHECK (progress >= 0),
  done INTEGER NOT NULL DEFAULT 0,
  skipped INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT,
  UNIQUE (user_id, date_key, quest_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_quest_progress_user_date ON daily_quest_progress(user_id, date_key);

CREATE TABLE IF NOT EXISTS book_readings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  date_key TEXT NOT NULL,
  title TEXT NOT NULL,
  sentence TEXT NOT NULL,
  pages INTEGER NOT NULL DEFAULT 5 CHECK (pages > 0),
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_book_readings_user_date ON book_readings(user_id, date_key);

CREATE TABLE IF NOT EXISTS daily_riddles (
  date_key TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  hint TEXT NOT NULL DEFAULT '',
  answers_json TEXT NOT NULL,
  reward INTEGER NOT NULL DEFAULT 30 CHECK (reward >= 0),
  galleons INTEGER NOT NULL DEFAULT 3 CHECK (galleons >= 0),
  updated_by TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS riddle_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  date_key TEXT NOT NULL,
  answer_text TEXT NOT NULL,
  is_correct INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_riddle_solved_once
  ON riddle_attempts(user_id, date_key)
  WHERE is_correct = 1;

CREATE TABLE IF NOT EXISTS chat_messages (
  id TEXT PRIMARY KEY,
  channel TEXT NOT NULL CHECK (channel IN ('global', 'house', 'private')),
  house TEXT CHECK (house IS NULL OR house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  sender_id TEXT NOT NULL,
  recipient_id TEXT,
  body TEXT NOT NULL,
  reply_to_id TEXT,
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (recipient_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (reply_to_id) REFERENCES chat_messages(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_chat_global ON chat_messages(channel, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_house ON chat_messages(channel, house, created_at);
CREATE INDEX IF NOT EXISTS idx_chat_private ON chat_messages(channel, sender_id, recipient_id, created_at);

CREATE TABLE IF NOT EXISTS scrolls (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL,
  house TEXT NOT NULL CHECK (house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  body TEXT NOT NULL DEFAULT '',
  grid TEXT NOT NULL DEFAULT '',
  repost_of_id TEXT,
  likes_count INTEGER NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
  reposts_count INTEGER NOT NULL DEFAULT 0 CHECK (reposts_count >= 0),
  replies_count INTEGER NOT NULL DEFAULT 0 CHECK (replies_count >= 0),
  created_at TEXT NOT NULL,
  deleted_at TEXT,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (repost_of_id) REFERENCES scrolls(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_scrolls_created ON scrolls(created_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS idx_scrolls_unique_repost
  ON scrolls(repost_of_id, author_id)
  WHERE repost_of_id IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS scroll_likes (
  scroll_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at TEXT NOT NULL,
  PRIMARY KEY (scroll_id, user_id),
  FOREIGN KEY (scroll_id) REFERENCES scrolls(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS scroll_replies (
  id TEXT PRIMARY KEY,
  scroll_id TEXT NOT NULL,
  author_id TEXT NOT NULL,
  house TEXT NOT NULL CHECK (house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (scroll_id) REFERENCES scrolls(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_scroll_replies_scroll ON scroll_replies(scroll_id, created_at);

CREATE TABLE IF NOT EXISTS score_logs (
  id TEXT PRIMARY KEY,
  target_type TEXT NOT NULL CHECK (target_type IN ('member', 'house')),
  target_user_id TEXT,
  target_house TEXT CHECK (target_house IS NULL OR target_house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  target_name TEXT NOT NULL,
  target_username TEXT NOT NULL DEFAULT '',
  house TEXT CHECK (house IS NULL OR house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  delta INTEGER NOT NULL,
  before_value INTEGER NOT NULL,
  after_value INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_score_logs_created ON score_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS moderation_reports (
  id TEXT PRIMARY KEY,
  message_id TEXT NOT NULL,
  channel TEXT NOT NULL CHECK (channel IN ('global', 'house', 'private')),
  author_id TEXT,
  author_name TEXT NOT NULL,
  house TEXT CHECK (house IS NULL OR house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  reporter_id TEXT,
  reporter_name TEXT NOT NULL,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'other')),
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  handled_by_id TEXT,
  handled_by_name TEXT NOT NULL DEFAULT '',
  resolution TEXT NOT NULL DEFAULT '',
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (message_id) REFERENCES chat_messages(id) ON DELETE CASCADE,
  FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (handled_by_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_reports_status ON moderation_reports(status, created_at DESC);

CREATE TABLE IF NOT EXISTS warnings (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  target_username TEXT NOT NULL DEFAULT '',
  house TEXT CHECK (house IS NULL OR house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  severity TEXT NOT NULL DEFAULT 'medium' CHECK (severity IN ('low', 'medium', 'high')),
  reason TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_warnings_user ON warnings(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS bans (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  target_name TEXT NOT NULL,
  target_username TEXT NOT NULL DEFAULT '',
  house TEXT CHECK (house IS NULL OR house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  channel TEXT NOT NULL CHECK (channel IN ('chat', 'scrolls', 'both')),
  reason TEXT NOT NULL,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  lifted_at TEXT,
  lifted_by_id TEXT,
  lifted_by_name TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (lifted_by_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_bans_user ON bans(user_id, expires_at DESC);

CREATE TABLE IF NOT EXISTS galleon_logs (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL CHECK (scope IN ('all', 'member', 'skip_quest')),
  target_user_id TEXT,
  target_name TEXT NOT NULL,
  amount INTEGER NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (target_user_id) REFERENCES users(id) ON DELETE SET NULL,
  FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_galleon_logs_created ON galleon_logs(created_at DESC);

CREATE TABLE IF NOT EXISTS staff_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  house TEXT CHECK (house IS NULL OR house IN ('gryffindor', 'hufflepuff', 'ravenclaw', 'slytherin')),
  target_name TEXT NOT NULL DEFAULT '',
  message_id TEXT,
  reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate', 'other')),
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  handled_by_id TEXT,
  handled_by_name TEXT NOT NULL DEFAULT '',
  resolution TEXT NOT NULL DEFAULT '',
  resolved_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (handled_by_id) REFERENCES users(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_staff_reports_status ON staff_reports(status, created_at DESC);
