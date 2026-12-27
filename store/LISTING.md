# Google Play page

Copy these into Play Console. The name in the app itself is `appTitle` in `android/gradle.properties`. The pictures are in this folder; `node tools/store-images.mjs` makes them again from the real app.

## Name and text

**App name** (max 30)

    Drape: Wardrobe & Outfits

**Short description** (max 80)

    Your closet on your phone: scan clothes, plan outfits. Private, works offline.

**Full description** (max 4000)

    Know what you own, and what to wear today.

    Drape turns your clothes into a tidy closet on your phone. Take a photo of a piece, or of yourself in an outfit, and it is named, sorted and cut out for you.

    SCAN YOUR CLOTHES
    • Photograph one piece, or a whole outfit at once
    • Type, colour, fabric and pattern are filled in for you, and you can change everything
    • Pick photos you already have, or share them from your gallery
    • Asks before adding something you already own

    GET DRESSED
    • An outfit for today from your own clothes, with the reasons why it works
    • Build outfits by shuffling tops, bottoms, layers and shoes
    • Plan the week ahead

    GET MORE FROM WHAT YOU HAVE
    • See what you wear often and what is waiting to be worn
    • Cost per wear for every piece
    • Your closet by colour

    PRIVATE BY DESIGN
    The recognition runs on your phone. The app has no permission to use the internet, so your photos cannot leave it. No account, no ads, no tracking and nothing to buy.

    GOOD TO KNOW
    Recognition is a helper, not a judge: types are usually right, fabrics are a good guess. Reading a photo takes a few seconds, longer on older phones. The app is large because everything it needs is inside.

**What's new** (first version)

    The first version: scan your clothes, build outfits, plan your week.

## Settings

| Question | Answer |
|---|---|
| Default language | English (United States) |
| App or game | App |
| Free or paid | Free (cannot be changed to paid later) |
| Category | Lifestyle |
| Contact email | smallnestapps@gmail.com |
| Website | https://shuji1310.github.io/drape/ |
| Privacy policy | https://shuji1310.github.io/drape/privacy.html |

## Pictures

- Icon: `icon.png`
- Feature graphic: `banner.png`
- Phone screenshots: `1-today.png` to `7-stats.png`, in that order

## App content questions

Read them before you send them in: you sign these answers, not me.

- **Ads:** No.
- **Sign-in details:** everything works without signing in.
- **Target audience:** 13-15, 16-17 and 18+. Not under 13: that adds the extra rules for children's apps.
- **Advertising ID:** No.
- **News, health, financial, government app:** No to all.
- **Content rating:** no violence, sex, swearing, drugs, gambling, chat between users, location sharing or purchases.
- **Data safety:** "Does your app collect or share any of the required user data types?" No.
  - Why: collecting means sending data off the phone. The app has no internet permission. Photos are read on the phone only.
- **Camera permission:** only used on the Scan screen to photograph clothes. No photo or video library permission is asked: people pick photos with the phone's own picker.
- **AI-generated content:** No. The app recognises clothes; it does not generate text, pictures or sound.

## Order of work

1. Create the app in Play Console with the name above. Keep "Play App Signing" on (the standard).
2. Fill in the store page and the app content questions.
3. Testing > Closed testing: upload the `.aab` from the GitHub run "Store build", add the testers, send it for review.
4. At least 12 testers must stay opted in for 14 days in a row. The testers of Shqipe can test this app too, but they must join it separately.
5. Dashboard > Apply for production.

## Message for testers

    Hi! I made a second app: it turns your clothes into a closet on your phone and suggests outfits. Google again wants at least 12 people to test it for 14 days before it can go public. Could you help?
    1. Open the link I send you on your Android phone and tap "Become a tester".
    2. Install the app and scan a few pieces of clothing. Your photos stay on your phone.
    3. Keep it installed for at least 14 days and open it now and then. Tell me what is unclear, wrong or slow, and which phone you have.
    It is free and has no ads. Thank you!
