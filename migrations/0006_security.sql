-- Аудит безопасности: сессии храним как хэш токена, лимит запросов к ИИ
DELETE FROM sessions; -- старые сессии хранились открытым токеном — все входят заново один раз
CREATE INDEX IF NOT EXISTS idx_ai_notes_by ON ai_notes(by_id, created);
