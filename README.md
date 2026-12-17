# 🌐 WebsiteOrganiser

A customizable website organizer with a glass-gradient header, smart search, category icons, real-time cloud sync, and offline PWA support. Personalize hover and click sounds, accent colors, website tiles, and your clock.

---

## Latest interface update

- Responsive glass-gradient header, centered search, rounded clock and centered settings gear.
- Twelve distinct category icons.
- Six hover/click sound tones with independent volumes, previews and a master volume.
- Accent colors, tile size, spacing, corners and hover effects.
- 12/24-hour clock, seconds, tagline, glass and reduced-motion preferences.
- Preferences save on your device; Ctrl/Cmd+K focuses search.

## 🚀 Key Features

### 🎨 Premium User Experience
- **Adaptive Theming**: Seamless transition between elegant **Light**, **Dark**, and **Solid Dark** modes — with zero icon blink/flicker on theme change.
- **Dynamic Visuals**:
  - 3D-enhanced floating buttons and keyword cards.
  - Interactive hover states with icon glowing effects and saturation boosts.
  - Premium **3D Glass** aesthetic with 15px backdrop-blur overlays.
- **Custom Iconography**: Integrated professional PNG icons for key actions like editing comments, renaming, and deleting.
- **Responsive Mastery**: Tailored for all viewports, from 4K desktops to modern tall smartphones (19.5:9 aspect ratio).

### 🔍 Smart Search & Suggestions
- **Hybrid Search Engine**: Searches saved keywords first; falls back to Google if no match found.
- **Real Favicons in Suggestions**: Website suggestions show the actual favicon of each saved site fetched via Google's favicon service, with a graceful globe-icon fallback.
- **Highlighted Matches**: Matched text is highlighted in **red rose** (`#FA2A55`) bold — no extra spacing gaps around highlighted letters.
- **Trailing-Space Intent**: Typing `"you "` (with a space) hides keyword suggestions and forces a direct Google search on Enter — giving you full control.
- **Enter Opens First Result**: Pressing Enter when suggestions are visible opens the **first (best) match** automatically, even without using arrow keys.
- **Arrow Key Navigation**: Full keyboard navigation through suggestions with smooth **auto-scroll** — selected item always stays visible in the dropdown.
- **No Blink on Search**: Live card filtering uses in-place DOM patching — icons never reload or flicker while typing.

### 🗂️ Group Card Behavior
- **Click-to-Expand**: Group cards with >12 items expand **only on button click** (the ↓ arrow indicator) — no accidental hover-expand.
- **Click-Outside-to-Collapse**: Clicking anywhere outside an expanded group card collapses it instantly.

### ⌨️ Keyboard Power User Tools
- **`Alt`** → Cycle through themes (`Light → Dark → Solid Dark → Light`).
- **`Delete`** → Clear and reset the search bar (when not focused in a text field).
- **`Enter`** → Open the best keyword match or perform a Google search.
- **`Escape`** → Close suggestions / modals.
- **`↑` / `↓`** → Navigate suggestion list with auto-scroll.
- **Type-to-Focus**: Modals automatically focus the primary input field.

### ☁️ Intelligent Synchronization
- **Real-time Firestore Sync**: Instant updates across all devices using Google Firebase.
- **Public Contributions**: Anyone can add groups and keywords/links, and modify keyword **Comments**.
- **Protected Management**: Renaming and deleting keywords and groups are strictly reserved for **Admins**.
- **Offline-First Resilience**: Full functionality without internet access, powered by robust local storage caching and Service Workers.

### 📱 PWA Excellence
- **Fully Installable**: Experience it as a standalone app with no browser chrome.
- **Fast Performance**: Aggressive caching of assets (JS, CSS, images) for near-instant load times.
- **App Shortcuts**: Quick-access actions directly from your device's home screen.

---

## 🛠️ Technology Stack

### Main Project (Firebase Edition)
*Located in the root directory.*
- **Frontend Core**: Vanilla JavaScript (ES6+), HTML5, CSS3 — modular IIFE architecture.
- **Database**: Firebase Firestore (NoSQL Cloud Storage).
- **PWA Engine**: Service Workers (`wo-v1005`), Web App Manifest.
- **Hosting**: Firebase Hosting with optimized cache headers.

