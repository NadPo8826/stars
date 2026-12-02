# Starloom – store listing

Everything to paste into App Store Connect and Google Play Console, in English and Hebrew.
Texts in code blocks are final wording, and each one is checked against the store's length limit by `store/check-listing.py`.

**Open items before submitting** (marked `TODO` below):

1. Publisher / seller name, as it should appear in the stores and in the terms.
2. A public contact email (it is shown in both stores and on the terms and privacy pages).
3. Governing law for the terms of use.
4. A support page address (Apple requires one). The simplest is a short page on the same site once the contact email exists.
5. The terms and the privacy policy are drafts and should be read by a lawyer before launch.
6. The privacy answers describe the app as planned for launch (RevenueCat + our naming service). Re-check them when stage 4 is built.

---

## 1. Basics

| Field | Value |
|---|---|
| Bundle id / package name | `app.starloom.skymap` (placeholder in `app/capacitor.config.ts`; it cannot change after the first upload) |
| Primary language | English (U.S.), plus a Hebrew localisation |
| Countries | All countries and regions, in both stores |
| Who sees which page | A phone set to Hebrew gets the Hebrew page (name, texts, pictures). Every other phone gets the English page |
| Hebrew in the English page | Not mentioned, by the owner's decision (2 Dec 2026): the English texts and pictures say nothing about Hebrew. The Hebrew page says "בעברית ובאנגלית" |
| Languages row on the App Store page | Open decision for the native build. Declaring Hebrew in the iOS build (`CFBundleLocalizations` with `he`, `he.lproj`) makes Apple print "Languages: English, Hebrew" on every country's page. Leaving it out keeps that row English-only; the app then has to read the phone's language through the Capacitor Device plugin, and the two iOS permission pop-ups stay in English for Hebrew users. Google Play shows no such row |
| Category (Apple) | Primary: Education. Secondary: Reference |
| Category (Google Play) | Education |
| Price | Free, with in-app purchases |
| Devices (Apple) | iPhone only for the first version (otherwise iPad screenshots and an iPad layout check are required) |
| Privacy policy URL | https://nadpo8826.github.io/stars/privacy.html |
| Terms of use URL | https://nadpo8826.github.io/stars/terms.html |
| Support URL | TODO |
| Marketing URL (optional) | https://nadpo8826.github.io/stars/ |
| Copyright | TODO: `© 2026 <publisher name>` |

If Starloom gets its own domain, move the three URLs there before the first submission: the stores show them publicly.

---

## 2. Texts – English

App name (Apple and Google Play, 30):

```text max=30
Starloom: Night Sky Map
```

Subtitle (Apple, 30):

```text max=30
Stars, planets, constellations
```

Short description (Google Play, 80):

```text max=80
A beautiful live map of the night sky: stars, planets and constellations.
```

Promotional text (Apple, 170; can be changed at any time without a new version):

```text max=170
See what is in the sky tonight, find any star by pointing your phone, and take a guided tour of the best sights, read aloud if you like.
```

Keywords (Apple, 100; words already in the name and subtitle are left out on purpose, Apple counts them anyway):

```text max=100
astronomy,stargazing,chart,moon,telescope,space,AR,name,ISS,satellite,zodiac,galaxy,nebula,tonight
```

Description (Apple and Google Play, 4000):

