-- Program catalog (idempotent upsert). Runs on every db:setup / db:reset / db:empty,
-- because the bot needs it even on an empty database.
--
-- Sources (collected 2026-12-08):
--   Product Management, Backend Engineering, Generative AI: Airtribe's own program pages.
--   Data Analytics: Airtribe does not publish a Data Analytics page, so the curriculum
--   outline is modelled on the public Google Data Analytics Professional Certificate
--   (Coursera). Its price, dates and schedule are NOT copied: the bot says admissions
--   will share them.

INSERT INTO programs (name, title, url, source, as_of, summary, details) VALUES
(
  'Product Management',
  'AI-First Product Management',
  'https://www.airtribe.live/courses/product-management-launchpad',
  'airtribe.live program page',
  '2026-12-08',
  $$AI-First Product Management is a 16-week live cohort for people moving into product roles, from engineers, consultants, analysts and designers to ops, sales and support folks. Live sessions run on weekends (Sat and Sun, 11 AM-1 PM IST) and take about 10-12 hours a week. It covers core PM craft (strategy, user research, prioritisation, metrics, launches) plus AI skills for PMs (LLMs, RAG, vibe coding, agents), with 13 portfolio projects and interview prep. The fee is ₹1,75,000, with a special price of ₹1,44,999 for the next 15 seats and no-cost EMI.$$,
  $$Program: AI-First Product Management (certificate: "AI-First Product Management Launchpad"). Tagline: "Come as you are. Leave as an AI-first PM."
Who it's for: people from any background moving into product, e.g. software engineers, consultants, support/ops, marketers, QA engineers, product designers, business analysts, customer support and sales executives. Prerequisites: none listed.
Duration and time: 16 weeks; 10-12 hours a week.
Schedule (IST): core live sessions Saturday and Sunday 11:00 AM-1:00 PM; Q&A Saturday 5:00-6:30 PM. No weekday sessions listed.
Format: 40+ live hands-on sessions with mentors, weekly assignments, Q&A sessions, module projects with feedback, a capstone presented at Demo Day, and a community. Recordings, resources and the community stay available for 1 year from your start date.
Curriculum (14 modules in 4 phases):
- Phase 1, Craft: fundamentals of product management; product strategy and strategic thinking; problem discovery, market and user research; problem framing and prioritisation.
- Phase 2, Craft + AI: UX and design collaboration; effective communication as a PM; analytics and metrics; product launch and monetisation.
- Phase 3, Deep AI: Tech 101 for PMs; LLMs, RAG and AI foundations; vibe coding for PMs; agents in production.
- Electives (pick from two, 4 sessions each): system design for PMs; growth and business for PMs.
- Phase 4, interview prep across 8 rounds: AI interview, execution, product design, product improvement, strategy, analytical, guesstimate, behavioural.
Projects: 13 portfolio projects plus a capstone.
Tools: ChatGPT, Claude, Claude Code, n8n, Figma, Amplitude, Jira, Supabase, Postman, GitHub, Make, Lyzr, Vercel, OpenRouter.
Career support: resume, LinkedIn and portfolio reviews; unlimited mock interviews; hiring-partner referrals once you meet the eligibility criteria. Placement is assisted, not guaranteed. Outcomes shown on the page: highest package 48 LPA, median 22 LPA, highest hike 400%.
Certificate: yes, earned by completing the program requirements.
Fees: list price ₹1,75,000; special price ₹1,44,999 for the next 15 seats. No-cost EMI available.
Scholarships: 10 partial scholarships across four types: Merit Master (score above 70% on a quiz), Bridge the Gap (financial need), Elevate Her (women in tech), Future Shapers (students entering the industry).
Next cohort: starts 12 December; enrolment closes 11 December; limited seats. Dates and fees can change, so admissions confirms them.$$
),
(
  'Backend Engineering',
  'AI-First Software Engineering',
  'https://www.airtribe.live/courses/backend-engineering-launchpad',
  'airtribe.live program page',
  '2026-12-08',
  $$AI-First Software Engineering (our backend engineering program) is a 6-month live cohort for developers who want to build production backend systems with AI: frontend, QA, DevOps, mobile, data and support engineers, and CS students. You need experience in at least one programming language (JavaScript preferred). Live sessions run on weekends and take about 12-14 hours a week. It covers Java and Spring Boot APIs, databases, system design, building with LLMs, RAG and agents, and DSA, ending with a real deployment project. The fee is ₹1,75,000, with a special price of ₹1,49,999 for the next 15 seats and no-cost EMI.$$,
  $$Program: AI-First Software Engineering (certificate: "AI-First Software Engineering Launchpad"); this is Airtribe's backend engineering program. Tagline: "Come as you are. Leave as an AI-first engineer."
Who it's for: engineers from varied backgrounds, e.g. frontend, QA, backend, DevOps, mobile, data engineers, support engineers, full-stack developers and CS students.
Prerequisites: prior experience in at least one programming language, JavaScript preferred.
Duration and time: 6 months; 12-14 hours a week.
Schedule (IST): core live sessions Saturday and Sunday 11:00 AM-1:00 PM and Saturday and Sunday 5:00-7:00 PM. No weekday sessions listed.
Format: live hands-on sessions with mentors, doubt-solving, module assignments with feedback, a capstone (a complete backend application built end to end), and a community with online and offline meetups. Bonus Docker crash course.
Curriculum (40+ modules in 6 phases plus DSA):
- Phase 1, build backend systems: backend systems and the Java runtime; object-oriented Java; API development with Spring Boot; relational data with JPA; API contracts; testing Java services; authentication and application security; working with AI coding agents; concurrency and performance; taking a Java service live.
- Phase 2, design maintainable software: requirement clarification and domain modelling; object-oriented design; SOLID; design patterns; applied low-level design and machine coding; spec-driven engineering with AI agents.
- Phase 3, build AI capabilities: agentic software development; LLM application foundations; context engineering; reliable model integrations; retrieval-augmented generation (RAG); agents and tool use.
- Phase 4, engineer the data layer: data modelling for production; transactions and consistency; advanced SQL and query performance; scaling data systems; retrieval systems for AI.
- Phase 5, architect for scale: system design foundations; scaling web systems; data stores and distributed data; service architecture and real-time systems; reliability and failure recovery; architecting AI-integrated systems.
- Phase 6, deploy for a customer: discovery, scope and applied AI architecture; customer workflow build; deployment readiness; production deployment and handoff.
- DSA (in Java or Python): complexity, linear patterns, linked structures, recursion and backtracking, trees, BSTs and tries, heaps, greedy, bit manipulation, graphs; plus mock interviews and machine coding.
Tools: Java, Spring Boot, Node.js, Express, Python, Django, PostgreSQL, MongoDB, Redis, Kafka, Docker, AWS, Nginx; AI tools such as ChatGPT, Claude, Claude Code, Cursor, LangChain, Hugging Face, Pinecone, OpenRouter.
Mentors include engineers from MongoDB, Microsoft, Uber, Atlassian and LinkedIn.
Career support: resume and LinkedIn optimisation, 1:1 and unlimited mock interviews, job strategy and hiring-network referrals. Placement is not guaranteed. Outcomes shown on the page: highest package 48 LPA, median 24 LPA, highest hike 400%.
Certificate: yes, earned through projects, feedback and sustained attendance.
Fees: list price ₹1,75,000; special price ₹1,49,999 for the next 15 seats. No-cost EMI available.
Scholarships: 10 partial scholarships (Merit Master, Bridge the Gap, Elevate Her, Future Shapers).
Next cohort: starts 12 December; enrolment closes 13 December; limited seats. Dates and fees can change, so admissions confirms them.$$
),
(
  'Generative AI',
  'The GenAI Launchpad',
  'https://www.airtribe.live/courses/generative-ai-launchpad',
  'airtribe.live program page',
  '2026-12-08',
  $$The GenAI Launchpad is a 16-week live cohort where you learn to use AI at work or launch your own AI product: prompting, automating workflows, building agents and shipping an AI-powered product. It suits product, marketing, design and business folks and founders. The Builder track needs no coding (no-code tools); the Engineer track needs basic Python and APIs. Live sessions run on weekends (Sat and Sun, 10 AM-12 PM IST) and take about 10-12 hours a week. You get a certificate from EDC, IIT Delhi and Airtribe. The fee is ₹1,25,000 with no-cost EMI.$$,
  $$Program: The GenAI Launchpad (Generative AI Launchpad). Pitch: design prompts, connect AI to your data, automate workflows, build agents, and ship your own AI-powered product in 16 weeks; use it in your job or launch your own startup.
Who it's for: product management, marketing, design and business professionals, and founders. Two tracks: Builder (no prior coding or technical experience needed; uses no-code tools) and Engineer (basic Python and API knowledge; no prior AI/ML needed).
Duration and time: 16 weeks; 10-12 hours a week.
Schedule (IST): core live sessions Saturday and Sunday 10:00 AM-12:00 PM; Q&A Saturday 5:00-6:30 PM. No weekday sessions listed.
Format: live mentor-led cohort, weekly Q&A, hands-on projects with module assignments, a capstone, Demo Day, a sprint to find your first users, and 50+ city meetups.
Curriculum (15 modules in 4 phases, plus an elective):
- Phase 1, AI foundations: AI fluency and prompting; AI workflows and productivity; AI agents.
- Phase 2, automation mastery: workflow automation with n8n; AI agents for business; data analysis with AI.
- Phase 3, product building: tech for builders; AI product thinking and vibe coding; building AI-powered products; brand identity and AI-powered branding; GTM and growth.
- Phase 4: capstone build; adoption sprint; Demo Day.
- Elective after the capstone, "Automate end-to-end marketing": content, paid ads, social, lead generation, nurturing and measurement.
Tools: ChatGPT, Claude, Gemini, OpenRouter, n8n, Make, Vapi, Replit, Vercel, Supabase, Postman, Codex, Claude Code, Cursor, ElevenLabs, HeyGen and 30+ more. Bonus: ₹1,00,000+ worth of AI tools, credits and partner perks (access period varies by tool).
Certificate: from EDC, IIT Delhi (knowledge partner) and Airtribe.
Career support and placement: not listed for this program; admissions can explain what's included.
Fees: ₹1,25,000. No-cost EMI available.
Scholarships: 10 partial scholarships (Merit Master, Bridge the Gap, Elevate Her, Future Shapers).
Next cohort: starts 12 December; enrolment closes 13 December. 600+ learners already enrolled. Dates and fees can change, so admissions confirms them.$$
),
(
  'Data Analytics',
  'Data Analytics',
  NULL,
  'Curriculum outline modelled on the Google Data Analytics Professional Certificate (coursera.org); Airtribe does not publish a Data Analytics page. Fees, dates and schedule intentionally not copied.',
  '2026-12-08',
  $$Data Analytics takes you through the complete analysis workflow end to end: framing the right questions, preparing and cleaning data, analysing it with spreadsheets, SQL and Python or R, and presenting it with Tableau, ending with a portfolio case study and job-search preparation for data analyst roles. It starts from the foundations and builds up to programming and a capstone, so it suits people new to data as well as those with some exposure who want to formalise their skills; no degree is needed. Our admissions team shares the current fees, duration, schedule and next cohort dates.$$,
  $$Program: Data Analytics.
Who it's for: people new to data as well as those with some exposure who want to formalise their skills, e.g. aspiring and junior data analysts, and business, operations, finance and HR professionals who work with data. No degree or prior experience required. Level: it starts from the foundations (parts 1-3) and builds up to SQL, Python/R programming, Tableau and a portfolio capstone (parts 4-8). Someone already working as an analyst will find the early parts a refresher; the programming, visualisation and capstone parts add the most. Advanced topics (e.g. machine learning, big data, data engineering) are not part of the published outline.
Curriculum (9 parts):
1. Foundations: key data analytics concepts, analytical thinking, and the role of a data analyst.
2. Asking questions to make data-driven decisions: a problem-solving road map, structured thinking, basic spreadsheet tasks.
3. Preparing data for exploration: data collection decisions, biased vs unbiased data, databases, organising data.
4. Processing data from dirty to clean: data integrity, cleaning with SQL, verifying results.
5. Analysing data to answer questions: sorting, filtering, formatting, SQL queries that combine tables, spreadsheet calculations.
6. Sharing data through visualisation: Tableau, data-driven storytelling, effective presentations.
7. Programming for data analysis: Python basics (loops, control flow, data structures) and R with ggplot2 and R Markdown.
8. Capstone: a case study you can show employers in your portfolio, including using AI for data cleaning, formulas and visualisations.
9. Job search with AI: mapping your skills to roles, resume, interview practice.
Skills and tools: spreadsheets, SQL, Tableau, Python (pandas, NumPy), R (ggplot2, R Markdown), data cleaning, data validation, data storytelling, stakeholder communication, data ethics.
Roles it prepares you for: junior or associate data analyst, business intelligence analyst, operations analyst, finance analyst, HR/payroll analyst.
Not published yet: fees, EMI and scholarships, duration and weekly hours, live session schedule, next cohort dates, placement support details. Our admissions team shares these when they reach out.$$
)
ON CONFLICT (name) DO UPDATE SET
  title = EXCLUDED.title, url = EXCLUDED.url, source = EXCLUDED.source, as_of = EXCLUDED.as_of,
  summary = EXCLUDED.summary, details = EXCLUDED.details, updated_at = NOW();

-- Link program columns to the catalog (once; existing databases had CHECK lists instead).
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contacts_enrolled_program_fkey') THEN
    ALTER TABLE contacts ADD CONSTRAINT contacts_enrolled_program_fkey FOREIGN KEY (enrolled_program) REFERENCES programs(name);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'contacts_interested_program_fkey') THEN
    ALTER TABLE contacts ADD CONSTRAINT contacts_interested_program_fkey FOREIGN KEY (interested_program) REFERENCES programs(name);
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'leads_program_fkey') THEN
    ALTER TABLE leads ADD CONSTRAINT leads_program_fkey FOREIGN KEY (program) REFERENCES programs(name);
  END IF;
END $$;
