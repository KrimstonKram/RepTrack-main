USE reptrack;

CREATE TABLE announcements (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  title VARCHAR(150) NOT NULL,
  message TEXT NOT NULL,
  announcement_type ENUM(
    'general',
    'important',
    'maintenance',
    'new_feature',
    'system_update'
  ) NOT NULL DEFAULT 'general',
  status ENUM('draft', 'scheduled', 'published') NOT NULL DEFAULT 'draft',
  publish_at BIGINT UNSIGNED NULL,
  published_at BIGINT UNSIGNED NULL,
  created_by INT UNSIGNED NULL,
  updated_by INT UNSIGNED NULL,
  created_at BIGINT UNSIGNED NOT NULL,
  updated_at BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (id),
  KEY idx_announcements_status_publish_at (status, publish_at, id),
  KEY idx_announcements_status_published_at (status, published_at, id),
  CONSTRAINT fk_announcements_created_by
    FOREIGN KEY (created_by) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  CONSTRAINT fk_announcements_updated_by
    FOREIGN KEY (updated_by) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE SET NULL
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

CREATE TABLE announcement_reads (
  announcement_id BIGINT UNSIGNED NOT NULL,
  user_id INT UNSIGNED NOT NULL,
  read_at BIGINT UNSIGNED NOT NULL,
  PRIMARY KEY (announcement_id, user_id),
  KEY idx_announcement_reads_user (user_id, announcement_id),
  CONSTRAINT fk_announcement_reads_announcement
    FOREIGN KEY (announcement_id) REFERENCES announcements (id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_announcement_reads_user
    FOREIGN KEY (user_id) REFERENCES users (id)
    ON UPDATE CASCADE ON DELETE CASCADE
) ENGINE=InnoDB
  DEFAULT CHARACTER SET=utf8mb4
  COLLATE=utf8mb4_0900_ai_ci;

SELECT
  TABLE_NAME,
  COLUMN_NAME,
  COLUMN_TYPE
FROM information_schema.columns
WHERE table_schema = DATABASE()
  AND table_name IN ('announcements', 'announcement_reads')
ORDER BY table_name, ordinal_position;
