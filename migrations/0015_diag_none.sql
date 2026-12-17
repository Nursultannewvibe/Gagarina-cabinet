-- Ученик без входной диагностики (не проходил / загрузят позже): чтобы не прикрепляли «любой файл»
ALTER TABLE students ADD COLUMN diag_none TEXT;
