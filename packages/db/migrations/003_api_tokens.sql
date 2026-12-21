-- 003_api_tokens: personal access tokens, so Claude (through the Orbit MCP server) can work as a signed-in person.
-- Only a SHA-256 hash is stored. A token cannot sign in, change sign-in, keys, team or platform settings (enforced in the API).
create table api_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id),
  name text not null check (length(name) between 1 and 80),
  token_hash text not null unique,
  prefix text not null,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index api_tokens_user_idx on api_tokens (user_id);
grant select, insert, update on api_tokens to aisos_app;
