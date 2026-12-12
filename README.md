# Pokédex Collector's Binder (PWA)

A phone-first, installable, offline Pokémon TCG binder that anyone can use. Each person's binder is saved
only on their own device. On first launch people choose **Start an empty binder** or **Load the sample
collection** (a real 55-card binder with photos, values, PSA 8/9/10 prices and notes).

- **Vite + React**, no backend. Data lives in IndexedDB on each device (localStorage fallback).
- **Offline:** the app shell and all bundled card photos are precached by a service worker.
- **Installable** on iPhone, iPad and Android home screens, with safe-area padding for notches and home bars.

---

## 1. Run it locally

You need [Node.js 20 or newer](https://nodejs.org).

```bash
npm install
npm run dev          # http://localhost:5173 (also on your Wi-Fi IP, for testing on a phone)
npm run build        # production build in dist/
npm run preview      # serve dist/ to test offline/PWA behaviour
```

The service worker only runs in `build` + `preview` (or a deployed site), not in `dev`.

## 2. What's in the box

```
src/
  data/initialCards.js   ← your seed catalogue (55 cards) + imports of their photos
  data/emptySeed.js      ← swapped in for the blank starter build
  assets/cards/*.jpg     ← card photos (001.jpg … 055.jpg)
  lib/collection.js      ← card schema, layout, import/export, photo resizing
  lib/storage.js         ← IndexedDB save/load, persistent-storage request
  components/            ← Cover, Binder, CardDetail, CardForm, DataSharing, Modal
  App.jsx, main.jsx, styles.css
public/icons/            ← app icons (any + maskable + Apple touch icon)
vite.config.js           ← PWA manifest, offline caching, starter-build switch
```

### First launch and the sample collection

On first launch the app checks IndexedDB. **Only if nothing has been saved on that device yet** does it
show the welcome screen: start empty, load the sample collection from `src/data/initialCards.js`, or
import a backup file. After that, the person's own binder (owned counts, notes, prices, new cards,
photos) is what loads every time; redeploying never overwrites it.

### In the app

- **Binder:** one page at a time in portrait, a two-page spread with rings in landscape and on tablets.
  Swipe or use Prev / Next. Tabs sort by All cards (your pocket order), By type, High value and By set. 🔍 searches.
- **Tap a card** to see full details, change the owned count with − / +, edit, or remove it.
- **＋** adds a card with an optional photo (camera or library). Photos are shrunk to binder size before saving.
- **⚙︎ Data & Sharing:**
  - **Export my binder:** a JSON backup. Leave "Include card photos" on so it opens on any copy of the app.
  - **Export blank template:** an empty binder JSON (with a sample card schema) to give to someone.
  - **Import JSON file:** preview first, then **Replace my binder** or **Add to my binder**.
  - **Load sample collection:** replaces the binder with the sample cards (asks first; offers a backup).
  - **Reset to blank binder:** clears everything. You must type `RESET`, and it offers a backup first.
  - **Currency:** USD by default.

## 3. Build a fresh starter edition for other people

The starter edition skips the welcome screen, opens with an empty binder and **does not contain the
sample cards or photos at all**: the seed module is swapped for `emptySeed.js` at build time.

```bash
npm run build:starter          # uses .env.starter → VITE_BLANK_STARTER=true
```

Or set the variable yourself: `VITE_BLANK_STARTER=true npm run build`
(Windows PowerShell: `$env:VITE_BLANK_STARTER="true"; npm run build`).

To host both editions, deploy the same repo twice (e.g. two Vercel projects), adding the environment
variable `VITE_BLANK_STARTER=true` to the starter one.

---

## 4. Deploy free over HTTPS

PWAs must be served over HTTPS to install. Both options below are free and include HTTPS.

### Option A: Vercel (easiest)