```text max=4000
Starloom turns your phone into a window on the night sky. Hold it up, and the stars, planets and constellations appear exactly where they are, with their names, their drawings and their stories.

THE SKY AS IT IS RIGHT NOW
• A live map of the sky for your place and time: more than 40,000 stars, all 88 constellations, the planets, the Moon and the Milky Way
• Point the phone in any direction and the map follows
• Constellation lines and classic drawn figures
• Zoom in to reveal fainter stars, galaxies and nebulae
• Red night mode that keeps your eyes used to the dark

FIND ANYTHING
• Search for a star, a planet or a constellation, and an arrow guides you to it in the real sky
• Camera view: the star map laid over the real sky (Plus)

WHAT TO SEE TONIGHT
• The Tonight page: which planets are up, what the Moon is doing, and what is most worth a look
• A stargazing forecast: cloud and moonlight, summed up in one clear line
• A guided tour of tonight's best sights, read aloud if you like
• Visible passes of the International Space Station (Plus)
• Coming up: meteor showers, eclipses and planets at their brightest

TRAVEL IN TIME (Plus)
See the sky on any night, past or future. Watch the planets wander, the Moon change and the seasons turn.

LEARN THE SKY
• 18 short lessons, from finding the North Star to reading the colours of the stars
• More than 50 myths and legends behind the constellations
• A page for every object, with facts, photographs and a full article

NAME A STAR
Give a star, a constellation, a planet or even the Moon a name of your own, and send it as a gift with a personal certificate. The name appears on your Starloom sky map and for everyone you share it with.
Names live inside Starloom. They are not official astronomical names and they do not give ownership of anything in the sky.

MADE WITH CARE
• No account, no advertising, no tracking

STARLOOM PLUS
Starloom is free to use. Plus adds the camera view, time travel, the full tour of tonight's sky, the hour-by-hour stargazing forecast, Space Station pass times, full articles, every lesson, and search and guided finding with no daily limit.
Plus is available for a month, for a year, or once and forever. Monthly and yearly plans renew automatically unless they are cancelled at least 24 hours before the end of the current period. You can manage or cancel them at any time in your store account settings.

Terms of use: https://nadpo8826.github.io/stars/terms.html
Privacy policy: https://nadpo8826.github.io/stars/privacy.html
```

Release notes for the first version (Google Play asks for them, 500):

```text max=500
The first version of Starloom.
```

---

## 3. Texts – Hebrew

App name (30):

```text max=30
Starloom: מפת שמי הלילה
```

Subtitle (Apple, 30):

```text max=30
כל כוכב בשמיים, עם הסיפור שלו
```

Short description (Google Play, 80):

```text max=80
מפה חיה ויפה של שמי הלילה: כוכבים, כוכבי לכת וקבוצות כוכבים.
```

Promotional text (Apple, 170):

```text max=170
גלו מה רואים הלילה בשמיים, מצאו כל כוכב בהפניית הטלפון, וצאו לסיור מודרך בין הדברים הכי יפים, גם בהקראה.
```

Keywords (Apple, 100):

```text max=100
כוכבים,אסטרונומיה,קבוצות,כוכבי לכת,ירח,מפת כוכבים,חלל,טלסקופ,מזלות,לוויינים,גלקסיה,שם לכוכב,צדק
```

Description (4000):

```text max=4000
Starloom הופכת את הטלפון לחלון אל שמי הלילה. מרימים אותו, והכוכבים, כוכבי הלכת וקבוצות הכוכבים מופיעים בדיוק במקום שבו הם נמצאים, עם השמות, הציורים והסיפורים שלהם.

השמיים כמו שהם עכשיו
• מפה חיה של השמיים לפי המקום והשעה שלכם: יותר מ־40,000 כוכבים, כל 88 קבוצות הכוכבים, כוכבי הלכת, הירח ושביל החלב
• מפנים את הטלפון לכל כיוון, והמפה זזה איתו
• הקווים והציורים הקלאסיים של קבוצות הכוכבים
• מתקרבים, ומתגלים כוכבים חלשים יותר, גלקסיות וערפיליות
• ראיית לילה באדום, כדי שהעיניים יישארו רגילות לחושך

למצוא כל דבר
• מחפשים כוכב, כוכב לכת או קבוצת כוכבים, וחץ מכוון אתכם אליו בשמיים האמיתיים
• תצוגת מצלמה: מפת הכוכבים על השמיים האמיתיים (Plus)

מה רואים הלילה
• עמוד ״הלילה״: אילו כוכבי לכת נראים, מה מצב הירח, ומה הכי שווה לראות
• תחזית תנאי צפייה: עננים ואור ירח, בשורה אחת ברורה
• סיור מודרך בין הדברים הכי יפים שרואים הלילה, גם בהקראה
• המעברים הנראים של תחנת החלל הבינלאומית (Plus)
• מה צפוי בקרוב: מטרי מטאורים, ליקויים וכוכבי לכת בשיא הבהירות

מסע בזמן (Plus)
השמיים בכל לילה, בעבר או בעתיד. ראו איך כוכבי הלכת נודדים, הירח משתנה והעונות מתחלפות.

להכיר את השמיים
• 18 שיעורים קצרים, מאיך מוצאים את כוכב הצפון ועד מה מספר הצבע של כוכב
• יותר מ־50 מיתוסים ואגדות שמאחורי קבוצות הכוכבים
• עמוד לכל עצם, עם נתונים, תמונות וערך מלא

שם לכוכב
תנו לכוכב, לקבוצת כוכבים, לכוכב לכת או אפילו לירח שם משלכם, ושלחו אותו במתנה עם תעודה אישית. השם מופיע במפת השמיים שלכם ב־Starloom, ואצל כל מי שתשתפו איתו.
השמות חיים בתוך Starloom. הם לא שמות אסטרונומיים רשמיים, והם לא מקנים בעלות על שום דבר בשמיים.

נעשה באהבה
• בלי חשבון, בלי פרסומות, בלי מעקב
• בעברית ובאנגלית

Starloom Plus
השימוש ב־Starloom חינם. Plus מוסיף את תצוגת המצלמה, המסע בזמן, הסיור המלא בשמי הלילה, תחזית הצפייה לפי שעות, זמני המעבר של תחנת החלל, הערכים המלאים, כל השיעורים, וחיפוש והכוונה בלי הגבלה יומית.
אפשר לקנות Plus לחודש, לשנה, או פעם אחת לתמיד. מינוי חודשי ומינוי שנתי מתחדשים אוטומטית, אלא אם מבטלים אותם לפחות 24 שעות לפני סוף התקופה. אפשר לנהל או לבטל אותם בכל רגע בהגדרות החשבון בחנות.

תנאי שימוש: https://nadpo8826.github.io/stars/terms.html
מדיניות פרטיות: https://nadpo8826.github.io/stars/privacy.html
```

