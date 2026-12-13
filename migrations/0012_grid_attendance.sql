-- Расписание по ячейкам (редактируемое), отметка посещаемости по урокам расписания, комментарий к уроку
ALTER TABLE lessons ADD COLUMN time TEXT;
CREATE INDEX IF NOT EXISTS idx_lessons_slot ON lessons(date, grp, subj, time);
CREATE TABLE IF NOT EXISTS lesson_abs (
  lesson_id INTEGER NOT NULL,
  student_id INTEGER NOT NULL,
  PRIMARY KEY (lesson_id, student_id)
);
ALTER TABLE comments ADD COLUMN lesson_id INTEGER;