1. Create a free account at [github.com](https://github.com) and a new **empty** repository, e.g. `pokedex-binder`.
2. Upload this folder to it. Either:
   - **No tools:** on the new repo page choose **uploading an existing file**, then drag in everything in
     this folder **except** `node_modules` and `dist` (include the hidden `.github` folder, `.env.starter`
     and `.gitignore`; on a Mac press ⌘⇧. in Finder to show hidden files). Commit.
   - **Git:**
     ```bash
     git init && git add . && git commit -m "Pokédex binder PWA"
     git branch -M main
     git remote add origin https://github.com/<you>/pokedex-binder.git
     git push -u origin main
     ```
3. Sign in at [vercel.com](https://vercel.com) with GitHub → **Add New… → Project** → import the repo.
4. Vercel detects Vite. Leave the defaults (build `npm run build`, output `dist`) and click **Deploy**.
5. You get a URL like `https://pokedex-binder.vercel.app`. Every push to `main` redeploys.

*Starter edition on Vercel:* import the same repo as a second project and, before deploying, add
**Environment Variable** `VITE_BLANK_STARTER` = `true`.

### Option B: GitHub Pages

1. Push the folder to a GitHub repo as in steps 1–2 above (the `.github/workflows/deploy.yml` file must be included).
2. In the repo: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
3. Go to **Actions**, open **Deploy to GitHub Pages**, and run it (it also runs on every push to `main`).
4. Your site appears at `https://<you>.github.io/<repo>/`. The workflow sets `BASE_PATH` to the repo name automatically.

*Starter edition on Pages:* **Settings → Secrets and variables → Actions → Variables → New repository
variable** `BLANK_STARTER` = `true`, then re-run the workflow.

> The sample collection (your cards and photos) is public on the site and in a public repo. To keep it
> private instead, build with `VITE_BLANK_STARTER=true` and load your own cards with Import JSON.

---

## 5. Install on your phone

Open your deployed `https://` link (not `localhost`).

### iPhone / iPad (Safari)

1. Open the link in **Safari**.
2. Tap the **Share** button (the square with an up arrow; on newer iOS it may sit under the **•••** menu).
3. Scroll and tap **Add to Home Screen**. If you see **Open as Web App**, keep it on.
4. Tap **Add**. Launch it from the new **Pokédex** icon; it opens full-screen and works offline.

On iOS 16.4 and later you can also do this from Chrome or Edge via their Share menu.

### Android (Chrome)

1. Open the link in **Chrome**.
2. Tap **Install** in the banner, or the **⋮** menu → **Install app** (older versions: **Add to Home screen**).
3. Confirm. The app appears on your home screen and in the app drawer.

Samsung Internet: menu **≡** → **Add page to** → **Home screen**.

### Good to know

- **Each device (and on iPhone, the home-screen app vs. a Safari tab) keeps its own copy** of the binder,
  and each one shows the welcome screen once. To carry edits from one place to another, use
  **Export my binder** there and **Import JSON → Replace my binder** here.
- **Back up now and then.** Data stays on the device; deleting the app or clearing browser data deletes it.
  The app asks the browser to protect its storage, but an exported JSON in Files, Drive or iCloud is the real safety net.
- **Updates:** after you push a change, the installed app picks it up the next time it's opened
  (sometimes it takes one extra close and reopen). Your saved binder is untouched.

## 6. Card JSON format

```json
{
  "app": "pokedex-binder",
  "schema": 1,
  "currency": "USD",
  "cards": [
    {
      "id": "005", "name": "Pikachu EX", "pokemon": "Pikachu", "type": "Lightning",
      "set": "XY Black Star Promos (Red & Blue Collection)", "number": "XY124",
      "rarity": "Promo", "variant": "Full Art Holo EX", "language": "English",
      "condition": "NM (assumed)", "qty": 1, "value": 265,
      "psa8": 897, "psa9": 2525, "psa10": 10242, "psaNote": "",
      "priced": "2026-12-09", "source": "PriceCharting", "note": "",
      "page": 1, "slot": 5, "image": "seed:005"
    }
  ]
}
```

`type` is one of Grass, Fire, Water, Lightning, Psychic, Fighting, Darkness, Metal, Dragon, Fairy, Colorless.
`image` may be `null`, `seed:<id>` (a bundled photo), an `https://` link, or a `data:image/…` URL.
Imports are checked and cleaned; missing ids or clashing pockets are fixed automatically.
