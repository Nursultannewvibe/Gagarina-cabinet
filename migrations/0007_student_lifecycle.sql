-- Ученик: когда и почему выбыл, когда добавлен
ALTER TABLE students ADD COLUMN left_at TEXT;
ALTER TABLE students ADD COLUMN left_reason TEXT;
ALTER TABLE students ADD COLUMN added_at TEXT;
