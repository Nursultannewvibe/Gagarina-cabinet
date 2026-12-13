-- Фоновые задачи ИИ (чтобы долгий ответ Gemini не обрывался по таймауту) и темы, пройденные каждым учеником
CREATE TABLE IF NOT EXISTS ai_jobs (
  id TEXT PRIMARY KEY,
  by_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'run',
  result TEXT,
  error TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS student_topics (
  student_id INTEGER NOT NULL,
  plan_id INTEGER NOT NULL,
  lesson_id INTEGER NOT NULL,
  pct INTEGER NOT NULL,
  date TEXT,
  by_id TEXT,
  created TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (student_id, plan_id, lesson_id)
);
CREATE INDEX IF NOT EXISTS idx_stopics_student ON student_topics(student_id);
CREATE INDEX IF NOT EXISTS idx_stopics_lesson ON student_topics(lesson_id);
