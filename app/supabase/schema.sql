-- =====================================================================
-- Paragon Attendance - database setup
-- Run this whole file once in Supabase: Dashboard > SQL Editor > New query > Run.
-- It is safe to run again later (for upgrades): it never deletes data.
--
-- Security model
--   * All tables live in the private schema "app", which the website cannot
--     read or write directly.
--   * The website can only call the functions in "public" below. Every
--     function checks the login token, so a teacher only ever reaches the
--     students and attendance of their own class.
--   * Passwords are stored as bcrypt hashes, never as plain text.
--   * Face data is a list of 128 numbers per photo. Photos are never stored.
-- =====================================================================

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
revoke all on schema app from public;

-- ---------------------------------------------------------------- tables
create table if not exists app.settings (
  key   text primary key,
  value text not null
);

create table if not exists app.classes (
  id            bigint generated always as identity primary key,
  name          text not null unique,
  password_hash text not null,
  sort          int  not null default 0,
  created_at    timestamptz not null default now()
);

create table if not exists app.students (
  id         bigint generated always as identity primary key,
  class_id   bigint not null references app.classes(id) on delete cascade,
  roll       text not null,
  name       text not null,
  created_at timestamptz not null default now(),
  unique (class_id, roll)
);

create table if not exists app.faces (
  id         bigint generated always as identity primary key,
  student_id bigint not null references app.students(id) on delete cascade,
  descriptor real[] not null check (array_length(descriptor, 1) = 128),
  consent_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists faces_student_idx on app.faces(student_id);

create table if not exists app.attendance_days (
  id       bigint generated always as identity primary key,
  class_id bigint not null references app.classes(id) on delete cascade,
  day      date not null,
  saved_at timestamptz not null default now(),
  saved_by text not null,
  unique (class_id, day)
);

create table if not exists app.attendance_marks (
  day_id     bigint not null references app.attendance_days(id) on delete cascade,
  student_id bigint not null references app.students(id) on delete cascade,
  status     char(1) not null check (status in ('P', 'A')),
  method     text not null default 'manual' check (method in ('face', 'manual')),
  marked_at  timestamptz not null default now(),
  primary key (day_id, student_id)
);
create index if not exists marks_student_idx on app.attendance_marks(student_id);

create table if not exists app.sessions (
  token      uuid primary key default gen_random_uuid(),
  class_id   bigint references app.classes(id) on delete cascade,
  is_admin   boolean not null default false,
  expires_at timestamptz not null
);

create table if not exists app.login_fails (
  id  bigint generated always as identity primary key,
  who text not null,
  at  timestamptz not null default now()
);
create index if not exists login_fails_idx on app.login_fails(who, at);

-- Row Level Security on, with no policies: nobody can touch the tables through
-- the API. Only the functions below (owned by the table owner) can.
alter table app.settings         enable row level security;
alter table app.classes          enable row level security;
alter table app.students         enable row level security;
alter table app.faces            enable row level security;
alter table app.attendance_days  enable row level security;
alter table app.attendance_marks enable row level security;
alter table app.sessions         enable row level security;
alter table app.login_fails      enable row level security;

-- ------------------------------------------------------ internal helpers
create or replace function app.today() returns date
language sql stable set search_path = app, pg_temp as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

create or replace function app.session(p_token uuid) returns app.sessions
language plpgsql security definer set search_path = app, pg_temp as $$
declare s app.sessions;
begin
  select * into s from app.sessions where token = p_token and expires_at > now();
  if not found then
    raise exception 'SESSION_EXPIRED: Your login has expired. Please log in again.';
  end if;
  return s;
end $$;

-- Session that may work with this class (its teacher, or the admin).
create or replace function app.for_class(p_token uuid, p_class_id bigint) returns app.sessions
language plpgsql security definer set search_path = app, pg_temp as $$
declare s app.sessions;
begin
  s := app.session(p_token);
  if not s.is_admin and s.class_id is distinct from p_class_id then
    raise exception 'You can only open your own class.';
  end if;
  return s;
end $$;

create or replace function app.for_student(p_token uuid, p_student_id bigint) returns bigint
language plpgsql security definer set search_path = app, pg_temp as $$
declare c bigint;
begin
  select class_id into c from app.students where id = p_student_id;
  if not found then raise exception 'This student no longer exists. Reload the page.'; end if;
  perform app.for_class(p_token, c);
  return c;
end $$;

create or replace function app.admin(p_token uuid) returns app.sessions
language plpgsql security definer set search_path = app, pg_temp as $$
declare s app.sessions;
begin
  s := app.session(p_token);
  if not s.is_admin then raise exception 'Only the school admin can do this.'; end if;
  return s;
end $$;

create or replace function app.too_many_fails(p_who text) returns boolean
language sql security definer set search_path = app, pg_temp as $$
  select count(*) >= 10 from app.login_fails
  where who = p_who and at > now() - interval '15 minutes'
$$;

create or replace function app.new_session(p_class_id bigint, p_admin boolean) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare t uuid; n text;
begin
  delete from app.sessions where expires_at < now();
  delete from app.login_fails where at < now() - interval '1 day';
  insert into app.sessions(class_id, is_admin, expires_at)
    values (p_class_id, p_admin, now() + interval '12 hours') returning token into t;
  select name into n from app.classes where id = p_class_id;
  return jsonb_build_object('token', t, 'role', case when p_admin then 'admin' else 'teacher' end,
                            'class_id', p_class_id, 'class_name', n);
end $$;

-- ------------------------------------------------------------ public API
-- Classes for the login dropdown (names only).
create or replace function public.list_classes() returns jsonb
language sql stable security definer set search_path = app, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name) order by sort, name), '[]'::jsonb)
  from app.classes
