-- Adds a child-safety reason to user reports (Google Play Child Safety Standards).
alter table public.reports drop constraint if exists reports_reason_check;
alter table public.reports add constraint reports_reason_check
  check (reason in ('child_safety', 'fraud', 'spam', 'abuse', 'privacy', 'medical_misinformation', 'other'));
