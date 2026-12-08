-- تقييم الشيخ لكل واجب (التقدير + ملاحظة). الطالب يقرأ تقييم واجباته فقط عبر سياسة القراءة الحالية.
alter table public.assignments
  add column if not exists eval_grade text,
  add column if not exists eval_note text,
  add column if not exists evaluated_at timestamptz;
alter table public.assignments drop constraint if exists assignments_eval_chk;
alter table public.assignments add constraint assignments_eval_chk check (
  (eval_grade is null or eval_grade in ('ممتاز','جيد جدًا','جيد','مقبول','يحتاج إلى إعادة'))
  and (eval_note is null or char_length(eval_note) <= 1000));
