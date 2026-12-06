-- Пауза, история группы по месяцам, отток (зона и звонок при уходе), закрытый доступ родителя
ALTER TABLE students ADD COLUMN paused INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN pause_reason TEXT;
ALTER TABLE students ADD COLUMN paused_at TEXT;
ALTER TABLE students ADD COLUMN left_zone TEXT;
ALTER TABLE students ADD COLUMN left_called TEXT;
ALTER TABLE scores ADD COLUMN grp TEXT;
UPDATE scores SET grp = (SELECT grp FROM students WHERE students.id = scores.student_id) WHERE grp IS NULL;
ALTER TABLE accounts ADD COLUMN disabled INTEGER NOT NULL DEFAULT 0;
