# Star map app (working title: Starloom)

A sky map for phones: point the phone at the sky and see the stars, constellations (lines and drawn figures), planets, the Moon, satellites and the Milky Way for your place and time. Tap anything for details and a full article, search, get guided to an object, travel in time, and learn the sky with short lessons. English and Hebrew today; built so more languages and paid tiers can be added later.

It is a web app (Vite + React + three.js). The same code runs in a browser, as a home-screen app, and inside native iOS/Android shells made with Capacitor for the App Store and Google Play.

## Layout

| Path | What it is |
|---|---|
| `app/` | The app. `src/core` (astronomy, state, languages, purchases, content), `src/sky` (WebGL renderer), `src/ui` (screens) |
| `app/public/data`, `app/public/art` | Built catalogues, Milky Way texture and constellation figures the app loads |
| `app/public/content` | Articles, photos and lessons per language |
| `app/scripts` | `build-data.mjs` (catalogues), `exr2raw.mjs` (Milky Way texture), `make-icons.cjs` |
| `tools/fetch-content.mjs` | Downloads Wikipedia articles and photos for the bundled objects |
| `data/`, `art/` | Source catalogues and artwork the scripts read |
| `design/` | Mock-up sources |
| `store/` | Store listing: texts in English and Hebrew (`listing.md`), ready screenshots, and the scripts that make them |
| `.github/workflows/deploy.yml` | Builds and publishes the web app to GitHub Pages; refreshes satellite orbits daily |

## Run it

```
cd app
npm install
npm run dev        # open the printed address; /dev-sky.html shows only the sky
npm run build      # type-check and build into app/dist
```

Compass, gyroscope, GPS and camera need a secure (https) page or the installed app. On a desktop browser the app falls back to dragging and a city list.

## Put it on a phone

**Home-screen app (fastest):** after a push to `main`, GitHub Pages serves the build (enable it once under repository Settings → Pages → Source: GitHub Actions). Open the address in Safari or Chrome and choose "Add to Home Screen".

**Store apps:** on a Mac with Xcode (or a cloud build service) and Android Studio:

```
cd app
npm run build
npx cap add ios && npx cap add android     # first time only
npx cap sync
npx cap open ios                           # or: npx cap open android
```

Before the first upload set your own `appId` in `app/capacitor.config.ts`, and add the usage texts iOS requires for location, motion and camera (`NSLocationWhenInUseUsageDescription`, `NSMotionUsageDescription`, `NSCameraUsageDescription`) plus the matching Android permissions.

## Add a language

1. Copy `app/src/core/i18n/en.ts` to `<code>.ts` and translate the values. TypeScript reports any missing key.
2. Register it in `LANGS` in `app/src/core/i18n/index.ts` (name, direction, fonts).
3. Fetch articles for it: `node tools/fetch-content.mjs --langs en,he,<code>`, and add `app/public/content/<code>/lessons.json`.

Star, constellation and planet names for about twenty languages already ship in `app/public/data`. Anything missing falls back to English, and articles that are not bundled are read live from Wikipedia in the user's language.

## Paid tiers

The free tier includes unlimited search and guidance, the nightly tour, the first two stops of themed tours, seven lessons and a seven-day practice path, weekly challenges, the nightly widget, current planetary positions and size comparisons. Starloom Plus opens the rest, and names for stars are sold one at a time. Every sellable feature is named in `app/src/core/entitlements.ts` and checked through `can()` / `withFeature()`; naming products are in `app/src/core/naming.ts`. Native builds connect to RevenueCat. Only the development server uses the local purchase simulator. Product ids, prices and store texts are listed in `store/listing.md`. A second kind of name, public and one per star, is built behind a switch that is off (`app/src/core/registry.ts`, `store/public-names.md`).

## Data and licences

- Stars, constellation lines, Messier objects, names: Hipparcos via [d3-celestial](https://github.com/ofrohn/d3-celestial) (BSD-3-Clause).
- Star distances and absolute magnitudes for the flight to the stars (`app/public/data/space.bin`, built by `app/scripts/build-space.mjs`): the [HYG database](https://github.com/astronexus/HYG-Database) v4.0 by David Nash (CC BY-SA 4.0; the derived file stays under the same licence), from Hipparcos parallaxes.
- Earth day and night maps for the flight (`app/public/data/3d/earth*.jpg`): Solar System Scope (CC BY 4.0), as resized in the three.js examples.
- Constellation figures: Johan Meuris, from [Stellarium](https://stellarium.org) (Free Art License). Credit is required, and modified versions stay under the same licence.
- Milky Way panorama: NASA Scientific Visualization Studio, Deep Star Maps 2020.
- Articles and photos: Wikipedia and Wikimedia Commons contributors (CC BY-SA 4.0 for text; each photo's licence is in `app/public/content/credits.json`).
- Satellite orbits: [CelesTrak](https://celestrak.org). Calculations: [Astronomy Engine](https://github.com/cosinekitty/astronomy) and satellite.js (MIT).

The in-app credits live on one screen, About and credits (`app/src/ui/AboutScreen.tsx`, the `about.*` strings and `credits.json`).

### First-sighting usability tests

Start a fresh browser profile on the Vite development server with `/?pilot`. This starts a local test session, including startup time. Choose a visible target with the live clock and confirm the sighting on the object sheet or after sensor alignment. Settings shows the elapsed time for each milestone. Automatic alignment never confirms a sighting. Use `/?pilot=off` to clear the test. Production builds disable this mode. The test uses session storage only and sends no telemetry. For a moderated study count confirmed first sightings within 120 seconds over all fresh starts, including people who stopped early.

### Home screen widgets

The native apps generate recommendations on foreground use and share only rendered text, object IDs, images and validity windows with their widgets. The Android receiver reads this cache on system refresh. The iOS Night extension reads the same format through the App Group `group.app.starloom.skymap`. Enable that group for both `app.starloom.skymap` and `app.starloom.skymap.Night` in the Apple developer team before distribution. Check small and medium sizes, both languages, opening the featured object, and a Plus downgrade on devices. A weather update needs a foreground visit. Network access is unnecessary for the default weekly batch.
