-- Роли и права: главный администратор (owner) создаёт роли и раздаёт права галочками
CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  perms TEXT NOT NULL DEFAULT '[]',
  sort INTEGER NOT NULL DEFAULT 100
);
ALTER TABLE accounts ADD COLUMN role_id TEXT REFERENCES roles(id);
ALTER TABLE accounts ADD COLUMN owner INTEGER NOT NULL DEFAULT 0;

INSERT OR IGNORE INTO roles (id, name, perms, sort) VALUES
 ('r_branch', 'Администратор филиала', '["reports_view","month_publish","scores_edit","scores_edit_published","all_subjects","comments_write","lessons_write","qtests_write","parents_manage","students_manage","staff_manage","settings_manage"]', 10),
 ('r_curator', 'Куратор', '["reports_view","scores_edit","all_subjects","comments_write","lessons_write","qtests_write"]', 20),
 ('r_teacher', 'Учитель', '["scores_edit","comments_write","lessons_write","qtests_write"]', 30);

UPDATE accounts SET role_id = 'r_teacher' WHERE role = 'teacher' AND role_id IS NULL;
UPDATE accounts SET role_id = 'r_curator' WHERE role = 'curator' AND role_id IS NULL;
UPDATE accounts SET role_id = 'r_branch' WHERE role = 'admin' AND role_id IS NULL;
-- первый созданный администратор становится главным
UPDATE accounts SET owner = 1 WHERE id = (SELECT id FROM accounts WHERE role = 'admin' ORDER BY created, rowid LIMIT 1);
