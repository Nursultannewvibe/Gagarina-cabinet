-- На каком шаге обучения остановился сотрудник (чтобы администратор видел, кто застрял)
ALTER TABLE accounts ADD COLUMN onb_step INTEGER;
ALTER TABLE accounts ADD COLUMN onb_at TEXT;