$$;

-- Teacher login: class from the dropdown + class password (not case sensitive).
create or replace function public.login_class(p_class_id bigint, p_password text) returns jsonb
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
declare c app.classes; who text := 'class:' || p_class_id;
begin
  if app.too_many_fails(who) then
    raise exception 'Too many wrong passwords. Wait 15 minutes and try again.';
  end if;
  select * into c from app.classes where id = p_class_id;
  if not found then raise exception 'This class no longer exists. Reload the page.'; end if;
  if c.password_hash <> extensions.crypt(upper(trim(coalesce(p_password, ''))), c.password_hash) then
    insert into app.login_fails(who) values (who);
    -- returned, not raised, so the failed attempt above is kept for the lockout
    return jsonb_build_object('error', 'Wrong password for ' || c.name || '.');
  end if;
  return app.new_session(c.id, false);
end $$;

-- School admin login (case sensitive).
create or replace function public.login_admin(p_password text) returns jsonb
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
declare h text;
begin
  if app.too_many_fails('admin') then
    raise exception 'Too many wrong passwords. Wait 15 minutes and try again.';
  end if;
  select value into h from app.settings where key = 'admin_password_hash';
  if h is null or h <> extensions.crypt(coalesce(p_password, ''), h) then
    insert into app.login_fails(who) values ('admin');
    return jsonb_build_object('error', 'Wrong admin password.');
  end if;
  return app.new_session(null, true);
end $$;

create or replace function public.whoami(p_token uuid) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare s app.sessions; n text;
begin
  s := app.session(p_token);
  select name into n from app.classes where id = s.class_id;
  return jsonb_build_object('token', s.token, 'role', case when s.is_admin then 'admin' else 'teacher' end,
                            'class_id', s.class_id, 'class_name', n);
end $$;

create or replace function public.logout(p_token uuid) returns void
language sql security definer set search_path = app, pg_temp as $$
  delete from app.sessions where token = p_token
$$;

-- One class with its students and their face fingerprints.
create or replace function public.get_class(p_token uuid, p_class_id bigint) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare r jsonb;
begin
  perform app.for_class(p_token, p_class_id);
  select jsonb_build_object(
    'id', c.id, 'name', c.name, 'today', app.today(),
    'students', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', s.id, 'roll', s.roll, 'name', s.name,
        'faces', coalesce((select jsonb_agg(to_jsonb(f.descriptor) order by f.id)
                           from app.faces f where f.student_id = s.id), '[]'::jsonb))
        order by (case when s.roll ~ '^[0-9]+(\.[0-9]+)?$' then s.roll::numeric end) nulls last, s.roll, s.id)
      from app.students s where s.class_id = c.id), '[]'::jsonb))
  into r from app.classes c where c.id = p_class_id;
  if r is null then raise exception 'This class no longer exists.'; end if;
  return r;
