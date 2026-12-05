-- Обязательное обучение для сотрудников
ALTER TABLE accounts ADD COLUMN onboarded INTEGER NOT NULL DEFAULT 0;
UPDATE accounts SET onboarded = 1 WHERE owner = 1 OR role = 'parent';
