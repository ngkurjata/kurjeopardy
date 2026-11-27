-- Kurjeopardy: Rulings (ask the family whether an answer should count).
-- Paste this whole file into Supabase > SQL Editor and press Run, once.

create table if not exists rulings (
  id          bigint generated always as identity primary key,
  created_at  timestamptz not null default now(),
  date        date not null,          -- the game night the point is for
  player      text not null,          -- who is asking
  answer      text not null,          -- what the correct answer was
  said        text not null,          -- what the player said
  note        text,
  status      text not null default 'open' check (status in ('open', 'passed', 'denied')),
  resolved_at timestamptz
);

create table if not exists ruling_votes (
  ruling_id  bigint not null references rulings(id) on delete cascade,
  voter      text not null,
  vote       boolean not null,        -- true = count it, false = no
  created_at timestamptz not null default now(),
  primary key (ruling_id, voter)
);

alter table rulings enable row level security;
alter table ruling_votes enable row level security;

drop policy if exists "rulings read" on rulings;
drop policy if exists "rulings ask" on rulings;
drop policy if exists "votes read" on ruling_votes;
drop policy if exists "votes cast" on ruling_votes;
drop policy if exists "votes change" on ruling_votes;

create policy "rulings read" on rulings for select using (true);
create policy "rulings ask"  on rulings for insert with check (status = 'open' and resolved_at is null);

-- Votes only on open rulings, and never on your own.
create policy "votes read" on ruling_votes for select using (true);
create policy "votes cast" on ruling_votes for insert with check (
  exists (select 1 from rulings r where r.id = ruling_id and r.status = 'open' and r.player <> voter));
create policy "votes change" on ruling_votes for update
  using (exists (select 1 from rulings r where r.id = ruling_id and r.status = 'open'))
  with check (exists (select 1 from rulings r where r.id = ruling_id and r.status = 'open' and r.player <> voter));

-- Decides a ruling if it's ready: first side to 3 votes wins, otherwise after
-- 24 hours whichever side is ahead wins (a tie is a no). A passed ruling adds
-- +1 to the player's score for that night. Safe to call repeatedly.
create or replace function resolve_ruling(rid bigint) returns text
language plpgsql security definer set search_path = public as $$
declare
  r rulings;
  n_yes int;
  n_no int;
  verdict text;
begin
  select * into r from rulings where id = rid for update;
  if not found then return null; end if;
  if r.status <> 'open' then return r.status; end if;

  select count(*) filter (where vote), count(*) filter (where not vote)
    into n_yes, n_no from ruling_votes where ruling_id = rid;

  if n_yes >= 3 then verdict := 'passed';
  elsif n_no >= 3 then verdict := 'denied';
  elsif now() - r.created_at >= interval '24 hours' then
    verdict := case when n_yes > n_no then 'passed' else 'denied' end;
  else
    return 'open';
  end if;

  update rulings set status = verdict, resolved_at = now() where id = rid;
  if verdict = 'passed' then
    update games set score = score + 1 where date = r.date and player = r.player;
  end if;
  return verdict;
end $$;

grant execute on function resolve_ruling(bigint) to anon, authenticated;
