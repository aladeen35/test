-- AlBushra Market schema (Cloudflare D1 / SQLite).
-- Money is stored as whole SDG integers (no floats). Times are unix ms.
-- Orders, ledger and the audit log are never hard-deleted.

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  email_verified INTEGER NOT NULL DEFAULT 0,
  name TEXT NOT NULL,
  phone TEXT,
  password_hash TEXT NOT NULL,
  totp_secret TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  -- user | publisher | content_reviewer | kyc_reviewer | finance | sysadmin
  role TEXT NOT NULL DEFAULT 'user',
  status TEXT NOT NULL DEFAULT 'active', -- active | suspended | banned
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,            -- sha256 of the cookie token
  user_id TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  second_factor INTEGER NOT NULL DEFAULT 0,
  ip TEXT, ua TEXT
);
CREATE INDEX sessions_user ON sessions(user_id);

CREATE TABLE email_codes (
  user_id TEXT NOT NULL,
  purpose TEXT NOT NULL,          -- verify | reset
  code_hash TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, purpose)
);

CREATE TABLE rate_limits (
  k TEXT PRIMARY KEY,
  n INTEGER NOT NULL,
  reset_at INTEGER NOT NULL
);

CREATE TABLE publishers (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  store_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  bio TEXT NOT NULL DEFAULT '',
  website TEXT,
  logo_key TEXT,
  legal_name TEXT,
  birth_date TEXT,
  country TEXT,
  city TEXT,
  -- 1 = account, 2 = verified publisher (may publish), 3 = verified seller (may sell + withdraw)
  level INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | pending | verified | rejected | suspended
  verified_at INTEGER,
  seller_at INTEGER,
  payout_json TEXT,                -- {method, name, account} verified at level 3
  payout_changed_at INTEGER,
  reject_reason TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE kyc_cases (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL,              -- identity | payout
  doc_type TEXT,
  doc_last4 TEXT,
  doc_hash TEXT,                   -- sha256(normalized doc number) to block re-use of banned identities
  challenge TEXT,                  -- code the person writes next to their face in the selfie
  data_json TEXT NOT NULL DEFAULT '{}',
  files_json TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | rejected
  reviewer_id TEXT,
  reason TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER,
  files_deleted_at INTEGER
);
CREATE INDEX kyc_status ON kyc_cases(status, created_at);

CREATE TABLE categories (
  slug TEXT PRIMARY KEY,
  type TEXT NOT NULL,              -- app | game | book
  name_ar TEXT NOT NULL,
  name_en TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE items (
  id TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL REFERENCES publishers(user_id),
  type TEXT NOT NULL,              -- app | game | book
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL REFERENCES categories(slug),
  summary TEXT NOT NULL DEFAULT '',
  description TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  age_rating TEXT NOT NULL DEFAULT '4+',
  disclosures_json TEXT NOT NULL DEFAULT '{}',   -- ads, iap, internet, account
  book_json TEXT NOT NULL DEFAULT '{}',          -- author, publisher, year, isbn, pages, language
  video_url TEXT,
  icon_key TEXT,
  status TEXT NOT NULL DEFAULT 'draft',          -- draft | in_review | published | suspended | removed
  featured INTEGER NOT NULL DEFAULT 0,
  pinned INTEGER NOT NULL DEFAULT 0,
  downloads INTEGER NOT NULL DEFAULT 0,
  rating_sum INTEGER NOT NULL DEFAULT 0,
  rating_count INTEGER NOT NULL DEFAULT 0,
  package_name TEXT,                             -- locked at first approval
  cert_sha256 TEXT,                              -- locked at first approval
  current_version_id TEXT,
  search_text TEXT NOT NULL DEFAULT '',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  published_at INTEGER
);
CREATE INDEX items_status ON items(status, type, published_at);
CREATE INDEX items_pub ON items(publisher_id);
CREATE UNIQUE INDEX items_package ON items(package_name) WHERE package_name IS NOT NULL;

CREATE TABLE versions (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  seq INTEGER NOT NULL,
  version_name TEXT,
  version_code INTEGER,
  file_key TEXT,
  file_name TEXT,
  size INTEGER,
  sha256 TEXT,
  package_name TEXT,
  cert_sha256 TEXT,
  min_sdk INTEGER,
  target_sdk INTEGER,
  permissions_json TEXT NOT NULL DEFAULT '[]',
  scan_json TEXT NOT NULL DEFAULT '{}',
  risk TEXT,                       -- green | yellow | red
  meta_json TEXT NOT NULL DEFAULT '{}',          -- title/description/price/media proposed with this version
  release_notes TEXT NOT NULL DEFAULT '',
  ownership_json TEXT NOT NULL DEFAULT '{}',
  declaration_json TEXT,
  -- draft | scanning | auto_rejected | human_review | changes_requested | approved | rejected | superseded
  stage TEXT NOT NULL DEFAULT 'draft',
  checklist_json TEXT NOT NULL DEFAULT '{}',
  claimed_by TEXT,
  claimed_at INTEGER,
  reviewer_id TEXT,
  decision_reason TEXT,
  submitted_at INTEGER,
  scanned_at INTEGER,
  decided_at INTEGER,
  published_at INTEGER,
  created_at INTEGER NOT NULL
);
CREATE INDEX versions_stage ON versions(stage, submitted_at);
CREATE INDEX versions_item ON versions(item_id, seq);
CREATE INDEX versions_sha ON versions(sha256);

CREATE TABLE media (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL REFERENCES items(id),
  kind TEXT NOT NULL,              -- icon | shot | video | cover
  key TEXT NOT NULL,
  sort INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX media_item ON media(item_id, kind, sort);

CREATE TABLE upload_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  key TEXT NOT NULL,
  upload_id TEXT NOT NULL,
  purpose TEXT NOT NULL,
  file_name TEXT,
  parts_json TEXT NOT NULL DEFAULT '[]',
  size INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  done INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL REFERENCES users(id),
  item_id TEXT NOT NULL REFERENCES items(id),
  publisher_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  commission INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'SDG',
  method TEXT NOT NULL,            -- bankak | card
  -- awaiting_payment | awaiting_verification | needs_review | paid | refunded | cancelled
  status TEXT NOT NULL,
  payment_ref TEXT,
  payer_name TEXT,
  receipt_key TEXT,
  note TEXT,
  verified_by TEXT,
  created_at INTEGER NOT NULL,
  paid_at INTEGER,
  expires_at INTEGER
);
CREATE UNIQUE INDEX orders_ref ON orders(method, payment_ref) WHERE payment_ref IS NOT NULL;
CREATE INDEX orders_status ON orders(status, created_at);
CREATE INDEX orders_user ON orders(user_id);

CREATE TABLE entitlements (
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  order_id TEXT,
  granted_at INTEGER NOT NULL,
  revoked_at INTEGER,
  PRIMARY KEY (user_id, item_id)
);

CREATE TABLE ledger (
  id TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL,
  kind TEXT NOT NULL,              -- sale | commission | refund | refund_commission | payout | payout_reversal | adjust
  amount INTEGER NOT NULL,         -- signed, publisher's point of view
  order_id TEXT,
  payout_id TEXT,
  available_at INTEGER NOT NULL,
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX ledger_pub ON ledger(publisher_id, created_at);

CREATE TABLE payouts (
  id TEXT PRIMARY KEY,
  publisher_id TEXT NOT NULL,
  amount INTEGER NOT NULL,
  method_json TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'requested', -- requested | approved_once | approved | paid | rejected
  approved_by TEXT,
  approved_by2 TEXT,
  paid_ref TEXT,
  reason TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);

CREATE TABLE refunds (
  id TEXT PRIMARY KEY,
  order_id TEXT NOT NULL REFERENCES orders(id),
  user_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open', -- open | approved | rejected
  decided_by TEXT,
  decision TEXT,
  created_at INTEGER NOT NULL,
  decided_at INTEGER
);

CREATE TABLE reviews (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  item_id TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'visible', -- visible | hidden
  created_at INTEGER NOT NULL,
  UNIQUE (user_id, item_id)
);

CREATE TABLE reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT,
  target_type TEXT NOT NULL,       -- item | review | store | copyright
  target_id TEXT NOT NULL,
  reason TEXT NOT NULL,
  details TEXT NOT NULL DEFAULT '',
  contact TEXT,
  status TEXT NOT NULL DEFAULT 'open', -- open | actioned | dismissed
  handled_by TEXT,
  resolution TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE downloads (
  user_key TEXT NOT NULL,          -- user id or hashed ip+day
  item_id TEXT NOT NULL,
  version_id TEXT NOT NULL,
  day TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_key, item_id)
);
CREATE INDEX downloads_day ON downloads(day);

CREATE TABLE tickets (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  email TEXT,
  subject TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open', -- open | answered | closed
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE ticket_messages (
  id TEXT PRIMARY KEY,
  ticket_id TEXT NOT NULL REFERENCES tickets(id),
  author_id TEXT,
  staff INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT,                    -- NULL = staff feed
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL DEFAULT '',
  url TEXT,
  roles TEXT,                      -- comma list for staff feed
  created_at INTEGER NOT NULL,
  read_at INTEGER
);
CREATE INDEX notifications_user ON notifications(user_id, created_at);

CREATE TABLE push_subs (
  endpoint TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  ua TEXT,
  prefs_json TEXT NOT NULL DEFAULT '{}',
  created_at INTEGER NOT NULL,
  last_ok_at INTEGER
);
CREATE INDEX push_user ON push_subs(user_id);

CREATE TABLE blocklist (
  kind TEXT NOT NULL,              -- identity | file | cert | payout | package
  value TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (kind, value)
);

CREATE TABLE settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  actor_id TEXT,
  action TEXT NOT NULL,
  target TEXT,
  details TEXT NOT NULL DEFAULT '{}',
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX audit_target ON audit_log(target);
CREATE TRIGGER audit_no_update BEFORE UPDATE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER audit_no_delete BEFORE DELETE ON audit_log BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
CREATE TRIGGER orders_no_delete BEFORE DELETE ON orders BEGIN SELECT RAISE(ABORT, 'orders are never deleted'); END;

INSERT INTO categories (slug, type, name_ar, name_en, sort) VALUES
 ('islamic','app','إسلاميات','Islamic',1),('education','app','تعليم','Education',2),('tools','app','أدوات','Tools',3),
 ('productivity','app','إنتاجية','Productivity',4),('business','app','أعمال','Business',5),('health','app','صحة','Health',6),
 ('news','app','أخبار','News',7),('entertainment','app','ترفيه','Entertainment',8),('kids-apps','app','أطفال','Kids',9),
 ('finance','app','مالية','Finance',10),('maps','app','نقل وخرائط','Maps & travel',11),('sports-apps','app','رياضة','Sports',12),
 ('puzzle','game','ألغاز','Puzzle',1),('kids-games','game','أطفال وتعليم','Kids & learning',2),('racing','game','سباق','Racing',3),
 ('adventure','game','مغامرات','Adventure',4),('sports-games','game','رياضة','Sports',5),('words','game','كلمات وحروف','Words',6),
 ('strategy','game','استراتيجية','Strategy',7),
 ('quran','book','قرآن وعلومه','Quran studies',1),('hadith','book','حديث وسيرة','Hadith & Seerah',2),('fiqh','book','فقه','Fiqh',3),
 ('literature','book','أدب ورواية','Literature',4),('poetry','book','شعر','Poetry',5),('sudan-history','book','تاريخ سوداني','Sudanese history',6),
 ('kids-books','book','أطفال وتلوين','Kids & colouring',7),('curriculum','book','تعليم ومناهج','Curriculum',8),('self-dev','book','أعمال وتطوير','Business & growth',9),
 ('health-books','book','صحة','Health',10),('tech','book','تقنية وأدلة','Tech & guides',11),('stories','book','قصص قصيرة','Short stories',12);

INSERT INTO settings (key, value) VALUES
 ('commission_pct','15'), ('hold_days','14'), ('min_payout','5000'), ('four_eyes_above','50000'),
 ('order_ttl_hours','24'), ('kyc_retention_days','30'), ('review_sla_hours','72'), ('kyc_sla_hours','48'),
 ('bank_json','{"name":"بنكك — بنك الخرطوم","holder":"","account":"","note":"حوّل المبلغ بالضبط واكتب رقم الطلب في خانة التعليق"}'),
 ('support_email','support@albushra.app'), ('security_email','security@albushra.app'),
 ('max_apk_mb','500'), ('max_book_mb','200'), ('emergency_downloads_off','0');
