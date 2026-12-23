-- Приход и уход учителей: отмечает администратор филиала
CREATE TABLE IF NOT EXISTS staff_time (staff_id TEXT NOT NULL, name TEXT NOT NULL, date TEXT NOT NULL, came TEXT, gone TEXT, absent INTEGER NOT NULL DEFAULT 0, note TEXT NOT NULL DEFAULT '', by_name TEXT, at TEXT NOT NULL, PRIMARY KEY (staff_id, date));
CREATE INDEX IF NOT EXISTS idx_staff_time_date ON staff_time(date);
