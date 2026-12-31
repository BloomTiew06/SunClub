-- Demo data. Every demo account's password is: sunclub123
-- (scripts/seed.js replaces the platform admin's password with ADMIN_PASSWORD when it is set.)
-- Times are relative to now, so the demo always has upcoming events. 06:00 UTC = 2:00 pm in Malaysia.

INSERT INTO users (id, name, email, password_hash, role) VALUES
 (1, 'Platform Admin', 'admin@sunclub.test',              '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'platform_admin'),
 (2, 'Sunway Tech Club (STC)', 'stc@sunclub.test',                '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club'),
 (3, 'Sunway University Student Council (SUSC)', 'susc@sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club'),
 (4, 'John Tan', 'john@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (5, 'Nur Aisyah Rahman', 'aisyah@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (6, 'Daniel Lim', 'daniel@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (7, 'Priya Nair', 'priya@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (8, 'Muhammad Haziq', 'haziq@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (9, 'Chloe Wong', 'chloe@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (10, 'Arjun Menon', 'arjun@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (11, 'Ong Mei Ling', 'meiling@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (12, 'Farah Idris', 'farah@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (13, 'Ethan Goh', 'ethan@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (14, 'Hana Yusof', 'hana@student.sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'student'),
 (15, 'Sunway Photography Society (SPS)', 'sps@sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club'),
 (16, 'Sunway Music Club (SMC)', 'smc@sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club'),
 (17, 'Sunway Esports Club (SEC)', 'sec@sunclub.test', '$2b$10$BEjT.kpGmBW9KA7e3gsOhe4a.hM65UJMAcnZZBQ054.3YJrxLF.Cy', 'club');

INSERT INTO clubs (id, name, description, payment_info) VALUES
 (1, 'Sunway Tech Club (STC)',
  'Workshops, hackathons and talks for students who like building things with code.',
  'DuitNow to Sunway Tech Club, 012-345 6789'),
 (2, 'Sunway University Student Council (SUSC)',
  'The elected voice of Sunway students. Town halls, campus events and student welfare.',
  'DuitNow to Sunway University Student Council, 012-987 6543'),
 (3, 'Sunway Photography Society (SPS)',
  'Photo walks, editing workshops and an exhibition every semester. Any camera is welcome, including a phone.',
  'DuitNow to Sunway Photography Society, 012-456 7788'),
 (4, 'Sunway Music Club (SMC)',
  'Open mics, jam sessions and the annual campus concert. Singers, players and listeners all welcome.',
  'DuitNow to Sunway Music Club, 012-334 5566'),
 (5, 'Sunway Esports Club (SEC)',
  'Campus tournaments, casting workshops and weekly practice for the university teams.',
  'DuitNow to Sunway Esports Club, 012-778 9900');

-- stc@ and susc@ are club accounts: each belongs to its club, appoints its admins and edits its profile.
UPDATE users SET club_id = 1 WHERE id = 2;
UPDATE users SET club_id = 2 WHERE id = 3;
UPDATE users SET club_id = 3 WHERE id = 15;
UPDATE users SET club_id = 4 WHERE id = 16;
UPDATE users SET club_id = 5 WHERE id = 17;

-- Club accounts, then appointed admins: Aisyah manages STC and SUSC, Haziq manages SMC and SEC,
-- Daniel helps run STC and Priya helps run SPS. John is a plain student.
INSERT INTO club_admins (user_id, club_id) VALUES
 (2, 1), (3, 2), (15, 3), (16, 4), (17, 5),
 (5, 1), (5, 2), (6, 1), (7, 3), (8, 4), (8, 5);

INSERT INTO memberships (user_id, club_id) VALUES
 (4, 1), (4, 2), (4, 4),
 (5, 1), (5, 2), (6, 1), (6, 5), (7, 3), (7, 1), (8, 4), (8, 5),
 (9, 1), (9, 4), (10, 1), (10, 5), (11, 3), (11, 4), (12, 2), (12, 3),
 (13, 5), (13, 1), (14, 3), (14, 4);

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

-- Events around 5 January 2027, from all five clubs.
INSERT INTO events (id, club_id, title, description, venue, start_time, capacity, status) VALUES
 (12, 2, 'New Year Community Clean-Up',
  'Start the year by giving back. Gloves, bags and breakfast provided. Meet at the main entrance.',
  'Main Entrance', '2027-01-02 01:00:00', 60, 'published'),
 (13, 4, 'Open Mic Night',
  'Sing, play or read poetry for five minutes on stage, or just come and listen. Sign-ups at the door.',
  'Student Lounge', '2027-01-03 12:00:00', 70, 'published'),
 (14, 3, 'Golden Hour Photo Walk',
  'A relaxed walk around campus and the lake at sunset. Learn how to shoot in warm, low light.',
  'Library Steps', '2027-01-04 10:00:00', 25, 'published'),
 (15, 5, 'LAN Party',
  'Cancelled: the gaming room is closed for renovation. A new date will be announced.',
  'Gaming Room, Level 2', '2027-01-04 10:00:00', 40, 'cancelled'),
 (16, 1, 'Build Your First Website with HTML and CSS',
  'Write and publish a personal web page in two hours. Bring a laptop; no coding experience needed.',
  'Lab 4', '2027-01-05 06:00:00', 40, 'published'),
 (17, 5, 'Valorant Campus Cup: Group Stage',
  'Eight teams of four battle for a place in the finals. Spectators welcome; the match is also streamed.',
  'Gaming Room, Level 2', '2027-01-05 11:00:00', 32, 'published'),
 (18, 2, 'Club Leaders Briefing',
  'Semester planning for club presidents and treasurers: room bookings, funding and event approvals.',
  'Meeting Room 3', '2027-01-05 08:00:00', 30, 'published'),
 (19, 3, 'Smartphone Photography Basics',
  'Composition, light and editing with the phone already in your pocket. Bring a charged phone.',
  'LT3', '2027-01-06 07:00:00', 50, 'published'),
 (20, 4, 'Acoustic Jam Session',
  'A small, unplugged session in the music room. Guitars and a cajon are available to borrow.',
  'Music Room', '2027-01-06 11:30:00', 8, 'published'),
 (21, 1, 'Resume and LinkedIn Clinic for Tech Students',
  'Get one-to-one feedback on your resume and LinkedIn profile from final-year students and alumni.',
  'Career Centre', '2027-01-07 06:00:00', 30, 'published'),
 (22, 5, 'Esports Casting Workshop',
  'Learn to commentate live matches: preparing notes, keeping the energy up and working with a co-caster.',
  'Gaming Room, Level 2', '2027-01-07 09:00:00', 15, 'published'),
 (23, 2, 'Futsal Friendly Match',
  'Mixed teams, all skill levels. Bring sports shoes and water; bibs are provided.',
  'Sports Complex', '2027-01-09 08:00:00', 40, 'published'),
 (24, 1, 'Year-End Tech Talk: What Is New in Cloud',
  'Highlights of the year in cloud computing, followed by a Q&A with industry speakers.',
  'LT1', TIMESTAMP(CURDATE()) - INTERVAL 3 DAY + INTERVAL 10 HOUR, 100, 'published'),
 (25, 3, 'Photo Exhibition Setup',
  'Draft: volunteers needed to print, frame and hang the semester exhibition.',
  'Gallery Space', '2027-01-12 06:00:00', 20, 'draft');

-- Registrations. The Acoustic Jam Session (8 seats) is full. The past tech talk has check-ins.
INSERT INTO registrations (event_id, user_id, ticket_code) VALUES
 (1, 4, 'K7QX42MDPA'),
 (1, 5, '2KP8SAKFU6'),
 (1, 6, '3EAFD7AH9M'),
 (1, 9, '3ZBVYW3B52'),
 (16, 4, '4Y48AXB4C3'),
 (16, 7, '62MKGYHYEN'),
 (16, 9, '733AEDGW68'),
 (16, 10, '75J84TP67A'),
 (16, 11, '7JW6QFJS4P'),
 (16, 13, '7YZU35FRP3'),
 (17, 8, '8C2BW39955'),
 (17, 10, '8KEUHK67S9'),
 (17, 13, '8PKDM3QJA7'),
 (17, 6, 'AVP4TXB2ZP'),
 (20, 4, 'BGC33NV78T'),
 (20, 5, 'BM8FSRFNWN'),
 (20, 7, 'BMWHEYT58M'),
 (20, 9, 'BN4YEAZJZC'),
 (20, 11, 'C3MS9XJZAE'),
 (20, 12, 'CDDGFTWEXM'),
 (20, 13, 'CKHY4FV8XM'),
 (20, 14, 'EDX6VBDVU7'),
 (19, 7, 'EF8SMDKGZU'),
 (19, 11, 'EQEFBGDBWK'),
 (19, 12, 'FHPDYHWEEX'),
 (19, 14, 'FKAWTJWWUT'),
 (13, 4, 'FY6JE78THZ'),
 (13, 9, 'H3G4JH9JUX'),
 (13, 12, 'HF8QHFG9JP'),
 (13, 14, 'HF9ST23S6X'),
 (13, 5, 'HGN5CJ32S6'),
 (12, 5, 'JE22HBQ4JK'),
 (12, 6, 'JVAZ4T8RTP'),
 (12, 12, 'JVJZ85X8GR'),
 (21, 10, 'K9THY9XAVT'),
 (21, 13, 'KJCNHYYMQD'),
 (14, 7, 'N4HRGPDVU2'),
 (14, 11, 'PN3WC9DBFA'),
 (7, 4, 'PSAUAUMD54'),
 (7, 5, 'PVHHRFKTJ8'),
 (7, 6, 'QF8TBFV7NA'),
 (7, 7, 'QMX3M2MQPB'),
 (7, 8, 'QZN65V4KJU'),
 (7, 9, 'S9AGEBBW4A'),
 (7, 10, 'SD4FNE3FNQ');

INSERT INTO registrations (event_id, user_id, ticket_code, checked_in_at) VALUES
 (24, 4, 'SM2EDYD2FN', TIMESTAMP(CURDATE()) - INTERVAL 3 DAY + INTERVAL 10 HOUR - INTERVAL 5 MINUTE),
 (24, 5, 'TFZJSNDJYH', TIMESTAMP(CURDATE()) - INTERVAL 3 DAY + INTERVAL 10 HOUR - INTERVAL 5 MINUTE),
 (24, 6, 'TGT8P8HW9C', TIMESTAMP(CURDATE()) - INTERVAL 3 DAY + INTERVAL 10 HOUR - INTERVAL 5 MINUTE),
 (24, 7, 'TPZEKNSV2X', NULL),
 (24, 9, 'TVHVJ5GBUS', TIMESTAMP(CURDATE()) - INTERVAL 3 DAY + INTERVAL 10 HOUR - INTERVAL 5 MINUTE),
 (24, 10, 'TWQXR4NM7Q', NULL);

INSERT INTO merch_items (id, club_id, name, price, sizes, open_until) VALUES
 (1, 1, 'STC hoodie', 55.00, 'S,M,L,XL', TIMESTAMP(CURDATE()) + INTERVAL 6 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE),
 (2, 2, 'SUSC tote bag', 25.00, NULL, TIMESTAMP(CURDATE()) + INTERVAL 4 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE),
 (3, 3, 'SPS camera strap', 18.00, NULL, TIMESTAMP(CURDATE()) + INTERVAL 10 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE),
 (4, 4, 'SMC band tee', 35.00, 'S,M,L', '2027-01-10 15:59:00'),
 (5, 5, 'SEC team jersey', 79.00, 'S,M,L,XL,XXL', '2027-01-20 15:59:00'),
 (6, 1, 'STC sticker pack', 10.00, NULL, TIMESTAMP(CURDATE()) + INTERVAL 8 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE),
 (7, 2, 'SUSC water bottle', 30.00, NULL, TIMESTAMP(CURDATE()) - INTERVAL 2 DAY + INTERVAL 15 HOUR + INTERVAL 59 MINUTE);

-- Orders in every state. payment_proof_key 'seed:proof' marks orders that get a sample receipt:
-- scripts/seed.js uploads one to S3 for each (or clears the marker when S3 is not reachable).
-- John's tote bag and sticker pack orders are still awaiting payment, so he can try the upload.
INSERT INTO orders (item_id, user_id, size, quantity, total, payment_proof_key, status, reject_reason, collected_at, created_at) VALUES
 (1, 4,  'M',  1,  55.00, 'seed:proof', 'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 2 HOUR),
 (2, 4,  NULL, 1,  25.00, NULL,         'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 30 MINUTE),
 (1, 5,  'L',  1,  55.00, 'seed:proof', 'approved', NULL, NULL, UTC_TIMESTAMP() - INTERVAL 3 DAY),
 (1, 6,  'S',  2, 110.00, 'seed:proof', 'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 5 HOUR),
 (1, 9,  'XL', 1,  55.00, 'seed:proof', 'rejected', 'The transfer amount does not match the order total. Please pay RM 55 and upload the new receipt.', NULL, UTC_TIMESTAMP() - INTERVAL 2 DAY),
 (6, 10, NULL, 3,  30.00, 'seed:proof', 'approved', NULL, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() - INTERVAL 4 DAY),
 (6, 4,  NULL, 1,  10.00, NULL,         'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 10 MINUTE),
 (3, 7,  NULL, 2,  36.00, 'seed:proof', 'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 1 HOUR),
 (4, 9,  'M',  1,  35.00, 'seed:proof', 'approved', NULL, NULL, UTC_TIMESTAMP() - INTERVAL 1 DAY),
 (4, 11, 'S',  1,  35.00, NULL,         'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 6 HOUR),
 (5, 8,  'L',  1,  79.00, 'seed:proof', 'approved', NULL, NULL, UTC_TIMESTAMP() - INTERVAL 2 DAY),
 (5, 13, 'XL', 1,  79.00, 'seed:proof', 'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 3 HOUR),
 (7, 5,  NULL, 1,  30.00, 'seed:proof', 'approved', NULL, UTC_TIMESTAMP() - INTERVAL 1 DAY, UTC_TIMESTAMP() - INTERVAL 6 DAY),
 (7, 12, NULL, 2,  60.00, 'seed:proof', 'approved', NULL, NULL, UTC_TIMESTAMP() - INTERVAL 5 DAY),
 (2, 14, NULL, 1,  25.00, 'seed:proof', 'pending',  NULL, NULL, UTC_TIMESTAMP() - INTERVAL 40 MINUTE);
