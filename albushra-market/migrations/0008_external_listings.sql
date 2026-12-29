-- Pages for Al-Bushra's own Google Play apps (closed testing or store) without an APK.
-- Only the house store (setting house_store) can create them; links are restricted to
-- play.google.com and groups.google.com, and such pages never offer a download.
ALTER TABLE items ADD COLUMN listing TEXT;     -- NULL = normal (file reviewed here) | external
ALTER TABLE items ADD COLUMN ext_json TEXT;    -- {"play": "...", "group": "...", "mode": "testing|store"}
INSERT OR IGNORE INTO settings (key, value) VALUES ('house_store', 'albushra');