---

## 📂 Project Architecture

```text
WebsiteOrganiser/
├── index.html              # Main application shell (v1005)
├── style.css               # Base styles and 3D glass theme
├── add-keyword-modal.css   # Modal interaction styles
├── search-bar-update.css   # Enhanced search interface styles
├── sw.js                   # Service Worker (cache: wo-v1005)
├── manifest.json           # PWA configuration and metadata
├── firebase-config.js      # (Local Only) Firebase credentials
├── firestore.rules         # Security rules for cloud data
├── media/                  # Custom PNG icons and branding assets
└── js/
    ├── config.js           # App constants and configuration
    ├── state.js            # Shared application state
    ├── utils.js            # Utilities: colors, favicon, search helpers
    ├── render.js           # Group/keyword DOM rendering + in-place updaters
    ├── search.js           # Hybrid smart search engine
    ├── crud.js             # Create/Read/Update/Delete operations
    ├── ui.js               # UI init, theme, keyboard shortcuts, modals
    ├── firebase-sync.js    # Firestore real-time sync
    └── app.js              # App bootstrap and orchestration
```

---

## ⚙️ Getting Started

### Prerequisites
- A Firebase project (for the main version).
- Node.js and npm (for local tooling).

### Local Development
1. Clone the repository.
2. Create `firebase-config.js` and add your Firebase credentials (see `firebase-config.example.js`).
3. Open `index.html` in a local development server.

---

## 🔐 Admin Access
Administrative actions are protected to maintain organization integrity.
- **Permissions**:
  - **Everyone**: Read keywords, click keywords (counters), **Edit Comments**, and add groups/keywords/links.
  - **Admin Only**: Rename keywords/groups, Delete keywords/groups, and Import/Export data.

---

## 📋 Changelog

### v1.0.43 (2026-12-17)
- 🔗 **Search History Link Saving with Name & Favicon**:
  - Pasted or typed website links (including deep/long URLs) are now saved in search bar history with their proper website name (e.g. `Amazon`) and favicon logo, while preserving normal search behavior and opening the full URL when clicked.
- ✨ **Search History Removal Visual Effect**:
  - Removing an entry via the cross (`×`) button now plays a smooth silent slide-fade-collapse transition.
- 🔊 **Single Hover Sound per Website Tile**:
  - Fixed desktop tile hover sound so it plays once when entering a tile and does not re-trigger while moving across icons/text/counters inside the same tile or leaving it.

### v1.0.36 (2026-11-04)
- 🎯 **Fixed Dashboard Cards Hiding on Search**:
  - Reverted intrusive dashboard grid filtering during search bar typing — all 12 categories and cards remain completely visible on screen.
  - Search query matches are now cleanly confined to the dropdown suggestions portal without hiding background content.
  - Preserved instant suggestions by website name, URL, and comments.

### v1.0.35 (2026-11-04)
- 💬 **Restored Original User Comments & Pre-Filled Edit Comment Modal**:
  - Restored 100% of user's custom previous comments (e.g. "THE BESST", "moviee", "yt", "for broswe's extra features yyyy", "Englishhh", etc.) across all categories.
  - Fixed Edit Comment modal so existing comments always pre-fill cleanly instead of appearing blank.
  - Implemented dual-key persistence (bookmarkId + encoded key) in Firestore and local backups so custom comments are never lost.
  - Enhanced metadata migration to automatically seed default comments when Firestore data has unpopulated entries.
- 🔍 **Live Search Initiation Fix (Name & Comment Instant Filtering)**:
  - Fixed undeclared `_searchBarWrapper` variable in search module that prevented dropdown suggestions from opening.
  - Eliminated dead searchMode check in rendering pipeline so cards on the dashboard instantly filter and highlight by website name, URL, or comment on every keystroke.
  - Added safe wrapper bounds calculations and defensive guard for resetKeywordStates.

### v1.0.34 (2026-11-04)
- 💬 **Universal Short Comments for All Websites**:
  - Researched and populated concise, informative short descriptions across all 144 websites in all 12 categories.
  - Cleaned up placeholder comments with professional descriptions.
  - Added automated fallback resolution in getBookmarkMetadata ensuring every website always displays its comment.
