-- Demo data. Every demo account's password is: sunclub123
-- (scripts/seed.js replaces the platform admin's password with ADMIN_PASSWORD when it is set.)
-- Times are relative to now, so the demo always has upcoming events. 06:00 UTC = 2:00 pm in Malaysia.

INSERT INTO users (id, name, email, password_hash, role) VALUES
 (1, 'Platform Admin', 'admin@sunclub.test',              '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'platform_admin'),
 (2, 'Sunway Tech Club (STC)', 'stc@sunclub.test',                '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club'),
 (3, 'Sunway University Student Council (SUSC)', 'susc@sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club'),
 (4, 'John Tan',       'john@student.sunclub.test',       '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student');

INSERT INTO clubs (id, name, description, payment_info) VALUES
 (1, 'Sunway Tech Club (STC)',
  'Workshops, hackathons and talks for students who like building things with code.',
  'DuitNow to Sunway Tech Club, 012-345 6789'),
 (2, 'Sunway University Student Council (SUSC)',
  'The elected voice of Sunway students. Town halls, campus events and student welfare.',
  'DuitNow to Sunway University Student Council, 012-987 6543');

-- stc@ and susc@ are club accounts: each belongs to its club, appoints its admins and edits its profile.
UPDATE users SET club_id = 1 WHERE id = 2;
UPDATE users SET club_id = 2 WHERE id = 3;
INSERT INTO club_admins (user_id, club_id) VALUES (2, 1), (3, 2);

INSERT INTO memberships (user_id, club_id) VALUES (4, 1), (4, 2);

INSERT INTO events (id, club_id, title, description, venue, start_time, capacity, status) VALUES
 (1, 1, 'Intro to Docker Workshop',
  'Package your first app in a container and run it anywhere. Bring a laptop with Docker Desktop installed.',
  'Lab 5', TIMESTAMP(CURDATE()) + INTERVAL 1 DAY + INTERVAL 6 HOUR, 30, 'published'),
 (2, 2, 'Town Hall: Campus Life',
  'Tell the council what to fix next: study spaces, food options and shuttle times. Open to all students.',
  'Auditorium', TIMESTAMP(CURDATE()) + INTERVAL 2 DAY + INTERVAL 2 HOUR, 120, 'published'),
 (3, 1, 'Hackathon Kickoff Night',
  'Meet your team, hear the challenge and start building. Pizza at 7:30.',
  'LT2', TIMESTAMP(CURDATE()) + INTERVAL 5 DAY + INTERVAL 11 HOUR + INTERVAL 30 MINUTE, 60, 'published'),
 (4, 2, 'Charity Night Market',
  'Food and craft stalls run by student clubs. All proceeds go to the student welfare fund.',
  'Main Plaza', TIMESTAMP(CURDATE()) + INTERVAL 9 DAY + INTERVAL 10 HOUR, 300, 'published'),
 (5, 1, 'Git Basics Clinic',
  'Draft: date and room still being confirmed.',
  'Lab 3', TIMESTAMP(CURDATE()) + INTERVAL 12 DAY + INTERVAL 7 HOUR, 25, 'draft');

-- January 2027 events, on fixed dates (times in UTC; 06:00 UTC = 2:00 pm in Malaysia).
INSERT INTO events (id, club_id, title, description, venue, start_time, capacity, status) VALUES
 (6, 1, 'New Year Coding Challenge Kickoff',
  'Start the year with a four-week coding challenge. Solve one problem a week and climb the leaderboard. Prizes for the top three.',
  'LT2', '2027-01-08 11:00:00', 80, 'published'),
 (7, 2, 'Welcome Back Fair',
  'Meet the clubs, collect freebies and sign up for activities for the new semester. Open to all students.',
  'Main Plaza', '2027-01-11 02:00:00', 400, 'published'),
 (8, 1, 'Cloud Computing Crash Course: AWS Basics',
  'A hands-on introduction to EC2, S3 and RDS. Bring a laptop; AWS Academy accounts are provided.',
  'Lab 5', '2027-01-15 06:00:00', 40, 'published'),
 (9, 1, 'Python for Data Analysis',
  'Load, clean and chart a real data set with pandas. No prior Python experience needed.',
  'Lab 3', '2027-01-20 06:00:00', 35, 'published'),
 (10, 2, 'Lunar New Year Lantern Workshop',
  'Make your own paper lantern ahead of the Lunar New Year celebrations. Materials provided.',
  'Student Lounge', '2027-01-23 07:00:00', 50, 'published'),
 (11, 2, 'Student Welfare Forum',
  'Share feedback on mental health support, financial aid and campus safety with the council and university staff.',
  'Auditorium', '2027-01-27 08:00:00', 150, 'published');

INSERT INTO registrations (event_id, user_id, ticket_code) VALUES (1, 4, 'K7QX42MDPA');

INSERT INTO merch_items (id, club_id, name, price, sizes, open_until) VALUES
 (1, 1, 'STC hoodie', 55.00, 'S,M,L,XL', TIMESTAMP(CURDATE()) + INTERVAL 6 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE),
 (2, 2, 'SUSC tote bag', 25.00, NULL, TIMESTAMP(CURDATE()) + INTERVAL 4 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE);

-- The hoodie order gets a sample payment proof from scripts/seed.js, so STC has one order to review.
-- The tote bag order is still awaiting payment, so the student can try the upload.
INSERT INTO orders (item_id, user_id, size, quantity, total, status, created_at) VALUES
 (1, 4, 'M',  1, 55.00, 'pending', UTC_TIMESTAMP() - INTERVAL 2 HOUR),
 (2, 4, NULL, 1, 25.00, 'pending', UTC_TIMESTAMP() - INTERVAL 30 MINUTE);
