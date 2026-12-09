-- Sanctum login tokens for AURA.
-- Adds one new table. Touches nothing that exists.
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS personal_access_tokens (
    id              BIGSERIAL PRIMARY KEY,
    tokenable_type  VARCHAR(255) NOT NULL,
    tokenable_id    BIGINT       NOT NULL,
    name            VARCHAR(255) NOT NULL,
    token           VARCHAR(64)  NOT NULL,
    abilities       TEXT,
    last_used_at    TIMESTAMP(0) NULL,
    expires_at      TIMESTAMP(0) NULL,
    created_at      TIMESTAMP(0) NULL,
    updated_at      TIMESTAMP(0) NULL,
    CONSTRAINT personal_access_tokens_token_unique UNIQUE (token)
);

CREATE INDEX IF NOT EXISTS personal_access_tokens_tokenable_index
    ON personal_access_tokens (tokenable_type, tokenable_id);

CREATE INDEX IF NOT EXISTS personal_access_tokens_expires_at_index
    ON personal_access_tokens (expires_at);