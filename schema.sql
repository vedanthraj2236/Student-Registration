-- Run this entire script in your Supabase SQL Editor
-- Includes an auto-confirm trigger on auth.users so clicking "Register & Continue"
-- saves directly to the database and logs the student in immediately without email confirmation!

create table if not exists public.students (
    id uuid primary key references auth.users(id) on delete cascade,
    full_name text not null default '',
    email text not null default '',
    phone text not null default '',
    dob date,
    gender text default '',
    address text default '',
    course text not null default '',
    semester text default '1st Semester',
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

-- Enable Row Level Security
alter table public.students enable row level security;

-- Policies so authenticated students can read, insert, and update their own record
drop policy if exists "Students can read own profile" on public.students;
create policy "Students can read own profile"
on public.students
for select
using (auth.uid() = id);

drop policy if exists "Students can insert own profile" on public.students;
create policy "Students can insert own profile"
on public.students
for insert
with check (auth.uid() = id);

drop policy if exists "Students can update own profile" on public.students;
create policy "Students can update own profile"
on public.students
for update
using (auth.uid() = id)
with check (auth.uid() = id);

-- Trigger 1: Auto-confirm new users immediately upon signup (bypasses email confirmation requirement)
create or replace function public.auto_confirm_new_user()
returns trigger
language plpgsql
security definer
set search_path = auth, public
as $$
begin
    if new.email_confirmed_at is null then
        new.email_confirmed_at := now();
    end if;
    return new;
end;
$$;

drop trigger if exists on_auth_user_auto_confirm on auth.users;
create trigger on_auth_user_auto_confirm
before insert on auth.users
for each row execute procedure public.auto_confirm_new_user();

-- Trigger 2: Auto-insert full registration details into public.students upon signup
create or replace function public.handle_new_student()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    insert into public.students (
        id,
        full_name,
        email,
        phone,
        dob,
        gender,
        address,
        course,
        semester
    )
    values (
        new.id,
        coalesce(new.raw_user_meta_data->>'full_name', ''),
        coalesce(new.email, ''),
        coalesce(new.raw_user_meta_data->>'phone', ''),
        nullif(new.raw_user_meta_data->>'dob', '')::date,
        coalesce(new.raw_user_meta_data->>'gender', ''),
        coalesce(new.raw_user_meta_data->>'address', ''),
        coalesce(new.raw_user_meta_data->>'course', ''),
        coalesce(nullif(new.raw_user_meta_data->>'semester', ''), '1st Semester')
    )
    on conflict (id) do update set
        full_name = excluded.full_name,
        email = excluded.email,
        phone = excluded.phone,
        dob = excluded.dob,
        gender = excluded.gender,
        address = excluded.address,
        course = excluded.course,
        semester = excluded.semester,
        updated_at = now();
    return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute procedure public.handle_new_student();
