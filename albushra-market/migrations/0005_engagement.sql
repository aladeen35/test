-- Wishlist, follows, editorial collections, review replies and votes,
-- coupons, bundles, pre-registration, sponsored placements, licences.

CREATE TABLE wishlist (user_id TEXT NOT NULL, item_id TEXT NOT NULL, price_seen INTEGER, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, item_id));
CREATE INDEX wishlist_item ON wishlist(item_id);
CREATE TABLE follows (user_id TEXT NOT NULL, publisher_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (user_id, publisher_id));
CREATE INDEX follows_pub ON follows(publisher_id);

CREATE TABLE collections (
  id TEXT PRIMARY KEY, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, subtitle TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'draft', sort INTEGER NOT NULL DEFAULT 0, on_home INTEGER NOT NULL DEFAULT 1,
  created_by TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
);
CREATE TABLE collection_items (collection_id TEXT NOT NULL, item_id TEXT NOT NULL, sort INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (collection_id, item_id));

ALTER TABLE reviews ADD COLUMN reply TEXT;
ALTER TABLE reviews ADD COLUMN reply_at INTEGER;
ALTER TABLE reviews ADD COLUMN helpful INTEGER NOT NULL DEFAULT 0;
CREATE TABLE review_votes (review_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (review_id, user_id));

CREATE TABLE coupons (
  code TEXT PRIMARY KEY, publisher_id TEXT NOT NULL, item_id TEXT,         -- NULL item = all of the publisher's paid works
  kind TEXT NOT NULL,                                                         -- percent | amount | free
  value INTEGER NOT NULL DEFAULT 0, max_uses INTEGER NOT NULL DEFAULT 100, used INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER, active INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL
);
CREATE TABLE coupon_uses (code TEXT NOT NULL, user_id TEXT NOT NULL, order_id TEXT, created_at INTEGER NOT NULL, PRIMARY KEY (code, user_id));

CREATE TABLE bundles (
  id TEXT PRIMARY KEY, publisher_id TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, title TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'active', created_at INTEGER NOT NULL
);
CREATE TABLE bundle_items (bundle_id TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (bundle_id, item_id));
ALTER TABLE orders ADD COLUMN bundle_id TEXT;
ALTER TABLE orders ADD COLUMN coupon_code TEXT;
ALTER TABLE orders ADD COLUMN list_price INTEGER;

ALTER TABLE items ADD COLUMN prereg_status TEXT;        -- requested | approved | rejected
ALTER TABLE items ADD COLUMN prereg_count INTEGER NOT NULL DEFAULT 0;
CREATE TABLE preregs (user_id TEXT NOT NULL, item_id TEXT NOT NULL, created_at INTEGER NOT NULL, notified_at INTEGER, PRIMARY KEY (user_id, item_id));

CREATE TABLE promotions (
  id TEXT PRIMARY KEY, item_id TEXT NOT NULL, publisher_id TEXT NOT NULL,
  slot TEXT NOT NULL,                                     -- banner | search
  days INTEGER NOT NULL, price INTEGER NOT NULL, starts_at INTEGER, ends_at INTEGER,
  status TEXT NOT NULL DEFAULT 'requested',               -- requested | approved | rejected | ended
  payment_ref TEXT, reason TEXT, impressions INTEGER NOT NULL DEFAULT 0, clicks INTEGER NOT NULL DEFAULT 0,
  decided_by TEXT, created_at INTEGER NOT NULL
);
CREATE INDEX promotions_live ON promotions(status, slot, starts_at, ends_at);

INSERT OR IGNORE INTO settings (key, value) VALUES ('promo_banner_day', '2000'), ('promo_search_day', '1000'), ('promo_max_banner', '2');
