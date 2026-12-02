-- SportPerform: database schema (all values stored in metric units)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  name TEXT NOT NULL,
  role TEXT NOT NULL,                      -- player | head_coach | assistant_coach | fitness_coach | nutritionist | recruiter | parent
  language TEXT NOT NULL DEFAULT 'pt',     -- pt | en | es
  units TEXT NOT NULL DEFAULT 'metric',    -- metric | imperial
  date_format TEXT NOT NULL DEFAULT 'DD/MM/YYYY',
  portion_mode TEXT NOT NULL DEFAULT 'grams', -- grams | size
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS players (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  birth_date DATE,
  position TEXT,
  club TEXT,
  height_cm NUMERIC,
  weight_kg NUMERIC,
  guardian_name TEXT,
  goal_water_ml INTEGER NOT NULL DEFAULT 3000,
  goal_kcal INTEGER NOT NULL DEFAULT 2800,
  goal_protein_g INTEGER NOT NULL DEFAULT 140,
  goal_carbs_g INTEGER NOT NULL DEFAULT 380,
  goal_fat_g INTEGER NOT NULL DEFAULT 80
);

-- Player's authorization for another user to see one category of data
CREATE TABLE IF NOT EXISTS grants (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  grantee_email TEXT NOT NULL,
  grantee_role TEXT NOT NULL,
  category TEXT NOT NULL,
  level TEXT NOT NULL,                     -- full | summary
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS grants_lookup ON grants (grantee_email, player_id);

CREATE TABLE IF NOT EXISTS access_log (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  viewer_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  categories TEXT NOT NULL,
  at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS hydration (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  volume_ml INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS meals (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  photo BYTEA,
  photo_type TEXT,
  items JSONB NOT NULL DEFAULT '[]',       -- [{name, grams, kcal, carbs_g, protein_g, fat_g}] per item at its grams
  kcal NUMERIC NOT NULL DEFAULT 0,
  carbs_g NUMERIC NOT NULL DEFAULT 0,
  protein_g NUMERIC NOT NULL DEFAULT 0,
  fat_g NUMERIC NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'ai',       -- ai | demo | manual
  confirmed BOOLEAN NOT NULL DEFAULT false,
  confirmed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS notes (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  text TEXT NOT NULL,
  tags TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  sender TEXT NOT NULL,                    -- player | app
  kind TEXT NOT NULL,                      -- text | water | meal | note
  body JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS training_sessions (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  date DATE NOT NULL,
  type TEXT NOT NULL,                      -- game | practice | gym
  duration_min INTEGER NOT NULL,
  rpe INTEGER,
  source TEXT NOT NULL DEFAULT 'manual',   -- manual | statsports
  distance_m NUMERIC,
  hsr_m NUMERIC,
  sprints INTEGER,
  accelerations INTEGER,
  decelerations INTEGER,
  max_speed_kmh NUMERIC,
  hsr_threshold_kmh NUMERIC DEFAULT 19.8
);

CREATE TABLE IF NOT EXISTS dexa_scans (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scan_date DATE NOT NULL,
  scanner TEXT,
  clinic TEXT,
  total_mass_kg NUMERIC,
  fat_mass_kg NUMERIC,
  lean_mass_kg NUMERIC,
  bone_mass_kg NUMERIC,
  body_fat_pct NUMERIC,
  vat_g NUMERIC,
  regions JSONB NOT NULL DEFAULT '{}',     -- {left_arm: {fat_kg, lean_kg}, ...}
  pdf BYTEA,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS feedback (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,                      -- problem | suggestion
  text TEXT NOT NULL,
  page TEXT,
  language TEXT,
  app_version TEXT,
  github_issue_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- v0.2: more GPS metrics (STATSports session summary / Sonra export)
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS sprint_distance_m NUMERIC;
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS hml_distance_m NUMERIC;
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS dsl NUMERIC;
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS hr_avg INTEGER;
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS hr_max INTEGER;
ALTER TABLE training_sessions ADD COLUMN IF NOT EXISTS notes TEXT;
