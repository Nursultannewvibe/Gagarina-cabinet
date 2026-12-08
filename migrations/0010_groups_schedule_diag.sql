-- Файлы ученика (входная диагностика с консультации) и расписание из Excel
CREATE TABLE IF NOT EXISTS student_files (
  id TEXT PRIMARY KEY,
  student_id INTEGER NOT NULL,
  kind TEXT NOT NULL DEFAULT 'diagnostic',
  name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  chunks INTEGER NOT NULL,
  note TEXT,
  by_id TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_student_files ON student_files(student_id);
CREATE TABLE IF NOT EXISTS schedule (
  key TEXT PRIMARY KEY,
  name TEXT,
  data TEXT NOT NULL,
  by_id TEXT,
  updated TEXT NOT NULL DEFAULT (datetime('now'))
);
