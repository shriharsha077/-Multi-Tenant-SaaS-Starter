CREATE TABLE plan (
    code text PRIMARY KEY,
    per_minute integer NOT NULL CHECK (per_minute > 0),
    monthly_limit integer NOT NULL CHECK (monthly_limit > 0),
    key_limit integer NOT NULL CHECK (key_limit > 0),
    price_paise integer NOT NULL CHECK (price_paise >= 0)
);

INSERT INTO plan (code, per_minute, monthly_limit, key_limit, price_paise) VALUES
    ('FREE', 10, 1000, 1, 0),
    ('PRO', 100, 50000, 5, 49900),
    ('ENTERPRISE', 1000, 500000, 20, 199900);

CREATE TABLE organization (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name text NOT NULL CHECK (btrim(name) <> ''),
    plan_code text NOT NULL REFERENCES plan (code)
);

CREATE TABLE owner_account (
    organization_id uuid PRIMARY KEY REFERENCES organization (id),
    email text UNIQUE NOT NULL CHECK (email = lower(btrim(email)) AND email <> ''),
    password_hash text NOT NULL
);

CREATE TABLE api_key (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id uuid NOT NULL REFERENCES organization (id),
    label text NOT NULL CHECK (btrim(label) <> ''),
    prefix text NOT NULL,
    digest bytea UNIQUE NOT NULL CHECK (octet_length(digest) = 32),
    created_at timestamptz NOT NULL DEFAULT now(),
    revoked_at timestamptz,
    UNIQUE (organization_id, id)
);

CREATE TABLE monthly_usage (
    organization_id uuid NOT NULL REFERENCES organization (id),
    month_start date NOT NULL CHECK (extract(day FROM month_start) = 1),
    used integer NOT NULL DEFAULT 0 CHECK (used >= 0),
    PRIMARY KEY (organization_id, month_start)
);

CREATE TABLE usage_event (
    request_id uuid PRIMARY KEY,
    organization_id uuid NOT NULL,
    month_start date NOT NULL,
    key_id uuid NOT NULL,
    admitted_at timestamptz NOT NULL DEFAULT now(),
    route text NOT NULL,
    status_code integer CHECK (status_code BETWEEN 100 AND 599),
    duration_ms integer CHECK (duration_ms >= 0),
    CHECK (month_start = date_trunc('month', admitted_at AT TIME ZONE 'UTC')::date),
    FOREIGN KEY (organization_id, key_id) REFERENCES api_key (organization_id, id),
    FOREIGN KEY (organization_id, month_start) REFERENCES monthly_usage (organization_id, month_start)
);

CREATE INDEX usage_event_recent ON usage_event (organization_id, admitted_at DESC, request_id DESC);
CREATE INDEX usage_event_month ON usage_event (organization_id, month_start) INCLUDE (admitted_at);