end $$;

-- Attendance of one class on one day.
create or replace function public.get_day(p_token uuid, p_class_id bigint, p_day date) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare s app.sessions; d app.attendance_days;
begin
  s := app.for_class(p_token, p_class_id);
  select * into d from app.attendance_days where class_id = p_class_id and day = p_day;
  return jsonb_build_object(
    'day', p_day, 'today', app.today(),
    'saved_at', d.saved_at, 'saved_by', d.saved_by,
    'can_edit', s.is_admin or p_day = app.today(),
    'marks', coalesce((select jsonb_object_agg(m.student_id::text,
                 jsonb_build_object('status', m.status, 'method', m.method, 'marked_at', m.marked_at))
               from app.attendance_marks m where m.day_id = d.id), '{}'::jsonb));
end $$;

-- Save (or re-save) a day. p_marks = [{student_id, status 'P'|'A', method 'face'|'manual', marked_at}]
create or replace function public.save_day(p_token uuid, p_class_id bigint, p_day date, p_marks jsonb) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare s app.sessions; d bigint;
begin
  s := app.for_class(p_token, p_class_id);
  if not s.is_admin and p_day <> app.today() then
    raise exception 'Teachers can only save today''s attendance. Ask the school admin to change an older day.';
  end if;
  if p_day > app.today() then raise exception 'You cannot save attendance for a future date.'; end if;
  if jsonb_typeof(p_marks) <> 'array' or jsonb_array_length(p_marks) = 0 then
    raise exception 'There is no attendance to save.';
  end if;
  if exists (select 1 from jsonb_array_elements(p_marks) m
             where not exists (select 1 from app.students st
                               where st.id = (m->>'student_id')::bigint and st.class_id = p_class_id)
                or coalesce(m->>'status', '') not in ('P', 'A')) then
    raise exception 'The student list has changed. Reload the page and try again.';
  end if;
  insert into app.attendance_days(class_id, day, saved_at, saved_by)
    values (p_class_id, p_day, now(), case when s.is_admin then 'admin' else 'teacher' end)
    on conflict (class_id, day) do update set saved_at = now(), saved_by = excluded.saved_by
    returning id into d;
  delete from app.attendance_marks where day_id = d;
  insert into app.attendance_marks(day_id, student_id, status, method, marked_at)
    select distinct on ((m->>'student_id')::bigint)
           d, (m->>'student_id')::bigint, m->>'status',
           case when m->>'method' = 'face' then 'face' else 'manual' end,
           coalesce((m->>'marked_at')::timestamptz, now())
    from jsonb_array_elements(p_marks) m;
  return public.get_day(p_token, p_class_id, p_day);
end $$;

-- All saved days in a date range, for reports.
create or replace function public.get_report(p_token uuid, p_class_id bigint, p_from date, p_to date) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform app.for_class(p_token, p_class_id);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'day', d.day, 'saved_at', d.saved_at,
      'marks', coalesce((select jsonb_object_agg(m.student_id::text, m.status)
                         from app.attendance_marks m where m.day_id = d.id), '{}'::jsonb))
      order by d.day)
    from app.attendance_days d
    where d.class_id = p_class_id and d.day between p_from and p_to), '[]'::jsonb);
end $$;

-- Add (p_id null) or edit a student.
create or replace function public.save_student(p_token uuid, p_class_id bigint, p_id bigint, p_roll text, p_name text) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
declare r app.students;
begin
  perform app.for_class(p_token, p_class_id);
  p_roll := trim(coalesce(p_roll, '')); p_name := trim(coalesce(p_name, ''));
  if p_roll = '' then raise exception 'Enter the roll number.'; end if;
  if p_name = '' then raise exception 'Enter the student name.'; end if;
  begin
    if p_id is null then
      insert into app.students(class_id, roll, name) values (p_class_id, p_roll, p_name) returning * into r;
    else
      update app.students set roll = p_roll, name = p_name
        where id = p_id and class_id = p_class_id returning * into r;
      if not found then raise exception 'This student no longer exists. Reload the page.'; end if;
    end if;
  exception when unique_violation then
    raise exception 'Roll number % is already used in this class.', p_roll;
  end;
  return jsonb_build_object('id', r.id, 'roll', r.roll, 'name', r.name);