Release notes for the first version:

```text max=500
הגרסה הראשונה של Starloom.
```

---

## 4. Screenshots

Eight screens, in this order (Google Play takes at most eight, Apple ten). Ready-made images are in `store/screenshots/`:

- `apple/en`, `apple/he` – 1290 × 2796 (iPhone 6.7" / 6.9" slot, the only size Apple needs for an iPhone-only app)
- `play/en`, `play/he` – 1080 × 2160
- `play/feature-en.jpg`, `play/feature-he.jpg` – the 1024 × 500 feature graphic Google Play requires
- The store icons are `app/public/icon-512.png` (Google Play) and the 1024 × 1024 icon made at the native-build stage (Apple).

| # | Screen | Caption (English) | Caption (Hebrew) |
|---|---|---|---|
| 1 | The sky, Orion | Point your phone at the sky | כוונו את הטלפון אל השמיים |
| 2 | Object page | Every light has a story | לכל נקודת אור יש סיפור |
| 3 | Tonight | Know what to look for tonight | מה רואים הלילה |
| 4 | Sky tour | A guided tour of tonight's sky | סיור מודרך בשמי הלילה |
| 5 | Time travel | Travel through time | מסע בזמן |
| 6 | Certificate | Name a star | תנו שם לכוכב |
| 7 | Learn | Get to know the sky | להכיר את השמיים |
| 8 | Night vision | Easy on your eyes in the dark | לא מסנוור בחושך |

Each picture also carries a second, smaller line under the caption (the wording is in `store/frame-shots.js`).
The pictures come from the real app (`store/make-shots.js` captures them, `store/frame-shots.js` adds the caption and frame), so they can be made again after any change to the app.

---

## 5. In-app purchases

Product ids are the ones the app already uses (`app/src/core/entitlements.ts`, `app/src/core/naming.ts`). Prices are the US prices; let each store work out the other countries from them.

| Product id | Type (Apple) | Type (Google Play) | Price |
|---|---|---|---|
| `starloom_plus_monthly` | Auto-renewable subscription, 1 month, group "Starloom Plus" | Subscription, monthly base plan | $1.99 |
| `starloom_plus_yearly` | Auto-renewable subscription, 1 year, group "Starloom Plus" | Subscription, yearly base plan | $7.99 |
| `starloom_plus_lifetime` | Non-consumable | One-time product (not consumed) | $19.99 |
| `starloom_star_faint` | Consumable | One-time product (consumed) | $4.99 |
| `starloom_star_bright` | Consumable | One-time product (consumed) | $9.99 |
| `starloom_star_famous` | Consumable | One-time product (consumed) | $19.99 |
| `starloom_constellation` | Consumable | One-time product (consumed) | $24.99 |
| `starloom_planet` | Consumable | One-time product (consumed) | $29.99 |
| `starloom_moon` | Consumable | One-time product (consumed) | $39.99 |

