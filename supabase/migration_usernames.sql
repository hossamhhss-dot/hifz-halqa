-- دخول باسم مستخدم وكلمة سر بدل البريد.
-- تحت الغطاء: كل حساب له عنوان داخلي "username@halqah.invalid" (نطاق محجوز مش بيستقبل بريد). محدش بيكتبه ولا بيشوفه.
-- اسم المستخدم: حروف لاتينية صغيرة وأرقام وشرطة سفلية، من 3 لـ 20. مش حساس لحالة الحروف.

alter table public.profiles add column if not exists username text;
alter table public.profiles drop constraint if exists profiles_username_chk;
alter table public.profiles add constraint profiles_username_chk check (username is null or username ~ '^[a-z0-9_]{3,20}$');
create unique index if not exists profiles_username_uq on public.profiles (lower(username));

-- البريد القديم للحسابات اللي اختارت اسم مستخدم (للرجوع فقط، مفيش وصول من التطبيق)
create table if not exists public.legacy_emails (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  replaced_at timestamptz not null default now()
);
alter table public.legacy_emails enable row level security;
revoke all on public.legacy_emails from anon, authenticated;

-- ملف شخصي تلقائي: دايمًا طالب، واسم المستخدم من العنوان الداخلي
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_user text;
begin
  v_user := case when lower(coalesce(new.email,'')) like '%@halqah.invalid'
                 then lower(split_part(new.email,'@',1)) else null end;
  if v_user is not null and v_user !~ '^[a-z0-9_]{3,20}$' then v_user := null; end if;
  insert into public.profiles (id, role, full_name, phone, username)
  values (
    new.id, 'student',
    coalesce(nullif(new.raw_user_meta_data->>'full_name',''), v_user, split_part(coalesce(new.email,''),'@',1)),
    nullif(new.raw_user_meta_data->>'phone',''),
    v_user
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

-- الحسابات القديمة (بريد حقيقي) تختار اسم مستخدم مرة واحدة. الباسورد والبيانات زي ما هي.
create or replace function public.set_username(p_username text)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_uid uuid := auth.uid();
  v_u text := lower(trim(coalesce(p_username,'')));
  v_old text;
  v_cur text;
begin
  if v_uid is null then raise exception 'not_authenticated'; end if;
  if v_u !~ '^[a-z0-9_]{3,20}$' then raise exception 'bad_username'; end if;
  select username into v_cur from public.profiles where id = v_uid;
  if v_cur is not null then raise exception 'username_already_set'; end if;
  if exists (select 1 from public.profiles where lower(username) = v_u)
     or exists (select 1 from auth.users where lower(email) = v_u || '@halqah.invalid') then
    raise exception 'username_taken';
  end if;
  select email into v_old from auth.users where id = v_uid;
  insert into public.legacy_emails (user_id, email) values (v_uid, v_old) on conflict (user_id) do nothing;
  update auth.users
     set email = v_u || '@halqah.invalid', email_confirmed_at = coalesce(email_confirmed_at, now()), updated_at = now()
   where id = v_uid;
  update auth.identities
     set identity_data = identity_data || jsonb_build_object('email', v_u || '@halqah.invalid'), updated_at = now()
   where user_id = v_uid and provider = 'email';
  update public.profiles set username = v_u where id = v_uid;
  return v_u;
end;
$$;
revoke all on function public.set_username(text) from public, anon;
grant execute on function public.set_username(text) to authenticated;

-- الشيخ يشوف اسم مستخدم كل طالب عنده
create or replace function public.teacher_student_accounts()
returns table (student_id uuid, username text)
language sql
stable
security definer
set search_path = public
as $$
  select s.id, p.username
  from public.students s join public.profiles p on p.id = s.user_id
  where s.teacher_id = auth.uid();
$$;
revoke all on function public.teacher_student_accounts() from public, anon;
grant execute on function public.teacher_student_accounts() to authenticated;

-- الشيخ يعيّن كلمة سر جديدة لطالبه (مفيش بريد للاستعادة)
create or replace function public.teacher_set_student_password(p_student_id uuid, p_password text)
returns boolean
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare v_uid uuid;
begin
  if length(coalesce(p_password,'')) < 6 then raise exception 'password_short'; end if;
  select user_id into v_uid from public.students where id = p_student_id and teacher_id = auth.uid();
  if v_uid is null then raise exception 'not_allowed'; end if;
  update auth.users set encrypted_password = crypt(p_password, gen_salt('bf')), updated_at = now() where id = v_uid;
  delete from auth.sessions where user_id = v_uid;
  return true;
end;
$$;
revoke all on function public.teacher_set_student_password(uuid, text) from public, anon;
grant execute on function public.teacher_set_student_password(uuid, text) to authenticated;

-- تنظيف حسابات اختبار الاتصال
delete from auth.users where email like 'zz_probe%@%';
