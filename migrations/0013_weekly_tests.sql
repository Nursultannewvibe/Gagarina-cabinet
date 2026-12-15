-- Недельные тесты по вопросам: вид теста и дата (у месячных kind = 'month')
ALTER TABLE qtests ADD COLUMN kind TEXT NOT NULL DEFAULT 'month';
ALTER TABLE qtests ADD COLUMN date TEXT;
