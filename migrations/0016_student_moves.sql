-- Журнал переводов учеников между группами: кто, когда, откуда, куда
CREATE TABLE IF NOT EXISTS student_moves (id INTEGER PRIMARY KEY AUTOINCREMENT, student_id INTEGER NOT NULL, from_grp TEXT, to_grp TEXT, by_id TEXT, by_name TEXT, via TEXT, at TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_student_moves_at ON student_moves(at);