- 🎯 **Card Hover Tooltips & Touchscreen Device Fix**:
  - Resolved hover tooltip visibility bug on touchscreen laptops and hybrid devices by updating pointer media queries to (hover: none) and (pointer: coarse).
  - Eliminated tooltip flickering with active item tracking, smooth positioning, and dynamic arrow flip (.flip-below).
  - Added native title fallback attribute so comments always show reliably across all devices.

### v1.0.33 (2026-11-04)
- 🎤 **Voice Input for Search (Speech Recognition)**:
  - Microphone button integrated seamlessly into the search bar with listening ripple animations across Light, Dark, and Solid Dark themes.
  - Live speech recognition transcribes words directly into the search bar.
  - Search executes exclusively on Enter key (or search button click) — zero accidental premature searches.
  - Smart resume & append support: toggling mic on/off continues typing from where user left off without deleting prior text.
  - Fully mobile-optimized with haptic vibration feedback, touch targets, and non-overlapping responsive layout.
- 🎨 **Authentic Brand Favicons & Local Icons**:
  - Replaced generic letter avatars with authentic high-res brand icons for streaming & download sites (Vegamovies, UHDMovies, Hdhub4u, ExtraMovies, Katworld, Movies4u, Moviesgum, Hicine, Cineby, etc.).
- 💾 **Full Comment (Description) Import & Export**:
  - Website descriptions & comments are now completely preserved and exported in JSON backups.
  - Import supports Merge and Replace modes with full comment restoration and instant Cloud Firestore sync.
- 🌐 **1-Click Local Development Server**:
  - Added lightweight server.js and start-server.bat (npm start) to run on http://localhost:5000 with persistent microphone and GPS permission storage.

### v1.0.32 (2026-11-04)
- 🔍 **Google Lens Image Search Integration**:
  - Direct reverse visual image search powered by Google Lens for pasted screenshots and local images.
  - Mini thumbnail preview chip with one-click dismiss badge inside the search bar.
  - Single-tap enlarged lightbox image preview modal to inspect screenshots before searching.
  - Global `Enter` key shortcut to search with Google Lens immediately from anywhere on the page without manual click.
  - High-speed direct image upload pipeline with zero Cloudflare stalls.
  - Universal Drag & Drop support across search bar and page.

### v1.0.31 (2026-10-31)
- 🔤 **Website Name Standardization & Single-Line Text**:
  - Enforced strict single-line display with ellipsis truncation (text-overflow: ellipsis; overflow: hidden; white-space: nowrap;) across all cards and viewport sizes.
  - Implemented smart Title-Casing display formatter (Abc): converts all-caps names (e.g. VEGAMOVIES → Vegamovies), capitalizes lowercase names (e.g. movies4u → Movies4u), while preserving intentional mixed-case (e.g. VegaMovies).
- ⚡ **Streamlined Frequently Used Sites**:
  - Removed timeframe pill filters from Frequently Used Sites for a cleaner, unified all-time click ranking.
- 🗑️ **Recycle Bin & Link Health Enhancements**:
  - Enhanced Recycle Bin management with permanent deletion and empty-all actions.
  - Improved Link Health scanner with DNS-over-HTTPS (DoH) probing, clickable filter chips, and timeout categorization.
- 📦 **Production Bundle**: Re-compiled minified CSS & JS and updated cache version to v1144.

### v1.0.30 (2026-10-28)
- 🔘 **Unified Circular Action Button Design**:
  - Redesigned the Floating **Add Group** (+) button to precisely match the header circular action buttons (Theme Toggle & Settings).
  - Replaced legacy high-gloss 3D lens highlight with sleek dark acrylic disc finish, subtle purple-tinted rim border, and ambient shadow.
  - Aligned icon stroke thickness and micro-interactions (smooth 90° rotation on hover, tactile press depression).
  - Fully responsive across light, dark, and solid-dark themes.
- 📦 **Production Bundle**: Re-compiled minified assets and updated service worker cache to v1.0.30.

