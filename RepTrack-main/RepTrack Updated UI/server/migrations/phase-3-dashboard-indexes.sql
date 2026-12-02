USE reptrack;

ALTER TABLE users
  ADD INDEX idx_users_created_at (created_at);

ALTER TABLE workouts
  ADD INDEX idx_workouts_performed_at (performed_at);

SELECT
  TABLE_NAME,
  INDEX_NAME,
  COLUMN_NAME
FROM information_schema.statistics
WHERE table_schema = DATABASE()
  AND index_name IN ('idx_users_created_at', 'idx_workouts_performed_at')
ORDER BY table_name, index_name, seq_in_index;
