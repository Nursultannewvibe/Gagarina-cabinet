-- Карточка ученика и разбор ИИ
CREATE TABLE IF NOT EXISTS ai_notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL,
  subj TEXT NOT NULL,
  month TEXT,
  input_hash TEXT NOT NULL,
  json TEXT NOT NULL,
  created TEXT NOT NULL DEFAULT (datetime('now')),
  by_id TEXT
);
CREATE INDEX IF NOT EXISTS idx_ai_notes_key ON ai_notes(student_id, subj, input_hash);
UPDATE roles SET perms = json_insert(perms, '$[#]', 'students_view') WHERE id IN ('r_branch', 'r_curator', 'r_teacher') AND perms NOT LIKE '%"students_view"%';
UPDATE roles SET perms = json_insert(perms, '$[#]', 'ai_hints') WHERE id IN ('r_branch', 'r_curator') AND perms NOT LIKE '%"ai_hints"%';