### v1.0.29 (2026-10-28)
- 🛡️ **Comprehensive Zero-Defect Security Hardening**:
  - **Firestore Rules**: Master groups modification, soft-deletion status, and audit logs locked down to authenticated Admins (`isAdmin()`).
  - **Privacy & PII Protection**: Visitors' GPS locations and IP addresses completely protected from unauthenticated access.
  - **Stored XSS Prevention**: Activity logger rewritten without inline script string injections; all identifiers escaped via HTML entity encoding; Google Maps URLs strictly HTTPS-validated.
  - **Prototype Pollution Prevention**: Backup parser secured against prototype manipulation (`__proto__`, `constructor`, `prototype`).
  - **Strict URL Scheme Validation**: Dangerous schemes (`javascript:`, `data:`, `vbscript:`, `file:`) strictly blocked at UI and data layers.
  - **Content Security Policy (CSP)**: Integrated restrictive CSP header meta tag in `index.html`.
  - **Secret Hygiene**: Removed exposed token from default bookmark configurations.
- 🎵 **9 Unique Realistic Hover Tones**: Re-synthesized all 9 sound engines (Soft tap, Warm bell, Bubble pop, Crystal chime, Wood tap, Digital beep, Mechanical Keyboard ⌨️, Apple iOS Haptics 🍎, Sci-Fi Digital Tones 🚀) with distinct acoustic physics.
- 🛡️ **Admin vs User Context Menu**: Non-admin users see strictly the `Comment` option; `Rename`, `Delete`, and `Restore` are admin-only.
- 🏷️ **Official Creator Tagline**: Updated Settings About & Credits section with: *"Designed & built by Yashwant Mandal for seamless daily web navigation.✌️"*
- 📦 **Production Bundle**: Bundled and minified to v1.0.29.

### v1.0.28 (2026-10-28)
- ⚡ **Frequently Used Sites Timeframe Filter**: Added `[All Time | This Month | This Week]` pill toggle segment control to Frequently Used Sites bar with dynamic click timestamp tracking and instant re-ranking.
- 🔊 **Aesthetic Sound Packs**: Added customizable audio signatures in Settings (Sound studio):
  - ⌨️ **Mechanical Keyboard Switches** (Tactile switch click + bottom-out body clack)
  - 🍎 **Apple iOS Haptics / Soft Pops** (Subtle warm low-frequency acoustic haptic pops)
  - 🚀 **Sci-Fi Digital Tones** (Futuristic frequency sweep chirps and laser blips)
  - 🎵 **Classic Synth Tones** (The original customizable synth profiles)
- 🩺 **Link Health & 404 Checker (Admin Tools)**: Full-featured background scanner in the Admin Tools Hub that pings all saved URLs with timeout handling, categorizes alive vs dead links, and provides one-click cleanup to Recycle Bin with full Undo support.
- 🔍 **Frosted Glass Search Suggestions**: Portaled search suggestions dropdown to document body level to achieve true GPU-accelerated frosted glass backdrop blur across all themes and viewports.
- 📦 **Production Bundle**: Bundled and minified to v1.0.28 (bundle v1117).

### v1.0.27 (2026-10-28)
- 🎯 **Favicon Fallback Letter Fix**: Resolved double-icon display in Frequently Used Sites chips by hiding the letter fallback container whenever the website favicon loads successfully. The letter fallback is now strictly displayed only when the favicon fails to load or is unavailable.
- 📦 **Production Bundle**: Bundled and minified to v1.0.27 (bundle v1115).

### v1.0.26 (2026-10-28)
- 🎯 **Frequently Used Sites Logo Polish**: Removed square border and container background around website logos/favicons in chips for a borderless, seamless floating logo appearance.
- 🛑 **Bounded Horizontal Mouse Wheel Scroll**: Scrolling the physical mouse wheel over the Frequently Used Sites tab navigates exclusively horizontally between rank #1 and #10, stopping at the boundaries without bleeding into vertical page scroll. Moving the mouse off the tab restores standard page scrolling.
- 📦 **Production Bundle**: Bundled and minified to v1.0.26 (bundle v1114).

