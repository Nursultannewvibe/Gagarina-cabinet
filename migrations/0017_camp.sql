-- Зимний интенсив: группы (2–5 класс × казахская/русская) и заявки с лендинга /kys-intensiv
CREATE TABLE IF NOT EXISTS camp_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, grade INTEGER NOT NULL, lang TEXT NOT NULL, time TEXT NOT NULL DEFAULT '', teacher TEXT NOT NULL DEFAULT '', cap INTEGER NOT NULL DEFAULT 15, wa TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS camp_leads (id INTEGER PRIMARY KEY AUTOINCREMENT, dk TEXT NOT NULL UNIQUE, name TEXT NOT NULL, phone TEXT NOT NULL, grade INTEGER, lang TEXT, group_id INTEGER, status TEXT NOT NULL DEFAULT 'new', note TEXT NOT NULL DEFAULT '', invited_at TEXT, src TEXT NOT NULL DEFAULT 'site', created TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS idx_camp_leads_group ON camp_leads(group_id);
INSERT INTO camp_groups (name, grade, lang) VALUES
 ('2 класс · қазақша', 2, 'kz'), ('2 класс · русская', 2, 'ru'),
 ('3 класс · қазақша', 3, 'kz'), ('3 класс · русская', 3, 'ru'),
 ('4 класс · қазақша', 4, 'kz'), ('4 класс · русская', 4, 'ru'),
 ('5 класс · қазақша', 5, 'kz'), ('5 класс · русская', 5, 'ru');
