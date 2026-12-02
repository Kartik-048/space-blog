# ASTRONOMIA — Space & Deep Cosmos Review 🌌🔭

An autonomous digital astronomy magazine and space photography publication. Built with **Next.js (App Router)**, **TypeScript**, and **Tailwind CSS**, designed to look and feel like a high-end scientific periodical.

The magazine automatically fetches, normalizes, categorizes, and updates its content using free NASA/ESA APIs and live RSS feeds—requiring **zero manual daily publication**.

---

## Durable archives on Netlify

The archive is independent of visitors and of Netlify's temporary function filesystem.
`.github/workflows/archive.yml` runs every six hours and can also be run from the
repository's **Actions → Archive space content → Run workflow** menu. It commits
news feed text, source links, gallery metadata, APOD history and downloaded image
files to `database/` and `public/archive/`. Existing captures are retained when
feeds expire, an individual entry is malformed, or a source is unavailable.
The first push of the archive workflow also triggers a capture.
Feed catch-up follows up to ten RSS pages per source, stopping at previously
captured entries or repeated pages. Reaching the limit is reported explicitly.

The site uses those bundled captures on every deployment. `/news` searches and
paginates the full archive, `/news/[id]` shows the saved feed text, and `/archive`
links to saved news, photography and APOD history. Feed text can be an excerpt;
this does not mirror full publisher websites or download videos. Gallery assets
use NASA's actual asset lists and prefer display-sized images over very large
originals. Each image download is limited to 20 MB. Source and credit metadata
remain attached to the corresponding entries.

Successful captures are committed even when another download fails. The workflow
then reports failure so missing captures are visible, with details in
`database/archive-status.json`. Failed APOD dates remain queued in
`database/apod-pending.json`; missing images are retried on subsequent runs.
An unavailable source or a story that disappeared before its first capture
cannot be guaranteed to be recoverable. Scheduled Actions can be delayed or
disabled by GitHub; check the Actions tab if captures stop.

For Netlify deployment:

1. Keep this repository connected to the Netlify site with production branch
   `main` and active Git builds. Archive commits then cause a new deployment.
2. Set `ADMIN_PANEL` in Netlify's environment variables to a private password.
   The admin panel now uses an expiring, signed HTTP-only cookie, and article and
   maintenance writes verify it on the server.
3. Admin-created articles and their cover/avatar images use **site-wide Netlify
   Blobs** with strong consistency. They survive redeploys and function restarts;
   each article has its own storage key. The official Netlify runtime supplies
   Blobs credentials automatically. A failed image/storage save returns an error
   rather than claiming the article was published. These live editorial entries
   are stored in Netlify Blobs, independently of the GitHub feed archive.
4. Optionally add `NASA_API_KEY` to GitHub **repository Actions secrets** to avoid
   the shared `DEMO_KEY` limits. If automatic Git builds are disabled, add a
   Netlify build hook URL as the `NETLIFY_BUILD_HOOK` Actions secret instead.

Local commands:

```bash
npm run archive       # Fetch and save content/images into this checkout
npm run test:archive  # Offline regression tests, including persistent storage/session behavior
npm run build
```

On Windows, local runtime settings, articles and news use
`D:\Astronomia\database`. The first run copies existing JSON data from the old
`%TEMP%\astronomia_db` folder and the repository's `database/` seeds, merging
articles/news without deleting either source. Existing destination settings win.
Use `ASTRONOMIA_DB_DIR` to select another absolute local path. A local write
failure is reported instead of silently switching back to temporary storage.
`npm run archive` continues to write the repository's versioned `database/` and
`public/archive/` snapshots for GitHub/Netlify deployment. To publish local admin
articles as bundled entries, copy the local `articles.json` into the repository's
`database/articles.json` and commit it. Netlify-hosted editorial data remains in
Netlify Blobs; Netlify cannot access a drive on your PC. The admin password is
read only from the server's `ADMIN_PANEL` environment variable and is never
stored in database JSON. Admin login stays disabled when it is unset.
The archive job does not modify admin settings in `database/config.json`. Maintenance configuration remains separate from the
durable editorial archive.

