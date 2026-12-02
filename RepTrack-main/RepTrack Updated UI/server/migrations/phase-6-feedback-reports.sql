USE reptrack;

CREATE TABLE IF NOT EXISTS user_reports (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  category ENUM(
    'general_feedback',
    'bug_report',
    'technical_issue',
    'exercise_info',
    'account_login',
    'workout_tracking',
    'feature_request',
    'other'
  ) NOT NULL,
  subject VARCHAR(150) NOT NULL,
  description TEXT NOT NULL,
  status ENUM('pending', 'in_progress', 'resolved', 'closed') NOT NULL DEFAULT 'pending',
  admin_notes TEXT NULL,
  resolution_details TEXT NULL,
  resolved_by INT UNSIGNED NULL,
  resolved_at BIGINT UNSIGNED NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  updated_at BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_user_reports_user_created (user_id, created_at, id),
  KEY idx_user_reports_status_created (status, created_at, id),
  KEY idx_user_reports_category_created (category, created_at, id),
  KEY idx_user_reports_resolved_by (resolved_by),
  CONSTRAINT fk_user_reports_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_user_reports_resolved_by
    FOREIGN KEY (resolved_by) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

SELECT
  TABLE_NAME,
  COLUMN_NAME,
  COLUMN_TYPE
FROM information_schema.columns
WHERE table_schema = DATABASE()
  AND table_name = 'user_reports'
ORDER BY ordinal_position;
