-- One verification request: identity + payout method together.
-- WhatsApp (required) and Telegram (optional) as contact channels.
ALTER TABLE publishers ADD COLUMN whatsapp TEXT;
ALTER TABLE publishers ADD COLUMN telegram TEXT;
