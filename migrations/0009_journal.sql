-- Программа тем, оценки за урок (10 баллов), файлы ДЗ и сданные работы
CREATE TABLE IF NOT EXISTS plan_topics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subj TEXT NOT NULL,
  grp TEXT NOT NULL,
  ord INTEGER NOT NULL DEFAULT 0,
  title TEXT NOT NULL,
  done_at TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_plan_sg ON plan_topics(subj, grp, ord);
ALTER TABLE lessons ADD COLUMN plan_id INTEGER;
CREATE TABLE IF NOT EXISTS lesson_marks (
  lesson_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  hw INTEGER,
  act INTEGER,
  PRIMARY KEY (lesson_id, student_id)
);
CREATE TABLE IF NOT EXISTS files (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('lesson', 'submission')),
  lesson_id INTEGER NOT NULL,
  student_id INTEGER,
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  by_id TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_files_lesson ON files(lesson_id);
CREATE TABLE IF NOT EXISTS file_chunks (
  file_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (file_id, idx)
);
