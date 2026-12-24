# Drape

A wardrobe app for the phone: scan your clothes with the camera, keep them in a catalogue you can filter by colour, fabric, season and occasion, combine them into outfits, and get a suggestion for what to wear today.

**Open it:** https://shuji1310.github.io/drape/ (on a phone, use the browser's "Add to home screen" to install it).

- Photos and data stay on your device. Nothing is stored on a server.
- Background removal runs on the device.
- Automatic recognition of a scanned piece uses the Claude API with your own key, entered in Settings.

Run it locally with `node server.mjs`, then open http://localhost:5195. Add `?sample` to start with the sample closet.

Third-party parts and photo credits: see `NOTICE.md` and `sample/CREDITS.md`.
