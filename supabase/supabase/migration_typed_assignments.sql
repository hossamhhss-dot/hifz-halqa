-- واجبات مصنّفة: قرآن / حديث / متن (الواجبات القديمة تبقى kind = 'free')
alter table public.assignments
  add column if not exists kind text not null default 'free',
  add column if not exists surah int,
  add column if not exists ayah_from int,
  add column if not exists ayah_to int,
  add column if not exists rev_surah int,
  add column if not exists rev_from int,
  add column if not exists rev_to int,
  add column if not exists hadith_no int,
  add column if not exists matn_name text,
  add column if not exists matn_from text,
  add column if not exists matn_to text;
alter table public.assignments drop constraint if exists assignments_kind_chk;
alter table public.assignments add constraint assignments_kind_chk check (kind in ('free','quran','hadith','matn'));
alter table public.assignments drop constraint if exists assignments_ranges_chk;
alter table public.assignments add constraint assignments_ranges_chk check (
  (surah is null or surah between 1 and 114) and (rev_surah is null or rev_surah between 1 and 114)
  and (hadith_no is null or hadith_no between 1 and 42)
  and (ayah_from is null or ayah_from >= 1) and (ayah_to is null or ayah_to >= 1)
  and (rev_from is null or rev_from >= 1) and (rev_to is null or rev_to >= 1)
  and (ayah_from is null or ayah_to is null or ayah_to >= ayah_from)
  and (rev_from is null or rev_to is null or rev_to >= rev_from));

create table if not exists public.matn_list (
  id uuid primary key default gen_random_uuid(),
  teacher_id uuid not null references public.profiles(id) on delete cascade default auth.uid(),
  name text not null,
  created_at timestamptz not null default now(),
  unique (teacher_id, name)
);
alter table public.matn_list enable row level security;
drop policy if exists matn_list_owner on public.matn_list;
create policy matn_list_owner on public.matn_list for all to authenticated
  using (teacher_id = auth.uid()) with check (teacher_id = auth.uid());
grant select, insert, delete on public.matn_list to authenticated;