end $$;

create or replace function public.delete_student(p_token uuid, p_student_id bigint) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform app.for_student(p_token, p_student_id);
  delete from app.students where id = p_student_id;
end $$;

-- Bulk add/update by roll number. p_rows = [{roll, name}]
create or replace function public.import_students(p_token uuid, p_class_id bigint, p_rows jsonb) returns int
language plpgsql security definer set search_path = app, pg_temp as $$
declare n int;
begin
  perform app.for_class(p_token, p_class_id);
  with rows as (
    select distinct on (trim(x->>'roll')) trim(x->>'roll') as roll, trim(x->>'name') as name
    from jsonb_array_elements(p_rows) x
    where coalesce(trim(x->>'roll'), '') <> '' and coalesce(trim(x->>'name'), '') <> ''
  ), up as (
    insert into app.students(class_id, roll, name) select p_class_id, roll, name from rows
    on conflict (class_id, roll) do update set name = excluded.name
    returning 1
  ) select count(*) into n from up;
  return n;
end $$;

-- Store one face fingerprint (128 numbers). Keeps the newest 5 per student.
create or replace function public.add_face(p_token uuid, p_student_id bigint, p_descriptor jsonb) returns int
language plpgsql security definer set search_path = app, pg_temp as $$
declare n int;
begin
  perform app.for_student(p_token, p_student_id);
  if jsonb_typeof(p_descriptor) <> 'array' or jsonb_array_length(p_descriptor) <> 128 then
    raise exception 'Face data is not valid. Try the photo again.';
  end if;
  insert into app.faces(student_id, descriptor)
    values (p_student_id, array(select (v)::real from jsonb_array_elements_text(p_descriptor) v));
  delete from app.faces where student_id = p_student_id and id not in
    (select id from app.faces where student_id = p_student_id order by id desc limit 5);
  select count(*) into n from app.faces where student_id = p_student_id;
  return n;
end $$;

create or replace function public.delete_faces(p_token uuid, p_student_id bigint) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform app.for_student(p_token, p_student_id);
  delete from app.faces where student_id = p_student_id;
end $$;

-- ---------------------------------------------------------- admin only
create or replace function public.admin_overview(p_token uuid) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform app.admin(p_token);
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', c.id, 'name', c.name,
      'students', (select count(*) from app.students s where s.class_id = c.id),
      'with_face', (select count(distinct f.student_id) from app.faces f join app.students s on s.id = f.student_id where s.class_id = c.id),
      'saved_at', d.saved_at,
      'present', (select count(*) from app.attendance_marks m where m.day_id = d.id and m.status = 'P'),
      'absent', (select count(*) from app.attendance_marks m where m.day_id = d.id and m.status = 'A'))
      order by c.sort, c.name)
    from app.classes c
    left join app.attendance_days d on d.class_id = c.id and d.day = app.today()), '[]'::jsonb);
end $$;

-- Add (p_id null) or rename a class / change its password (blank = keep).
create or replace function public.admin_save_class(p_token uuid, p_id bigint, p_name text, p_password text) returns jsonb
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
declare r app.classes; pw text := upper(trim(coalesce(p_password, '')));
begin
  perform app.admin(p_token);
  p_name := trim(coalesce(p_name, ''));
  if p_name = '' then raise exception 'Enter the class name.'; end if;
  if pw <> '' and length(pw) < 4 then raise exception 'The password needs at least 4 characters.'; end if;
  begin
    if p_id is null then
      if pw = '' then raise exception 'Enter a password for the new class.'; end if;
      insert into app.classes(name, password_hash, sort)
        values (p_name, extensions.crypt(pw, extensions.gen_salt('bf')),
                coalesce((select max(sort) + 1 from app.classes), 1))
        returning * into r;
    else
      update app.classes set name = p_name,
        password_hash = case when pw = '' then password_hash else extensions.crypt(pw, extensions.gen_salt('bf')) end
        where id = p_id returning * into r;
      if not found then raise exception 'This class no longer exists.'; end if;
      if pw <> '' then delete from app.sessions where class_id = p_id; end if;
    end if;
  exception when unique_violation then
    raise exception 'A class named % already exists.', p_name;
  end;
  return jsonb_build_object('id', r.id, 'name', r.name);
