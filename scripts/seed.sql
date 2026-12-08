-- Seed contacts so the app can be tested on a fresh setup.

-- Enrolled learners (program + cohort) — use these for the ticket flow
INSERT INTO contacts (name, phone, email, type, enrolled_program, cohort) VALUES
  ('Priya Sharma', '+919876543210', 'priya.sharma@gmail.com', 'learner', 'Product Management',  'PM Cohort 12'),
  ('Rahul Verma',  '+919876543211', 'rahul.verma@gmail.com',  'learner', 'Data Analytics',      'DA Cohort 8'),
  ('Ananya Iyer',  '+919876543212', 'ananya.iyer@gmail.com',  'learner', 'Backend Engineering', 'BE Cohort 5')
ON CONFLICT (phone) DO NOTHING;

-- Past visitors who started but never finished signing up — use these for nudges.
-- Some already shared a few details, so the bot should only ask for what is missing.
INSERT INTO contacts (name, phone, type, interested_program, email, years_exp, occupation) VALUES
  ('Riya Patel',  '+919876543213', 'visitor', 'Data Analytics',      NULL,                     NULL, NULL),
  ('Karan Mehta', '+919876543214', 'visitor', 'Product Management',  'karan.mehta@gmail.com',  NULL, NULL),
  ('Sneha Joshi', '+919876543215', 'visitor', 'Backend Engineering', 'sneha.joshi@gmail.com',  2,    NULL),
  ('Amit Nair',   '+919876543216', 'visitor', NULL,                  NULL,                     NULL, NULL)
ON CONFLICT (phone) DO NOTHING;