### v1.0.25 (2026-10-28)
- 👑 **Frequently Used Sites Podium (#1 Gold + Crown, #2 Silver, #3 Bronze)**: Metallic gradients with authentic luster, subtle drop shadow, and a crown perched over the #1 rank badge.
- 🎨 **Floating Action Button (Add Group)**: Upgraded with ultra-premium 3D glassmorphism, curved glass reflection lens, multi-layer elevation, and SVG vector plus icon with smooth micro-interaction rotation.
- 🖤 **Black Theme Cohesion**: Frequently Used Sites chips matched to header deep black (`rgba(10, 10, 14, 0.88)`) with refined glass border.
- 🏷️ **Website Credit in Settings**: Added official creator credit to **Yashwant mandal** in Settings ("About & Credits" section and footer credit badge).
- 🔒 **Keyboard Shortcuts Cleanup**: Removed `adminLogin` (`Ctrl+Alt+A`) from the customizable shortcuts table for improved security.
- 📦 **Production Bundle**: Bundled and minified to v1.0.25 (bundle v1113).

### v1.0.24 (2026-10-28)
- ⌨️ **Customizable Keyboard Shortcuts**: Added a dedicated Keyboard Shortcuts tab at the bottom of Settings. Users can customize any shortcut using single keys (e.g. `Delete`, `/`, `F2`, or single `Alt` / `Ctrl` tap) or key combinations (e.g. `Ctrl+K`, `Ctrl+,`, `Ctrl+Alt+A`), with conflict detection and reset options.
- 📦 **Production Bundle**: Bundled and minified to v1.0.24 (bundle v1108).

### v1.0.23 (2026-10-28)
- ⏰ **Clock Seconds by Default**: Clock seconds enabled by default across all themes and devices with automatic migration for existing users.
- ⚡ **Symmetrical Frequently Used Sites**: Balanced pill capsules for rank and click count badges, optical baseline vertical centering, and uniform spacing.
- 📦 **Production Bundle**: Upgraded production assets to v1.0.23.

### v1.0.20 (2026-09-24)
- ⏰ **PC Cardless Clock**: Removed the white background pill card, border, and shadow from the PC desktop clock for a clean, borderless floating digital readout.
- 📱 **Mobile Header Redesign**:
  - Removed time clock on mobile view (`.live-clock` hidden).
  - Enlarged mobile logo icon (46px) and title font (clamp 1.45rem - 1.75rem) for bold readability.
  - Repositioned Theme Toggle to the LEFT of the Search Bar on row 2, forming a sleek, space-efficient 2-row mobile header.
- ⚡ **Cache & Asset Sync**: Production bundles synced to `v1046` with Service Worker `wo-v1046`.

### v1.0.19 (2026-09-24)
- 🎨 **Professional Duotone Logo**: Removed the animated shifting rainbow gradient (pink/cyan tint artifact). Replaced with a crisp, corporate duotone design: **"Website"** in dark charcoal/white and **"Organiser"** in Royal Purple (`#7b2cbf`) with zero chromatic distortion or flicker.
- 🛡️ **Admin Tools Hub Dropdown**: Replaced the 5 sprawling header buttons (`Select`, `Activity`, `Trash`, `Export`, `Import`) with a single sleek, glowing **`[🛡️ Admin Tools ▾]`** trigger button. Clicking opens a glassmorphic command dropdown organizing Security Logs, Trash, Bulk Select, Backups, and Logout without ever overflowing the header viewport.
- ⚡ **Cache & Asset Sync**: Production bundles synced to `v1045` and Service Worker `wo-v1045`.

### v1.0.18 (2026-09-24)
- 🛰️ **Precision GPS & Reverse Geocoding (Hazaribag)**: Upgraded location engine from cellular ISP gateway (Ranchi) to high-precision GPS (`navigator.geolocation`) with reverse-geocoding via BigDataCloud to accurately pinpoint exact city (e.g. Hazaribagh) and district with direct Google Maps navigation. Added manual `[🛰️ Enable Precision GPS]` toolbar toggle.
- 📱 **Smart Device Model Decoder**: Auto-translates raw hardware codes (e.g. `SM-S921E` → **Samsung Galaxy S24**) with brand icons, browser names, and screen resolution.
- 📑 **Rankwise Nested Accordion Audit Trail**: Complete overhaul of the Activity Audit modal into a ranked, structured list (`#1`, `#2`, `#3`...). Each item displays action pill, prominent target and affected group (`📁 meow`), device model, and relative timestamp. Clicking an item smoothly expands a nested details card with full actor, device, GPS/IP trace, and one-click undo restore.
- ⚡ **Build & Cache Bump**: Asset bundles synced to `v1044` with Service Worker `wo-v1044`.

### v1.0.17 (2026-09-24)
- 🛡️ **Comprehensive Audit & Security Trail**: Added real-time action logging for all additions, deletions, edits, and restores in Firestore.
- 📱 **Hardware & Model Device Detection**: Full device model & OS identification (Client Hints API + UA parser for Android, iPhone, Windows, Mac).
- 📍 **Geolocation & Google Maps**: Location tracking with direct Google Maps link for tracing action origin.
- ⚠️ **Suspicious Activity Alert & Rate-Limiter**: Automatic red security lock and banner when 5+ links are deleted, blocking further destructive actions until Admin unlock.
- ↩️ **One-Click Undo / Restore**: Restores deleted keywords or groups directly from the audit log.
- 🔍 **Activity Search, Filter & CSV Export**: Real-time filtering by category/action and one-click audit trail CSV download.
- ⚡ **Performance & Bundle Sync**: Updated Service Worker caching (`wo-v1043`), minified CSS/JS bundle pipeline, and instant asset cache busting.

### v1.0.5 (2026-07-15)
- ✅ **Search History Auto-Collapse** — The search history / suggestions dropdown now automatically collapses and loses focus immediately after executing a search, preventing it from unexpectedly re-opening when switching tabs or returning to the page.

### v1.0.4 (2026-07-15)
- ✅ **Keyword Text Truncation** — Long keywords are now strictly contained to a single line with `..` instead of wrapping to a second line. On hover, the full text expands on a single line horizontally, preventing layout shifts.
- ✅ **Unselectable Logo** — Made the main WebsiteOrganiser logo text unselectable (`user-select: none`), preventing accidental text highlighting when executing the triple-click admin login.

### v1.0.3 (2026-07-15)
- ✅ **Dark Theme Refinement** — Darkened keyword tiles to a cohesive charcoal grey and propagated this balanced darkness to the search bar, clock, and header.
- ✅ **Triple-Click Admin Login** — Admin login/logout from the top-left logo now requires a deliberate triple-click or triple-tap to prevent accidental triggers.

### v1.0.2 (2026-07-15)
- ✅ **Group expand on button-click only** — removed hover-expand; only the ↓ button expands/collapses a group card.
- ✅ **Click outside to collapse** — clicking anywhere outside an expanded card now collapses it on both desktop and mobile.
- ✅ **Enter opens first suggestion** — pressing Enter now opens the best keyword match without needing to arrow-key select it first.
- ✅ **Trailing-space = Google search** — typing a word followed by a space hides suggestions and forces a Google search on Enter.
- ✅ **Real favicons in suggestions** — website suggestions now display actual site favicons with fallback globe icon.
- ✅ **Highlight color & spacing fix** — matched text is now styled in red rose (`#FA2A55`), bold, with no extra side padding/gaps.
- ✅ **Suggestion scroll fix** — arrow key navigation auto-scrolls the dropdown so the selected item always stays visible.
- ✅ **Zero icon blink on search** — live card filtering now uses in-place DOM patching (`updateSearchHighlighting`) — favicon images never reload while typing.
- ✅ **Zero icon blink on theme change** — theme cycling now uses `updateThemeColors()` to patch only card backgrounds in-place, no full DOM rebuild.
- ✅ **Keyboard shortcuts** — `Alt` cycles themes, `Delete` resets the search bar.

### v1.0.1 (prior)
- Initial modular JS architecture (split into config, state, utils, render, search, crud, ui, firebase-sync, app).
- Smart hybrid search engine (keywords-first, Google fallback).
- Live group card filtering while typing.
- PWA caching with Service Worker `wo-v1001`.

---

*Created with ❤️ for a more organized and productive web experience.*
