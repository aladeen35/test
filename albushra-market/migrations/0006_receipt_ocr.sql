-- Receipt reading (OCR in the admin's browser): what was read and how it compared.
ALTER TABLE orders ADD COLUMN ocr_json TEXT;