Notes:

- In the Apple subscription group put the yearly plan at level 1 and the monthly plan at level 2, so moving from monthly to yearly counts as an upgrade.
- The naming products are consumable because each purchase names one object and can be repeated. The stores do not restore consumables, so the record of who named what is kept by our naming service (stage 4).
- On Google Play create two subscriptions with exactly these ids, each with one base plan. That keeps the ids identical in both stores.

Display names (30) and descriptions (Apple allows 45), English:

```text max=30 each
Plus for a month
Plus for a year
Plus forever
Name a star
Name a bright star
Name a famous star
Name a constellation
Name a planet
Name the Moon
```

```text max=45 each
Everything in Starloom Plus, month by month
Everything in Starloom Plus, for a full year
Everything in Starloom Plus, paid once
Your own name for a star, inside Starloom
Your own name for a bright star, in Starloom
Your own name for a famous star, in Starloom
Your own name for a constellation in Starloom
Your own name for a planet, inside Starloom
Your own name for the Moon, inside Starloom
```

Display names and descriptions, Hebrew (same order):

```text max=30 each
Plus לחודש
Plus לשנה
Plus לתמיד
שם לכוכב
שם לכוכב בהיר
שם לכוכב מפורסם
שם לקבוצת כוכבים
שם לכוכב לכת
שם לירח
```

```text max=45 each
כל מה שיש ב־Starloom Plus, מחודש לחודש
כל מה שיש ב־Starloom Plus, לשנה שלמה
כל מה שיש ב־Starloom Plus, בתשלום אחד
שם משלכם לכוכב, בתוך Starloom
שם משלכם לכוכב בהיר, בתוך Starloom
שם משלכם לכוכב מפורסם, בתוך Starloom
שם משלכם לקבוצת כוכבים, בתוך Starloom
שם משלכם לכוכב לכת, בתוך Starloom
שם משלכם לירח, בתוך Starloom
```

Public names (one per star, seen by every user) are built but switched off, and their three products must not be created yet. See `store/public-names.md`.

Apple also asks for a screenshot of each purchase screen for review: the Plus screen for the three Plus products and the naming screen for the rest (taken at the native-build stage, from the real build).

---

## 6. Permission texts (iOS `Info.plist`)

English:

```text
NSLocationWhenInUseUsageDescription = Starloom uses your location to draw the sky as it looks from where you are. You can pick a city instead.
NSMotionUsageDescription = Starloom uses your phone's motion sensors so the sky map follows the direction you point the phone.
NSCameraUsageDescription = Starloom uses the camera to show the star map over the real sky. The picture is never recorded or sent.
NSPhotoLibraryAddUsageDescription = Starloom saves the certificate picture to your photos when you ask it to.
```

Hebrew (`he.lproj/InfoPlist.strings`):

```text
NSLocationWhenInUseUsageDescription = ‏Starloom משתמשת במיקום שלכם כדי לצייר את השמיים כפי שהם נראים מהמקום שבו אתם נמצאים. אפשר גם לבחור עיר.
NSMotionUsageDescription = ‏Starloom משתמשת בחיישני התנועה של הטלפון כדי שמפת השמיים תעקוב אחרי הכיוון שאליו אתם מפנים אותו.
NSCameraUsageDescription = ‏Starloom משתמשת במצלמה כדי להציג את מפת הכוכבים על השמיים האמיתיים. התמונה לא מוקלטת ולא נשלחת.
NSPhotoLibraryAddUsageDescription = ‏Starloom שומרת את תמונת התעודה בתמונות שלכם כשאתם מבקשים זאת.
```

Android: `ACCESS_COARSE_LOCATION`, `ACCESS_FINE_LOCATION`, `CAMERA`, `INTERNET`. Also set `ITSAppUsesNonExemptEncryption = NO` in `Info.plist` (the app only uses ordinary HTTPS), which answers Apple's export-compliance question once.

