alter table public.quiz_attempts
  add column if not exists submission_key uuid;

create unique index if not exists quiz_attempts_submission_key_unique
  on public.quiz_attempts (user_id, quiz_id, submission_key)
  where submission_key is not null;

create or replace function public.record_quiz_attempt_from_engine(
  _user_id uuid,
  _quiz_id uuid,
  _score integer,
  _submission_key uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  quiz public.quizzes%rowtype;
  previous_attempt public.quiz_attempts%rowtype;
  recorded_attempt public.quiz_attempts%rowtype;
  attempt_count integer;
begin
  if _user_id is null
    or _quiz_id is null
    or _submission_key is null
    or _score is null
    or _score < 0
    or _score > 100 then
    raise exception 'Invalid exam attempt' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended(_user_id::text || ':' || _quiz_id::text, 0)
  );

  select q.* into quiz
  from public.quizzes q
  join public.courses c on c.id = q.course_id
  where q.id = _quiz_id
    and c.status = 'published';

  if not found then
    raise exception 'This exam is not currently available';
  end if;

  if not exists (
    select 1
    from public.course_enrollments e
    where e.user_id = _user_id
      and e.course_id = quiz.course_id
  ) then
    raise exception 'Enroll in this course before taking the exam';
  end if;

  select * into previous_attempt
  from public.quiz_attempts
  where user_id = _user_id
    and quiz_id = _quiz_id
    and submission_key = _submission_key;

  if found then
    return jsonb_build_object(
      'attempt_id', previous_attempt.id,
      'score', previous_attempt.score,
      'passed', previous_attempt.passed,
      'pass_percent', quiz.pass_percent,
      'duplicate', true
    );
  end if;

  select count(*) into attempt_count
  from public.quiz_attempts
  where user_id = _user_id
    and quiz_id = _quiz_id;

  if quiz.max_attempts is not null and attempt_count >= quiz.max_attempts then
    raise exception 'You have used all attempts for this exam';
  end if;

  insert into public.quiz_attempts (
    user_id,
    quiz_id,
    score,
    passed,
    submission_key
  )
  values (
    _user_id,
    _quiz_id,
    _score,
    _score >= quiz.pass_percent,
    _submission_key
  )
  returning * into recorded_attempt;

  return jsonb_build_object(
    'attempt_id', recorded_attempt.id,
    'score', recorded_attempt.score,
    'passed', recorded_attempt.passed,
    'pass_percent', quiz.pass_percent,
    'duplicate', false
  );
end;
$$;

revoke all on function public.record_quiz_attempt_from_engine(uuid, uuid, integer, uuid)
  from public, anon, authenticated;
grant execute on function public.record_quiz_attempt_from_engine(uuid, uuid, integer, uuid)
  to service_role;
