-- Wallet and top-ups, gifts and gift cards, automatic payout batches, book
-- fingerprints (plagiarism), audiobooks, kids mode, personal lists, page analytics.

CREATE TABLE wallet_tx (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL,
  kind TEXT NOT NULL,                 -- topup | purchase | refund | gift_card | adjust
  amount INTEGER NOT NULL,            -- signed, user's point of view
  order_id TEXT, topup_id TEXT, gift_code TEXT, note TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX wallet_user ON wallet_tx(user_id, created_at);
CREATE TRIGGER wallet_no_update BEFORE UPDATE ON wallet_tx BEGIN SELECT RAISE(ABORT, 'wallet is append-only'); END;
CREATE TRIGGER wallet_no_delete BEFORE DELETE ON wallet_tx BEGIN SELECT RAISE(ABORT, 'wallet is append-only'); END;

CREATE TABLE topups (
  id TEXT PRIMARY KEY, number TEXT NOT NULL UNIQUE, user_id TEXT NOT NULL, amount INTEGER NOT NULL,
  gift INTEGER NOT NULL DEFAULT 0, gift_message TEXT,
  status TEXT NOT NULL,               -- awaiting_payment | awaiting_verification | needs_review | paid | cancelled
  payment_ref TEXT, payer_name TEXT, receipt_key TEXT, ocr_json TEXT, note TEXT, verified_by TEXT,
  created_at INTEGER NOT NULL, paid_at INTEGER, expires_at INTEGER
);
CREATE UNIQUE INDEX topups_ref ON topups(payment_ref) WHERE payment_ref IS NOT NULL;
CREATE INDEX topups_status ON topups(status, created_at);

CREATE TABLE gifts (
  code TEXT PRIMARY KEY,
  kind TEXT NOT NULL,                 -- item | credit
  item_id TEXT, bundle_id TEXT, amount INTEGER, order_id TEXT, topup_id TEXT,
  from_user TEXT NOT NULL, from_name TEXT, message TEXT,
  status TEXT NOT NULL DEFAULT 'active', -- active | claimed | revoked
  claimed_by TEXT, claimed_at INTEGER, created_at INTEGER NOT NULL
);
CREATE INDEX gifts_from ON gifts(from_user);
ALTER TABLE orders ADD COLUMN gift INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN gift_message TEXT;

ALTER TABLE publishers ADD COLUMN auto_payout INTEGER NOT NULL DEFAULT 0;

CREATE TABLE book_prints (
  version_id TEXT PRIMARY KEY, item_id TEXT NOT NULL, publisher_id TEXT NOT NULL,
  sig TEXT NOT NULL, words INTEGER NOT NULL DEFAULT 0, match_json TEXT, created_by TEXT, created_at INTEGER NOT NULL
);

ALTER TABLE items ADD COLUMN format TEXT;          -- books: pdf | audio

ALTER TABLE users ADD COLUMN kids_age TEXT;        -- NULL = off, else 4+ | 9+ | 13+
ALTER TABLE users ADD COLUMN kids_pin TEXT;        -- PBKDF2 hash of the parent PIN

CREATE TABLE lists (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  public INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE INDEX lists_user ON lists(user_id);
CREATE TABLE list_items (list_id TEXT NOT NULL, item_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (list_id, item_id));

CREATE TABLE item_stats (item_id TEXT NOT NULL, day TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (item_id, day));
CREATE TABLE item_geo (item_id TEXT NOT NULL, month TEXT NOT NULL, country TEXT NOT NULL, views INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (item_id, month, country));

INSERT OR IGNORE INTO settings (key, value) VALUES ('wallet_min_topup', '500'), ('wallet_max_balance', '500000');
