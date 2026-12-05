-- Результаты по темам из диагностик и тестов без разметки по вопросам
CREATE TABLE IF NOT EXISTS topic_scores (
  student_id INTEGER NOT NULL,
  subj TEXT NOT NULL,
  month TEXT NOT NULL,
  source TEXT NOT NULL,
  topic TEXT NOT NULL,
  pct INTEGER,
  n INTEGER,
  ok INTEGER,
  PRIMARY KEY (student_id, subj, month, source, topic)
);
CREATE INDEX IF NOT EXISTS idx_topic_scores_student ON topic_scores(student_id);
