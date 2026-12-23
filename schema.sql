-- The place to wait. One row is one question.
create table if not exists jobs (
  id         bigint generated always as identity primary key,
  camera     text not null,
  part       text not null,
  status     text not null default 'waiting'
             check (status in ('waiting', 'running', 'done', 'needs a person')),
  attempt    int  not null default 0,   -- the number on the loan
  taken_at   timestamptz,               -- when it was lent
  answer     jsonb,
  created_at timestamptz not null default now()
);

-- The hand. The key belongs to one press of the button.
create table if not exists orders (
  key        text primary key,
  job_id     bigint not null references jobs (id),
  supplier   text not null,
  sku        text not null,
  price      numeric(10, 2) not null,
  created_at timestamptz not null default now()
);
