# شجرة العائلة — tree.albushra.app

Interactive family tree (Arabic, RTL, mobile-first). Static files served by GitHub Pages at
`aladeen35.github.io/test/tree/` and routed to **https://tree.albushra.app** by the albushra.app
edge router (`albushra-app/registry/apps.json`, entry `tree`, `listed: false` so it stays off the public catalog).

| File | What |
|---|---|
| `index.html`, `tree.css`, `tree.js` | The app: tree scene with pan/pinch-zoom, golden lineage lines, person sheet, photo album, events (birthdays + remembrance days with Google Calendar / .ics reminders), family list, edit mode. |
| `data.js` | Seed data and offline fallback. The live data is in Supabase. |
| `bg.webp`, `icon-*.png`, `og.jpg`, `manifest.webmanifest` | Graphics and PWA (add to home screen). |
| `supabase/schema.sql` | Tables `tree_people`, `tree_photos`, `tree_secrets` and the PIN-checked write functions (applied to the Supabase project `fazat-dam`). |

Security: anyone with the link can view. Every change goes through a `SECURITY DEFINER` function that checks
the family PIN (bcrypt hash, never readable by clients); 10 wrong PINs lock editing for 10 minutes.
The PIN can be changed from inside the app (lock button → «تغيير رمز التعديل»).

Photos are resized in the browser (main photo 360 px, album ≤ 1400 px JPEG) and stored in the database.
