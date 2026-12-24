# Sorting photos sent from the phone

Drape can hand photos to Claude Code for sorting when there is no API key. The phone app packs the photos into one
file; the owner saves it to the shared folder `drape-inbox` (next to this repository, in OneDrive, never inside it);
a Claude session reads the photos and writes a results file there; the app imports it.

## Steps for the session that sorts

1. From the `drape` folder run `node tools/inbox.mjs unpack`. Each to-sort file becomes `../drape-inbox/<batch>/`
   with `photo-1.jpg`, `photo-2.jpg`, …, `manifest.json` and `closet.txt` (the owner's closet: id | name | category |
   type | colours | fabric | pattern).
2. Look at every photo (read the image files) and write `../drape-inbox/<batch>/labels.json`, in the format below.
3. Run `node tools/inbox.mjs pack <batch>`. It checks the words against the app's own lists and writes
   `../drape-inbox/drape-sorted-<batch>.json`. Fix whatever it reports and run it again.
4. Tell the owner the results file is ready: on the phone, Today → "Import results" → pick that file.

Never copy anything from `drape-inbox` into this repository, and never commit it: the photos are personal.

## What to file

The same rules the app gives Claude when it reads a photo itself (`SCAN_SYSTEM` in `js/ai.js`): one entry per separate
wearable piece of the main person; leave out other people, underwear not meant to be seen, and pieces that are
mostly hidden. A landscape or a photo with no clear outfit gets `"kind": "no_clothing"` and no items.

## labels.json

A list with one entry per photo:

```json
[
  { "photo": 1, "kind": "outfit_worn", "outfit": "Linen shirt and chinos",
    "items": [
      { "name": "White linen shirt", "category": "tops", "type": "Shirt", "colors": ["white"], "hex": "#f4f1ea",
        "pattern": "Solid", "fabric": "Linen", "seasons": ["Spring", "Summer"], "occasions": ["Casual", "Travel"],
        "formality": 2, "warmth": 1, "brand": "", "box": [0.30, 0.18, 0.74, 0.52], "same_as": "", "confidence": "high" }
    ] },
  { "photo": 2, "kind": "no_clothing", "items": [] }
]
```

- `kind`: `single_item`, `outfit_worn`, `several_items` or `no_clothing`. `outfit`: a short name when it is a look.
- `name`: 2 to 5 words, colour first, sentence case, no brand.
- `category`, `type`, `colors`, `pattern`, `fabric`, `seasons`, `occasions`: only words from `js/taxonomy.js`
  (`type` may be another short noun when none of the usual ones fits). `colors`: main colour first, at most three.
- `hex`: the main colour as seen on the fabric. `formality` and `warmth`: 1 to 5.
- `box`: `[x1, y1, x2, y2]` as fractions of the photo (0 to 1), tight around the piece.
- `same_as`: when the piece is clearly one the owner already has, its id from `closet.txt`; when it is the same piece
  as in an earlier photo of this batch, `"photo/item"` counted from 1 (for example `"1/2"`); otherwise empty. The app
  asks the owner to confirm every match.
