CREATE TABLE IF NOT EXISTS docs (
  c text NOT NULL,
  id text NOT NULL,
  d jsonb NOT NULL,
  ts bigint NOT NULL DEFAULT (extract(epoch from now())*1000)::bigint,
  PRIMARY KEY (c, id)
);

CREATE TABLE IF NOT EXISTS kv (
  k text PRIMARY KEY,
  v jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS imgs (
  id text PRIMARY KEY,
  mime text NOT NULL,
  b bytea NOT NULL,
  ts bigint NOT NULL DEFAULT (extract(epoch from now())*1000)::bigint
);