---

## 7. Age rating and audience

- **Apple:** every content question "None" / "No". No unrestricted web access (the app shows only its own Wikipedia articles, not a browser), no chat, no advertising, no gambling. Expected rating: 4+. Do not tick "Made for Kids".
- **Google Play:** content-rating questionnaire in the "Reference, News or Educational" category, all answers "No". Expected rating: Everyone / PEGI 3.
- **Target audience (Google Play):** choose 13 and over. The app suits all ages, but naming a target audience under 13 brings in the Families policy and its extra requirements.
- **Names and dedications:** a name and its dedication are seen only by the buyer and by people the buyer sends the link to. There is no public list of names. Keep it that way in stage 4 and the "user-generated content" questions stay "No". If names ever become publicly visible, both stores require filtering, a way to report, and a way to block.
- **Ads:** No. **App access (Google Play):** all functionality is available without special access (there is no sign-in).
- **Content rights (Apple):** the app contains third-party content (Wikipedia text, NASA / ESA / ESO photographs, star catalogues), used under their licences and credited in Settings → Credits.

---

## 8. Privacy forms

These must match the privacy policy. They describe the launch state: purchases through RevenueCat, names through our naming service.

**Apple – App Privacy.** "Do you collect data from this app?" Yes.

| Data type | Why | Linked to the user | Used for tracking |
|---|---|---|---|
| Purchases → Purchase History | App Functionality (RevenueCat keeps the record of what was bought) | No | No |
| Location → Coarse Location | App Functionality (the stargazing forecast sends the position, rounded to about a kilometre, to MET Norway) | No | No |
| User Content → Other User Content | App Functionality (the name, dedication and sender name of a named star go to our naming service) | No | No |
| Identifiers → User ID | App Functionality (the random purchases identifier RevenueCat creates for the app) | No | No |

Nothing else is collected: no contact details, no precise location, no browsing or search history, no usage data, no diagnostics, no advertising data.
Declaring the coarse location is the careful answer, since the request goes straight from the phone to MET Norway. If weather is later routed through our own gateway without storing anything, it can be removed.

**Google Play – Data safety.** Collects data: Yes. Shares data with third parties: No (service providers working for the app do not count as sharing). Encrypted in transit: Yes. Account creation: none, so no account-deletion address is needed. Deletion requests: by email (see the privacy policy).

| Data type | Collected | Purpose | Required or optional |
|---|---|---|---|
| Location → Approximate location | Yes, processed ephemerally | App functionality | Optional |
| Financial info → Purchase history | Yes | App functionality | Optional |
| App activity → Other user-generated content | Yes | App functionality | Optional |
| Device or other IDs | Yes | App functionality | Required |

At stage 4, compare both tables with RevenueCat's own guidance for these forms, which lists exactly what their SDK sends with the settings we end up using.

---

## 9. Notes for App Review (Apple)

```text
Starloom is a sky map. No sign-in is needed: all features open straight after launch.

Sensors: the map follows the phone's direction after the motion permission is allowed. Without it, the map is moved by dragging. Location is optional: a city can be picked instead (Settings > Location).

Starloom Plus: an auto-renewable subscription (monthly or yearly) or a one-time lifetime purchase. The purchase screen opens from Settings, or from any Plus feature such as Camera view or Time travel. Terms of use and privacy policy links are on that screen and in Settings.

Naming ("Name a star"): a consumable purchase that lets the user attach a name of their own to a star, a constellation, a planet or the Moon. The name is a label inside Starloom only. It is shown on the buyer's sky map and to people the buyer shares a link with. The purchase screen, the certificate and the terms of use all state that the name is not an official astronomical name and gives no ownership or other rights. To try it: open any star, tap the naming button under its details, and use a sandbox account.

Content: articles come from Wikipedia and photographs from NASA, ESA and ESO, under their licences. Credits are listed in Settings > Credits.
```

A point to settle before submitting: in the app the naming button says "Buy this star" / "קנו את הכוכב הזה". A reviewer may read "buy" as a promise of ownership, even with the disclaimer next to it. "Name this star" / "תנו שם לכוכב הזה" is the wording the listing above uses, and it is the safer one for review.
