USE reptrack;

ALTER TABLE announcements
  ADD COLUMN image MEDIUMTEXT NULL AFTER message;

SELECT
  TABLE_NAME,
  COLUMN_NAME,
  COLUMN_TYPE,
  IS_NULLABLE
FROM information_schema.columns
WHERE table_schema = DATABASE()
  AND table_name = 'announcements'
  AND column_name = 'image';
