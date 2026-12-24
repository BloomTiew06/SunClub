-- Test fixtures: loaded into the sunclub_test database by test/helpers.js. Not demo data.
-- Every fixture account's password is: sunclub123

INSERT INTO users (id, name, email, password_hash, role) VALUES
 (1, 'Platform Admin',          'admin@sunclub.test',          '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'platform_admin'),
 (2, 'Hannah Lee',              'sacc@sunclub.test',           '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (3, 'Arjun Menon',             'awsbuilders@sunclub.test',    '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (4, 'Farah Idris',             'gdgoc@sunclub.test',          '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (5, 'John Tan',                'john@student.sunclub.test',   '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (6, 'Nur Aisyah Binti Rahman', 'aisyah@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (7, 'Daniel Lim Wei Jie',      'daniel@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (8, 'Priya Nair',              'priya@student.sunclub.test',  '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (9, 'Muhammad Haziq',          'haziq@student.sunclub.test',  '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (10,'Chloe Tan',               'chloe@student.sunclub.test',  '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student');

-- 30 more demo students (ids 11 to 40)
INSERT INTO users (id, name, email, password_hash)
WITH RECURSIVE n (i) AS (SELECT 11 UNION ALL SELECT i + 1 FROM n WHERE i < 40)
SELECT i, CONCAT('Demo Student ', i - 10), CONCAT('student', i - 10, '@student.sunclub.test'),
       '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy'
FROM n;

INSERT INTO clubs (id, name, description, payment_info) VALUES
 (1, 'Sunway Art & Craft Club', 'Hands-on workshops every fortnight: resin, lino printing, embroidery and zine making. No experience needed, all materials provided.', 'DuitNow to Sunway Art & Craft Club, 012-345 6789'),
 (2, 'AWS Student Builder Group', 'Students learning to build on AWS together. Workshops, study jams and certification prep.', 'DuitNow to AWS SBG Sunway, 012-987 6543'),
 (3, 'GDGoC Sunway University', 'Google Developer Groups on Campus. Talks and build nights on Flutter, Firebase and Android.', NULL);

-- A club account for the Art & Craft Club (id 41). Hannah (id 2) stays a personal committee member.
INSERT INTO users (id, name, email, password_hash, role, club_id) VALUES
 (41, 'Sunway Art & Craft Club', 'artclub@sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club', 1);

INSERT INTO club_admins (user_id, club_id) VALUES (2, 1), (3, 2), (4, 3), (41, 1);

INSERT INTO memberships (user_id, club_id) VALUES (5, 1), (5, 2), (6, 1), (7, 2), (8, 1), (9, 3), (10, 1);

INSERT INTO events (id, club_id, title, description, venue, start_time, capacity, status) VALUES
 (1, 1, 'Resin Coaster Workshop',
  'Pour, colour and seal your own resin coasters with dried flowers and gold flakes. All materials are provided and you take two coasters home.',
  'Art Room, Level 3', TIMESTAMP(CURDATE()) + INTERVAL 1 DAY + INTERVAL 6 HOUR, 30, 'published'),
 (2, 2, 'Build Your First Serverless API',
  'Go from zero to a working API with Lambda, API Gateway and DynamoDB in two hours. Bring a laptop; we provide the AWS accounts.',
  'Lab 5', TIMESTAMP(CURDATE()) + INTERVAL 2 DAY + INTERVAL 2 HOUR, 60, 'published'),
 (3, 3, 'Figma to Flutter Night',
  'Turn a Figma screen into a running Flutter app. Pizza at 7:30, building from 8.',
  'LT2', TIMESTAMP(CURDATE()) + INTERVAL 5 DAY + INTERVAL 11 HOUR + INTERVAL 30 MINUTE, 5, 'published'),
 (4, 2, 'Cloud Practitioner Study Jam',
  'Work through practice questions together before the exam voucher deadline.',
  'Library Discussion Room 2', TIMESTAMP(CURDATE()) + INTERVAL 9 DAY + INTERVAL 7 HOUR, 25, 'published'),
 (5, 1, 'Lino Print Night',
  'Carve and print your own lino block. Draft: venue still being confirmed.',
  'Art Room, Level 3', TIMESTAMP(CURDATE()) + INTERVAL 12 DAY + INTERVAL 11 HOUR, 20, 'draft');

-- 18 registrations for the resin workshop (students 5 to 22), 9 for the serverless API, 5 for Figma to Flutter (full)
INSERT INTO registrations (event_id, user_id, ticket_code)
WITH RECURSIVE n (i) AS (SELECT 5 UNION ALL SELECT i + 1 FROM n WHERE i < 22)
SELECT 1, i, CONCAT('K7Q', SUBSTRING('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (i DIV 31) + 1, 1), SUBSTRING('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (i MOD 31) + 1, 1), 'X42MD') FROM n;
INSERT INTO registrations (event_id, user_id, ticket_code)
WITH RECURSIVE n (i) AS (SELECT 6 UNION ALL SELECT i + 1 FROM n WHERE i < 14)
SELECT 2, i, CONCAT('PH8', SUBSTRING('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (i DIV 31) + 1, 1), SUBSTRING('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (i MOD 31) + 1, 1), 'TN3WA') FROM n;
INSERT INTO registrations (event_id, user_id, ticket_code)
WITH RECURSIVE n (i) AS (SELECT 23 UNION ALL SELECT i + 1 FROM n WHERE i < 27)
SELECT 3, i, CONCAT('W2Z', SUBSTRING('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (i DIV 31) + 1, 1), SUBSTRING('ABCDEFGHJKMNPQRSTUVWXYZ23456789', (i MOD 31) + 1, 1), 'D9VRE') FROM n;

INSERT INTO merch_items (id, club_id, name, price, sizes, open_until) VALUES
 (1, 1, 'SACC tote bag', 25.00, NULL, TIMESTAMP(CURDATE()) + INTERVAL 4 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE),
 (2, 2, 'Builder Group tee', 35.00, 'S,M,L,XL', TIMESTAMP(CURDATE()) + INTERVAL 10 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE);

-- Orders. Proof files for the six orders below are uploaded by scripts/seed.js.
INSERT INTO orders (id, item_id, user_id, size, quantity, total, status, created_at) VALUES
 (1042, 1, 5,  NULL, 1, 25.00, 'pending', UTC_TIMESTAMP() - INTERVAL 40 MINUTE),
 (1047, 1, 6,  NULL, 2, 50.00, 'pending', UTC_TIMESTAMP() - INTERVAL 56 MINUTE),
 (1051, 1, 7,  NULL, 1, 25.00, 'pending', UTC_TIMESTAMP() - INTERVAL 3 HOUR),
 (1053, 1, 8,  NULL, 1, 25.00, 'pending', UTC_TIMESTAMP() - INTERVAL 4 HOUR),
 (1058, 1, 9,  NULL, 3, 75.00, 'pending', UTC_TIMESTAMP() - INTERVAL 17 HOUR),
 (1060, 1, 10, NULL, 1, 25.00, 'pending', UTC_TIMESTAMP() - INTERVAL 20 HOUR);

-- Older orders: some awaiting payment, some approved, some collected.
INSERT INTO orders (item_id, user_id, quantity, total, status, collected_at, created_at)
WITH RECURSIVE n (i) AS (SELECT 11 UNION ALL SELECT i + 1 FROM n WHERE i < 30)
SELECT 1, i, 1, 25.00,
       IF(i < 15, 'pending', 'approved'),
       IF(i >= 22, UTC_TIMESTAMP() - INTERVAL 1 DAY, NULL),
       UTC_TIMESTAMP() - INTERVAL (i - 9) DAY
FROM n;

INSERT INTO orders (item_id, user_id, size, quantity, total, status, created_at) VALUES
 (2, 5, 'M', 1, 35.00, 'pending', UTC_TIMESTAMP() - INTERVAL 2 HOUR),
 (2, 7, 'L', 2, 70.00, 'pending', UTC_TIMESTAMP() - INTERVAL 1 DAY);
