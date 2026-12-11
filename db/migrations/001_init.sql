-- SunClub schema: design document Section 8.1 as MySQL 8 tables, with the club_admins fix.
-- Additions are marked "added". All times are UTC.

CREATE TABLE users (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100) NOT NULL,
  email         VARCHAR(255) NOT NULL UNIQUE,
  password_hash CHAR(60)     NOT NULL,
  role          ENUM('student','platform_admin') NOT NULL DEFAULT 'student',
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE clubs (
  id           INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name         VARCHAR(120) NOT NULL UNIQUE,
  description  TEXT,
  logo_key     VARCHAR(255),
  payment_info VARCHAR(255) NULL,                                            -- added: where students pay for merch
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE club_admins (
  user_id INT UNSIGNED NOT NULL,
  club_id INT UNSIGNED NOT NULL,
  PRIMARY KEY (user_id, club_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

CREATE TABLE memberships (
  user_id   INT UNSIGNED NOT NULL,
  club_id   INT UNSIGNED NOT NULL,
  joined_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (user_id, club_id),
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE CASCADE
);

CREATE TABLE events (
  id          INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  club_id     INT UNSIGNED NOT NULL,
  title       VARCHAR(150) NOT NULL,
  description TEXT,
  venue       VARCHAR(150) NOT NULL,
  start_time  DATETIME NOT NULL,
  capacity    INT UNSIGNED NOT NULL CHECK (capacity BETWEEN 1 AND 2000),
  status      ENUM('draft','published','cancelled') NOT NULL DEFAULT 'draft',  -- added
  poster_key  VARCHAR(255),
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (club_id) REFERENCES clubs(id),
  INDEX (status, start_time)
);

CREATE TABLE registrations (
  id            INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id      INT UNSIGNED NOT NULL,
  user_id       INT UNSIGNED NOT NULL,
  ticket_code   CHAR(10) NOT NULL UNIQUE,                                    -- added
  qr_key        VARCHAR(255),
  status        ENUM('registered','cancelled') NOT NULL DEFAULT 'registered',
  checked_in_at DATETIME NULL,                                               -- P1 check-in
  created_at    TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE (event_id, user_id),
  INDEX (event_id, status),
  FOREIGN KEY (event_id) REFERENCES events(id),
  FOREIGN KEY (user_id)  REFERENCES users(id)
);

CREATE TABLE merch_items (
  id         INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  club_id    INT UNSIGNED NOT NULL,
  name       VARCHAR(120) NOT NULL,
  price      DECIMAL(8,2) NOT NULL CHECK (price > 0),
  sizes      VARCHAR(100),
  image_key  VARCHAR(255),
  open_until DATETIME NOT NULL,
  FOREIGN KEY (club_id) REFERENCES clubs(id)
);

CREATE TABLE orders (
  id                INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  item_id           INT UNSIGNED NOT NULL,
  user_id           INT UNSIGNED NOT NULL,
  size              VARCHAR(10),
  quantity          TINYINT UNSIGNED NOT NULL CHECK (quantity BETWEEN 1 AND 5),
  total             DECIMAL(8,2) NOT NULL,
  payment_proof_key VARCHAR(255),
  status            ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  reject_reason     VARCHAR(255) NULL,                                       -- added
  collected_at      DATETIME NULL,                                           -- P1 pickup
  created_at        TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX (item_id, status),
  FOREIGN KEY (item_id) REFERENCES merch_items(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
) AUTO_INCREMENT = 1001;  -- order references read SC1001 and up
