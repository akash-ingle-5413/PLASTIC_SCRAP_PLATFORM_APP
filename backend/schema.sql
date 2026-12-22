-- Local development schema for ScrapWala (plastic_scrap)
-- Auto-created tables handled by backend/src/*.ts:
--   audit_logs, complaints, news, offer_photos, payment_orders,
--   plan_reminders, rate_settings, user_product_prefs

CREATE DATABASE IF NOT EXISTS plastic_scrap
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE plastic_scrap;

CREATE TABLE IF NOT EXISTS plans (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  name VARCHAR(100) NOT NULL,
  description VARCHAR(500) NOT NULL DEFAULT '',
  price DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  duration_days INT NOT NULL DEFAULT 30,
  active_offer_limit INT NOT NULL DEFAULT 5,
  photos_per_offer INT NOT NULL DEFAULT 4,
  offer_validity_options VARCHAR(100) NOT NULL DEFAULT '7,15,30',
  contacts_per_month INT NOT NULL DEFAULT 0,
  is_free TINYINT(1) NOT NULL DEFAULT 0,
  is_active TINYINT(1) NOT NULL DEFAULT 1,
  sort_order INT NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS plan_features (
  plan_id INT UNSIGNED NOT NULL,
  feature_key VARCHAR(64) NOT NULL,
  enabled TINYINT(1) NOT NULL DEFAULT 0,
  PRIMARY KEY (plan_id, feature_key),
  CONSTRAINT fk_pf_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  full_name VARCHAR(100) NOT NULL,
  mobile VARCHAR(15) NOT NULL,
  email VARCHAR(150) NOT NULL,
  pin_hash VARCHAR(255) NOT NULL,
  firm_name VARCHAR(150) NOT NULL,
  business_type VARCHAR(50) NOT NULL,
  state VARCHAR(80) NOT NULL,
  city VARCHAR(80) NOT NULL,
  account_type ENUM('user', 'admin') NOT NULL DEFAULT 'user',
  account_status ENUM('active', 'blocked', 'deleted') NOT NULL DEFAULT 'active',
  verification_status ENUM('not_submitted', 'pending', 'approved', 'rejected') NOT NULL DEFAULT 'not_submitted',
  plan_id INT UNSIGNED NULL,
  plan_expires_at DATETIME NULL,
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  must_change_pin TINYINT(1) NOT NULL DEFAULT 0,
  active_device_id VARCHAR(128) NULL,
  terms_accepted_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_users_mobile (mobile),
  UNIQUE KEY uq_users_email (email),
  KEY idx_users_plan (plan_id),
  CONSTRAINT fk_users_plan FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS plan_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  plan_id INT UNSIGNED NOT NULL,
  amount DECIMAL(10,2) NOT NULL,
  duration_days INT NOT NULL,
  payment_method VARCHAR(50) NOT NULL DEFAULT 'UPI',
  payment_ref VARCHAR(128) NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  review_note VARCHAR(500) NULL,
  review_expires_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_pr_user (user_id),
  KEY idx_pr_plan (plan_id),
  CONSTRAINT fk_pr_plan FOREIGN KEY (plan_id) REFERENCES plans(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS offers (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  category VARCHAR(20) NOT NULL DEFAULT 'plastic',
  offer_type ENUM('buy', 'sell') NOT NULL,
  polymer VARCHAR(100) NULL,
  product_form VARCHAR(100) NULL,
  grade VARCHAR(100) NULL,
  colour VARCHAR(80) NULL,
  product_name VARCHAR(150) NULL,
  product_type VARCHAR(100) NULL,
  state VARCHAR(80) NOT NULL,
  city VARCHAR(80) NOT NULL,
  quantity DECIMAL(12,2) NOT NULL,
  unit VARCHAR(30) NOT NULL DEFAULT 'kg',
  price_per_kg DECIMAL(12,2) NULL,
  negotiable TINYINT(1) NOT NULL DEFAULT 0,
  delivery_terms VARCHAR(150) NULL,
  payment_terms VARCHAR(150) NULL,
  quality_notes VARCHAR(1000) NULL,
  status ENUM('active', 'under_review', 'removed', 'expired') NOT NULL DEFAULT 'active',
  remove_reason VARCHAR(500) NULL,
  views INT NOT NULL DEFAULT 0,
  contact_taps INT NOT NULL DEFAULT 0,
  valid_until DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_offers_user (user_id),
  KEY idx_offers_status_valid (status, valid_until),
  CONSTRAINT fk_offers_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS offer_contacts (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  offer_id INT UNSIGNED NOT NULL,
  channel VARCHAR(20) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_oc_user_created (user_id, created_at),
  KEY idx_oc_offer (offer_id),
  CONSTRAINT fk_oc_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_oc_offer FOREIGN KEY (offer_id) REFERENCES offers(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS verification_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  gstin VARCHAR(20) NULL,
  pan VARCHAR(20) NOT NULL,
  address VARCHAR(255) NOT NULL,
  pin_code VARCHAR(10) NOT NULL,
  status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(500) NULL,
  submitted_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  reviewed_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_vr_user (user_id),
  CONSTRAINT fk_vr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS verification_documents (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  request_id INT UNSIGNED NOT NULL,
  doc_type VARCHAR(50) NOT NULL,
  file_name VARCHAR(255) NOT NULL,
  mime_type VARCHAR(100) NOT NULL,
  file_size INT NOT NULL,
  storage_path VARCHAR(500) NOT NULL,
  uploaded_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_vd_request (request_id),
  KEY idx_vd_user (user_id),
  CONSTRAINT fk_vd_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_vd_request FOREIGN KEY (request_id) REFERENCES verification_requests(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pin_reset_requests (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  status ENUM('open', 'done') NOT NULL DEFAULT 'open',
  requested_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  handled_at DATETIME NULL,
  PRIMARY KEY (id),
  KEY idx_prr_user (user_id),
  CONSTRAINT fk_prr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS password_reset_otps (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  otp_hash VARCHAR(255) NOT NULL,
  attempts INT NOT NULL DEFAULT 0,
  used TINYINT(1) NOT NULL DEFAULT 0,
  expires_at DATETIME NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_pro_user (user_id),
  CONSTRAINT fk_pro_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS ads (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  is_admin_ad TINYINT(1) NOT NULL DEFAULT 0,
  product VARCHAR(150) NOT NULL,
  ad_type VARCHAR(30) NOT NULL,
  quantity VARCHAR(50) NULL,
  unit VARCHAR(30) NULL,
  price VARCHAR(50) NULL,
  negotiable TINYINT(1) NOT NULL DEFAULT 0,
  company VARCHAR(150) NULL,
  city VARCHAR(80) NULL,
  message VARCHAR(500) NULL,
  contact VARCHAR(50) NULL,
  theme VARCHAR(30) NULL,
  status ENUM('pending', 'live', 'rejected', 'stopped', 'deleted') NOT NULL DEFAULT 'pending',
  reject_reason VARCHAR(500) NULL,
  delete_reason VARCHAR(500) NULL,
  starts_at DATETIME NULL,
  ends_at DATETIME NULL,
  reviewed_at DATETIME NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ads_user (user_id),
  KEY idx_ads_status_window (status, starts_at, ends_at),
  CONSTRAINT fk_ads_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notifications (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NULL,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(200) NOT NULL,
  body VARCHAR(1000) NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_notif_user_created (user_id, created_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS notification_reads (
  user_id INT UNSIGNED NOT NULL,
  notification_id INT UNSIGNED NOT NULL,
  read_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, notification_id),
  CONSTRAINT fk_nr_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_nr_notif FOREIGN KEY (notification_id) REFERENCES notifications(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS push_tokens (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id INT UNSIGNED NOT NULL,
  token VARCHAR(255) NOT NULL,
  platform VARCHAR(20) NOT NULL DEFAULT 'android',
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_push_token (token),
  KEY idx_pt_user (user_id),
  CONSTRAINT fk_pt_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rate_items (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  category VARCHAR(20) NOT NULL DEFAULT 'plastic',
  unit VARCHAR(30) NOT NULL DEFAULT 'kg',
  polymer VARCHAR(100) NOT NULL,
  product_form VARCHAR(100) NOT NULL DEFAULT '',
  grade VARCHAR(100) NOT NULL DEFAULT '',
  show_to_free TINYINT(1) NOT NULL DEFAULT 1,
  active TINYINT(1) NOT NULL DEFAULT 1,
  current_rate DECIMAL(12,2) NULL,
  previous_rate DECIMAL(12,2) NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_ri_active (active)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS rate_history (
  id INT UNSIGNED NOT NULL AUTO_INCREMENT,
  item_id INT UNSIGNED NOT NULL,
  rate DECIMAL(12,2) NOT NULL,
  published_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_rh_item_pub (item_id, published_at),
  CONSTRAINT fk_rh_item FOREIGN KEY (item_id) REFERENCES rate_items(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Seed default Free and Pro plans (idempotent)
INSERT INTO plans (id, name, description, price, duration_days, active_offer_limit, photos_per_offer, offer_validity_options, contacts_per_month, is_free, is_active, sort_order)
VALUES
  (1, 'Free Plan', 'Browse offers and post limited listings.', 0.00, 3650, 3, 2, '7,15', 0, 1, 1, 1),
  (2, 'Pro Plan', 'Full access to contact details, Call/WhatsApp, daily rates, and more offers.', 499.00, 30, 20, 4, '7,15,30', 100, 0, 1, 2)
ON DUPLICATE KEY UPDATE name = VALUES(name);

INSERT IGNORE INTO plan_features (plan_id, feature_key, enabled) VALUES
  (1, 'see_offers', 1),
  (1, 'post_offers', 1),
  (1, 'see_price', 0),
  (1, 'see_poster_name', 0),
  (1, 'see_poster_phone', 0),
  (1, 'call_button', 0),
  (1, 'whatsapp_button', 0),
  (1, 'see_verified_badge', 0),
  (1, 'see_all_rates', 0),
  (1, 'rate_history', 0),
  (1, 'run_ad', 0),
  (2, 'see_offers', 1),
  (2, 'post_offers', 1),
  (2, 'see_price', 1),
  (2, 'see_poster_name', 1),
  (2, 'see_poster_phone', 1),
  (2, 'call_button', 1),
  (2, 'whatsapp_button', 1),
  (2, 'see_verified_badge', 1),
  (2, 'see_all_rates', 1),
  (2, 'rate_history', 1),
  (2, 'run_ad', 1);
