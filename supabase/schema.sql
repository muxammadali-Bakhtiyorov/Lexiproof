-- Essay Field Notes Database Schema for Supabase
-- Run this script in your Supabase SQL Editor

create table if not exists users (
  telegram_id bigint primary key,
  username text,
  first_name text,
  role text check (role in ('tutor', 'student')) default 'student',
  invite_code text unique,
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists tutor_students (
  id uuid default gen_random_uuid() primary key,
  tutor_id bigint references users(telegram_id) on delete cascade,
  student_id bigint references users(telegram_id) on delete cascade,
  joined_at timestamp with time zone default timezone('utc'::text, now()) not null,
  unique(tutor_id, student_id)
);

create table if not exists assignments (
  id uuid default gen_random_uuid() primary key,
  tutor_id bigint references users(telegram_id) on delete cascade,
  student_id bigint references users(telegram_id) on delete set null, -- null means assigned to all linked students
  title text not null,
  homework_type text check (homework_type in ('grammar_pdf', 'essay_task1_photo', 'essay_task2_prompt', 'essay_prompt', 'reading_pdf', 'chart_photo')) not null,
  verification_mode text check (verification_mode in ('quiz', 'retell', 'both')) not null,
  source_text_or_prompt text,
  generated_questions jsonb default '[]'::jsonb,
  status text check (status in ('active', 'completed')) default 'active',
  created_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists submissions (
  id uuid default gen_random_uuid() primary key,
  assignment_id uuid references assignments(id) on delete cascade,
  student_id bigint references users(telegram_id) on delete cascade,
  essay_text text,
  extracted_spot_checks jsonb default '[]'::jsonb,
  defense_answers jsonb default '[]'::jsonb,
  quiz_score integer default 0,
  voice_transcript text,
  ai_evaluation jsonb default '{}'::jsonb,
  readiness_score numeric(5,2) default 0,
  submitted_at timestamp with time zone default timezone('utc'::text, now()) not null
);

create table if not exists flashcards (
  id uuid default gen_random_uuid() primary key,
  student_id bigint references users(telegram_id) on delete cascade,
  assignment_id uuid references assignments(id) on delete set null,
  word_or_structure text not null,
  pos_or_grammar_tag text not null,
  category text check (category in ('Vocabulary', 'Structure')) default 'Vocabulary',
  definition text not null,
  context_sentence text not null,
  usage_note text default '',
  mastery_level integer default 0,
  next_review_at timestamp with time zone default timezone('utc'::text, now()) not null
);

-- Bot conversation state for multi-step /newhomework flow
create table if not exists bot_sessions (
  telegram_id bigint primary key,
  step text,
  draft_data jsonb default '{}'::jsonb,
  updated_at timestamp with time zone default timezone('utc'::text, now()) not null
);

alter table users enable row level security;
alter table tutor_students enable row level security;
alter table assignments enable row level security;
alter table submissions enable row level security;
alter table flashcards enable row level security;
alter table bot_sessions enable row level security;

create policy "Allow all operations for service role" on users for all using (true) with check (true);
create policy "Allow all operations for service role" on tutor_students for all using (true) with check (true);
create policy "Allow all operations for service role" on assignments for all using (true) with check (true);
create policy "Allow all operations for service role" on submissions for all using (true) with check (true);
create policy "Allow all operations for service role" on flashcards for all using (true) with check (true);
create policy "Allow all operations for service role" on bot_sessions for all using (true) with check (true);
