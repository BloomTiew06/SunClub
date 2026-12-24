-- Added: club accounts. A club account (role 'club') is the club's own login, such as stc@sunclub.test.
-- It belongs to exactly one club, is always on that club's committee, and is the account that
-- appoints or removes the club's other committee members.
-- One change per statement, so a run that was interrupted part-way can be repeated safely.
ALTER TABLE users MODIFY role ENUM('student','club','platform_admin') NOT NULL DEFAULT 'student';
ALTER TABLE users ADD COLUMN club_id INT UNSIGNED NULL AFTER role;
ALTER TABLE users ADD CONSTRAINT fk_users_club FOREIGN KEY (club_id) REFERENCES clubs(id) ON DELETE SET NULL;
ALTER TABLE users ADD CONSTRAINT uq_users_club UNIQUE (club_id);
