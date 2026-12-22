# شجرة العائلة — tree.albushra.app

Interactive family tree (Arabic, RTL, mobile-first). The albushra.app build copies this folder
(minus `tools/`, `supabase/`, this README) to the hub's Cloudflare Pages site at `/play/tree/`
(deployed on every merge to `main` that touches `tree/**`), and the albushra.app edge router serves it at
**https://tree.albushra.app** (`albushra-app/registry/apps.json`, entry `tree`, `listed: false` so it stays off the public catalog).

| File | What |
|---|---|
| `index.html`, `tree.css`, `tree.js` | The app: tree scene with pan/pinch-zoom, golden lineage lines, person sheet, photo album, events (birthdays + remembrance days with Google Calendar / .ics reminders), family list, edit mode. |
| `data.js` | Seed data and offline fallback. The live data is in Supabase. |
| `ambience.js` | Living forest: real Riyadh time of day (dawn → night) and weather (clear, cloudy, fog, rain, storm, dust) from Open-Meteo drive the sky, light, clouds, rain, fireflies, birds and butterflies; synthesized sounds (birds, doves, wind, rain, thunder, crickets, owl) with a mute button. Preview: tap the weather chip, or `?time=night&wx=rain`. |
| `scene/` | `tree.webp` (main photo, sky cut out), `forest.webp` (the surrounding forest, 3600×1080 world at 2/3 scale), cloud sprites. Rebuild with `python3 tools/build_scene.py tools/source-tree.webp scene`. |
| `icon-*.png`, `og.jpg`, `manifest.webmanifest` | Icons and PWA (add to home screen). |
| `supabase/schema.sql` | Tables `tree_people`, `tree_photos`, `tree_secrets` and the PIN-checked write functions (applied to the Supabase project `fazat-dam`). |

Security: anyone with the link can view. Every change goes through a `SECURITY DEFINER` function that checks
the family PIN (bcrypt hash, never readable by clients); 10 wrong PINs lock editing for 10 minutes.
The PIN can be changed from inside the app (lock button → «تغيير رمز التعديل»).

Photos are resized in the browser (main photo 360 px, album ≤ 1400 px JPEG) and stored in the database.

Credits: weather data by [Open-Meteo.com](https://open-meteo.com/) (CC BY 4.0). Clouds and all sounds are generated (no third-party assets).