References: [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/),
[Netlify Git deployments](https://docs.netlify.com/deploy/create-deploys/),
[GitHub workflow triggers](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow).

---

## 🌟 Key Features

### 1. Autonomous Content Ingestion
- **NASA APOD (Astronomy Picture of the Day)**: Automatically syncs the latest high-resolution space photography, scientific explanations, and copyright credits.
- **NASA & ESA RSS Aggregator**: Continuously pulls and categorizes recent stories into *Astronomy, Space Exploration, NASA, SpaceX, Missions, Galaxies, and Discoveries*. Deduplicates articles and provides direct "READ MORE" links to canonical sources.
- **NASA Image and Video Library**: Direct access to `https://images-api.nasa.gov` with categories (*Galaxies, Nebulas, Planets, Moons, Black Holes, Solar System, Deep Space, Spacecraft*) and high-res lightbox previews.
- **Daily Space Facts Rotation Engine**: A verified collection of empirical astrophysics facts that deterministically rotates every calendar day.

### 2. Deep Editorial Long-Form Section
- A dedicated structure (`src/data/articles.json`) for publishing long-form astrophysics essays and investigations, complete with estimated reading times, author profiles, and related reading recommendations.

### 3. Landmark Discoveries Showcase
- Interactive summaries of paradigm-shifting astronomical milestones: JWST Deep Field SMACS 0723, LIGO Gravitational Waves, EHT M87* Black Hole shadow, Perseverance Mars organic biosignatures, and DART asteroid deflection.

### 4. Zero-Cost & Resilient Architecture
- **100% Free**: Operates using public endpoints without any paid subscriptions.
- **Graceful Fallbacks**: Pre-seeded with authentic curated datasets (`src/data/`) to guarantee the magazine never breaks if an external API experiences downtime or rate-limiting.
- **Interactive Starfield Canvas**: GPU-accelerated background rendering twinkling stars, shooting meteors, and ambient nebula dust.

---

## 🚀 Quick Start (Local Development)

### Prerequisites
- **Node.js**: v22.12+ (the Netlify storage SDK requires Node 22 or newer)
- **npm**: v9+

### 1. Clone & Install
```bash
git clone https://github.com/Kartik-048/space-blog.git
cd space-blog
npm install
```

### 2. Configure Environment (Optional)
Copy `.env.example` to `.env.local`:
```bash
cp .env.example .env.local
```
> **Note:** The website runs out-of-the-box with `DEMO_KEY`. To increase NASA API rate limits, get a free key instantly at [api.nasa.gov](https://api.nasa.gov).

### 3. Run Development Server
```bash
npm run dev
```
Open [http://localhost:3000](http://localhost:3000) in your browser.

---

## 🌐 Deploying to Production

### Option A: Deploy to Vercel (Recommended)
1. Push your repository to GitHub (`Kartik-048/space-blog`).
2. Go to [vercel.com](https://vercel.com) and import the repository.
3. Framework preset will automatically detect **Next.js**.
4. (Optional) Set `NASA_API_KEY` in Environment Variables.
5. Click **Deploy**.

### Option B: Deploy to Netlify
1. Connect your GitHub repository in the Netlify dashboard.
2. Build command: `npm run build`
3. Publish directory: `.next`
4. The `@netlify/plugin-nextjs` will automatically handle App Router dynamic API routes and ISR.

### Option C: Production Node.js Server
```bash
npm run build
npm run start
```

---

## 🛠️ Project Structure

```
├── src/
│   ├── app/
│   │   ├── layout.tsx         # Global space shell, nav, footer, metadata
│   │   ├── page.tsx           # Homepage (Hero, APOD, News, Facts, Discoveries)
│   │   ├── news/page.tsx      # Real-time RSS news hub with filters & search
│   │   ├── gallery/page.tsx   # NASA Image Library explorer & full-screen lightbox
│   │   ├── discoveries/page.tsx # Monumental space discoveries showcase
│   │   ├── facts/page.tsx     # Space Fact of the Day calendar & explorer
│   │   ├── articles/          # Editorial essays & long-form reading view
│   │   ├── about/page.tsx     # Editorial charter, pipeline documentation
│   │   └── api/
│   │       ├── apod/route.ts  # NASA APOD proxy with ISR caching
│   │       ├── news/route.ts  # RSS multi-feed aggregator & categorizer
│   │       ├── gallery/route.ts # NASA Image Library query handler
│   │       └── sync/route.ts  # Background sync trigger endpoint
│   ├── components/
│   │   ├── Navigation.tsx     # Header with live UTC clock & search modal trigger
│   │   ├── Footer.tsx         # Attribution, sources, newsletter dispatch
│   │   ├── Starfield.tsx      # Canvas starfield & shooting meteor generator
│   │   ├── ApodSection.tsx    # Interactive APOD feature & high-res modal
│   │   ├── NewsCard.tsx       # Magazine-style card with canonical link
│   │   ├── FactCard.tsx       # Rotating daily fact card with share feature
│   │   ├── GalleryGrid.tsx    # Category pills & full-screen photo lightbox
│   │   └── SearchModal.tsx    # Universal keyboard-accessible search modal
│   ├── lib/
│   │   ├── apod.ts            # NASA APOD fetching logic with dual fallbacks
│   │   ├── rss.ts             # Fast XML RSS parsing & deduplication
│   │   ├── gallery.ts         # NASA Image Library API client
│   │   ├── facts.ts           # Verified astronomical facts engine
│   │   ├── discoveries.ts     # Discoveries repository
│   │   └── articles.ts        # Editorial articles repository
│   └── data/
│       ├── facts.json         # 15+ verified astrophysics facts
│       ├── discoveries.json   # 5 landmark scientific discoveries
│       ├── fallback-news.json # Resilient baseline news cache
│       └── articles.json      # Original long-form magazine articles
├── next.config.mjs
├── tailwind.config.ts
└── tsconfig.json
```

---

## 📜 Public Domain & Attribution Policy

All astronomical imagery and press release materials belong to public domain archives provided by:
- **NASA** (National Aeronautics and Space Administration)
- **ESA** (European Space Agency)
- **STScI** (Space Telescope Science Institute)
- **JPL-Caltech** (Jet Propulsion Laboratory)
- **Event Horizon Telescope Collaboration**

Content is ingested and summarized with full attribution and canonical links.