end $$;

-- Deletes the class with all its students, faces and attendance.
create or replace function public.admin_delete_class(p_token uuid, p_id bigint) returns void
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform app.admin(p_token);
  delete from app.classes where id = p_id;
end $$;

create or replace function public.admin_change_password(p_token uuid, p_old text, p_new text) returns void
language plpgsql security definer set search_path = app, extensions, pg_temp as $$
declare h text;
begin
  perform app.admin(p_token);
  select value into h from app.settings where key = 'admin_password_hash';
  if h <> extensions.crypt(coalesce(p_old, ''), h) then raise exception 'The current admin password is wrong.'; end if;
  if length(coalesce(p_new, '')) < 8 then raise exception 'The new admin password needs at least 8 characters.'; end if;
  update app.settings set value = extensions.crypt(p_new, extensions.gen_salt('bf')) where key = 'admin_password_hash';
  delete from app.sessions where is_admin and token <> p_token;
end $$;

-- Everything except passwords, as one JSON file (the free plan has no backups).
create or replace function public.admin_export(p_token uuid) returns jsonb
language plpgsql security definer set search_path = app, pg_temp as $$
begin
  perform app.admin(p_token);
  return jsonb_build_object(
    'app', 'paragon-attendance', 'version', 2, 'exported_at', now(),
    'classes',  coalesce((select jsonb_agg(jsonb_build_object('id', id, 'name', name, 'sort', sort) order by id) from app.classes), '[]'::jsonb),
    'students', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'class_id', class_id, 'roll', roll, 'name', name) order by id) from app.students), '[]'::jsonb),
    'faces',    coalesce((select jsonb_agg(jsonb_build_object('student_id', student_id, 'descriptor', to_jsonb(descriptor), 'consent_at', consent_at) order by id) from app.faces), '[]'::jsonb),
    'days',     coalesce((select jsonb_agg(jsonb_build_object('id', id, 'class_id', class_id, 'day', day, 'saved_at', saved_at, 'saved_by', saved_by) order by id) from app.attendance_days), '[]'::jsonb),
    'marks',    coalesce((select jsonb_agg(jsonb_build_object('day_id', day_id, 'student_id', student_id, 'status', status, 'method', method, 'marked_at', marked_at)) from app.attendance_marks), '[]'::jsonb));
end $$;

-- ------------------------------------------------------------ permissions
revoke all on all tables in schema app from public;
revoke all on all functions in schema app from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on schema app from anon, authenticated';
    execute 'grant execute on all functions in schema public to anon, authenticated';
  end if;
end $$;

-- ------------------------------------------------------- starting data
-- Admin password: Paragon@71  (change it after the first login: Admin > Settings)
insert into app.settings(key, value)
  values ('admin_password_hash', extensions.crypt('Paragon@71', extensions.gen_salt('bf')))
  on conflict (key) do nothing;

-- Classes 6th to 10th, sections Gems and Pearls.
-- Starting password = class name in capitals, e.g. 8th Gems -> 8GEMS, 10th Pearls -> 10PEARLS.
-- Existing classes keep their password; only the order in the login list is set.
with c(name, pw, sort) as (
  select g || 'th ' || s, g || upper(s), g * 10 + case s when 'Gems' then 1 else 2 end
  from generate_series(6, 10) g, unnest(array['Gems', 'Pearls']) s
)
insert into app.classes(name, password_hash, sort)
  select name, extensions.crypt(pw, extensions.gen_salt('bf')), sort from c
  on conflict (name) do update set sort = excluded.sort;

-- Tell the Supabase API to pick up the new functions.
notify pgrst, 'reload schema';
