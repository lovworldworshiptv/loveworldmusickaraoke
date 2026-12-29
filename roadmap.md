# Roadmap
- [x] Make The Miracle the first Home slide before Rhapsody Daily, preserving other banners and feature visibility. Three tests pass; initial slide verified without selecting it at 390, 614 and 1280px.
- [x] Add The Miracle’s still cast-right design as an admin-managed Home hero slide, with app-rendered title and More info action; existing slides and shared height preserved. Loaded artwork and story navigation verified at 390, 614 and 1280px; two feature-switch tests pass.
- [x] Redesign the SOH Stories featured section with text-free, reference-based thriller cast artwork on the right, app-rendered titling and actions, and admin-managed featured artwork separate from card posters. Owner chose still artwork; automatic trailer preview removed. Loaded artwork, visible titles/buttons, no autoplay or horizontal overflow, and More info verified at 320, 390, 614 and 1280px; 11 focused regression tests pass.
- [x] Redesign The Miracle artwork in portrait and landscape to fill Coming soon and Experience SOH Stories cards without blurred gaps; verified actual loaded images and reviewed both cards at 390, 614 and 1280px. Admin can manage the optional portrait poster; playback unchanged.
- [x] Add a dedicated, admin-managed SOH Stories category to Discover alongside other browse categories, respecting the shared feature switch. Navigation verified at 390, 614 and 1280px; enabled/disabled tests pass, with Music retained when Stories is off. Eleven focused tests pass.
- [x] Include SOH Stories in platform-wide typed/voice search, a dedicated results filter, suggestions and keyboard navigation, plus Library, Albums and Videos browsing searches; preserve song-only pickers and offline-download searches. Nine focused tests passed; real story results, the dedicated filter, Enter-to-open, and all three browsing pages verified. Microphone capture was not retested.
- [x] SOH Stories uses the shared slim gold page scrollbar with no nested vertical scrollbar; native wheel scrolling verified on phone/tablet, with no extra content scrollbar on desktop.
- [ ] Owner-requested SOH Stories admin on/off assurance: use the existing SOH Stories feature switch (no duplicate toggle); verify off/on across the page, direct links, sidebar, home story row, promo banners, search and player entry points while preserving content and admin management.
- [x] Refine the header GET APP capsule: smaller visual pill, subtle gold outline, graceful modern styling, and comfortable tap target. Header verified at 320, 375, 614 and 1280px; ten focused tests pass.
- [x] Extracted six channel 2111 videos explicitly titled Praise Night 30 and attached them to the album's matching songs; compared on-video lyrics, including God of Glory → Lord of Glory, and confirmed Our Victory Psalm against its source lyrics/audio identity. All six played with advancing time and no media errors in the signed-in app. Used the source's working 480p files; original unsuffixed URLs return 403. No other videos or albums changed.
- [x] Keep synchronized lyric edits consistent across the default song row, English language row, restored playback and an already-open player; “You are the Christ” matches in both stored copies and its full corrected timing was verified in the live admin editor and player. Twenty-six focused tests pass.
- [x] Admin Wrap insights: record successful Wrap card generation once per opening; show unique users, generation totals, searchable paged users and first/latest generation dates with admin-only access. Eleven focused tests pass; a real test listener generated a card and switched formats/sections without increasing the stored count above one; admin list/search verified at 1280px and 390px; non-admin aggregate denied and raw records hidden. Tracking starts with this release; previous untracked generations cannot be recovered. Existing OneSignal SDK initialization errors were observed in the localhost browser and left outside this request.
- [x] Move the free-listener three-premium-song daily count from browser storage to server-authoritative, cross-device storage with a midnight-UTC reset; preserve free-song and paid/role exemptions. Five focused tests pass; live signed-in RPC checks returned 1/2/3, kept free songs and a fourth completion at 3, retained the count after old site data removal, and browser playback verified the full-screen premium block plus continued free-song playback.
- [x] Illustrate the My 2026 Wrap hero with a headphone-listener music collage and gentle zoom animation; image loading, text, CTA and stable height verified at 390, 614 and 1280px.
- [x] My 2026 Wrap moved into the hero carousel: the wrap rides as its own hero slide (own artwork, gold "My Wrap" button to /profile?wrap=summary) instead of a standalone home section; desktop/phone checks confirm the slide, the CTA and no leftover section.
- [x] Admin My 2026 Wrap controls: feature on/off switch, optional start/end dates for all user activity, and current-year results when dates are blank; 11 focused tests plus signed-in desktop/mobile off-on, direct-link, custom-period and current-year checks pass.
- [x] Artwork loading: app-wide full-image fallback for failed pictures, storage artwork included in the image cache, and wrap exports fall back to the local logo; 8 focused tests pass and forced-download-failure checks show no broken images.
- [ ] Square listening wrap: tuck the artwork neatly inside a creatively modern shape for a beautiful, polished design.
- [x] Lifetime wrap under Profile → My Stats & Activity: authenticated account-only aggregate, six artwork cards, 1080×1920 Story / 1080×1080 square exports, cached cards and social-share fallback; ten tests pass, signed-in real favourites/export/close verified at phone/tablet/desktop sizes. Native share destinations still need physical-phone verification; earlier untracked history cannot be reconstructed.
- [x] User playlists: first-song artwork in playlist lists and picker, fully paged tracks, stable append order; nine tests pass and signed-in creation, renaming, Library artwork and removal verified with a temporary playlist cleaned up.
- [x] Playlist preview rows: no numbering, small gold dot in front of each of the first three songs; verified signed-in on /library?tab=playlists and /playlists.
- [x] Playlist hover effects: preview cards lift with a gold border, gold title, glow and a chevron cue; home playlist rails lift with a gold ring, glow, cover zoom and play-button scale; verified hovered and resting states in the preview.
- [x] Make "King Of Eternity" a free download (all three identical copies; shown once on the home row)
- [x] Voice search in the search box (titles + lyrics, fast matching) — signed-in end-to-end tap not yet tried
- [x] Remove the song count "(1)" beside "Available For Free Download" on the home page
- [x] Praise Night Discover card: nine matching albums, edition 28 cover, album open/back flow and loaded artwork verified; three selection tests pass.
- [x] Praise Night 29: 17 missing songs ingested from loveworldlyrics.com (lyrics, audio in app storage, album cover, durations); album now 26 songs, playback and search verified; 16 karaoke tracks queued.
- [x] My Referrals: every stat box opens its breakdown
- [x] Admin on/off switch for the whole referral feature
- [x] Onboarding refresh reflecting new features, fully CMS-managed (badge, order, preview)
- [x] Tilted photos load eagerly with bundled per-game fallbacks, including CMS previews; eight tests pass and all Games/Challenge artwork loads at 320, 394, 768 and 1280px.
- [x] Match challenge heading to CMS-managed tilted-image card; arcade-glass referral notices and Leave Challenge verified signed-in, with artwork taps, countdown, copy, cancelled leave confirmation, mobile fit and reduced motion; five tests pass.
- [x] Apply selected Arcade Neon Glass leaderboard and current-position styling; signed-in checks verify 12 real ranks, desktop lift, press feedback, mobile fit and reduced motion; five tests pass and build is clean.
- [x] Apply Interactive Arcade Glass hover/press/focus effects to Games cards and CTAs; desktop hover, touch artwork, keyboard focus, disabled CTA, reduced motion and leaderboard navigation verified.
- [x] Bright challenge labels and figures with CMS label/colour controls and shared live preview; five tests and signed-in save/reload checks pass.
- [x] Match Challenges to Games colours, add tilted artwork and CMS presentation controls; signed-in CMS save, artwork taps and leaderboard navigation pass; challenge rules preserved.
- [x] Apply Vibrant Gamified Hub achievement cards and animated Play & Grow icons; signed-in desktop/phone rendering, reduced motion and card settings tests pass.
- [x] Bright Music Quiz and Articles cards with tilted photos and admin presentation controls; settings tests and isolated hover/tap checks pass.
- [x] Signed-in game-card CMS save verification — saved existing values successfully and reloaded the editor.

- [x] Admin-only community management and community-scoped moderator appointments; signed-in permission regressions pass and admin search dialog verified.

- [x] Community directory/detail pages, admin-editable profile images, white text, and neutral grey page background.

- [x] Reference-matched community card colours with admin colour picker, live preview, and saved per-community settings.

- [x] Neon-green Daily Discover (CMS colour control) and 18 centralized admin feature switches across routes, menus, home sections, and player modes; six regression tests pass and disabled direct links verified

- [ ] "Resounding Praise" stem test still processing on Replicate (~17 min, unusually slow — likely their queue). Worker cron keeps polling; it will finish on its own.
- [x] Admin notifications for stem jobs: started / completed / needs retry (admin_notifications table + worker hooks)
- [x] Stem Studio: live list of individual songs being processed + recent results
- [x] Phase 5: Videos hub — /videos page (grid of songs with active videos, search, type badges), sidebar "Videos" entry, playVideo() opens the player straight into Video mode
- [x] Phase 6: My Studio (/studio) — offline songs with days-left, on-device karaoke recordings (save, keep shared ones, rename, export, delete)
- [x] Phase 7: Moments feed (/moments) — vertical snap-scrolling video feed, auto play/pause on scroll, right-rail Like / Sing This / Share, YouTube moments open the player in Video mode
- [x] Phase 8: Stage mode (/stage) — full-screen big lyrics for live performance, synced gold highlight, auto-scroll, auto-hiding controls, font size steps, screen wake lock, prev/play/next
- [x] Phase 9: Admin v2 — unified dashboard, content performance, audience insights, operational alerts, and bulk song management
- [x] Phase 10: renewal reminders (7/3/1/0-day in-app + push, deduped), multilingual lyrics & audio versions management (AdminSongs "Lyrics & Languages"), preferred-language playback, social community (/community with join, posts, song attachments, likes, comments)

- [x] Home card colours updated; earlier fuchsia/bright-gradient request superseded by global playlist colour and neon-green Daily Discover

- [x] Graceful hover effects: top icons, mood capsules, bottom nav (hover-only, no other changes)
- [x] Open Stage Mode: six lyric fonts, Motion/Still background drawer for every song, starter Ocean sunset / Mountain clouds / Sand dunes (30 s, ~100 KB loops + stills), admin Motion & Still managers with upload, links, rename, reorder, remove and set-as-default
- [x] Stage Mode CMS: colour/image/video backgrounds, audio toggle, manual scroll, and player-options shortcut
- [x] Divinity Stage Mode: five-second ocean-and-mountains video, exclusive Sync/Manual modes, and click-to-select lyric lines
- [x] Desktop mini player docked to the screen bottom, collapsible sidebar, and matching volume progress styling
- [x] Global playlist card background → RGB(228,46,10) (#e42e0a default) — done, build OK
- [x] Play icon inside every circle on every home playlist card → white (verified rgb(255,255,255) on home)
- [x] Onboarding analytics (screen views, completion, skip/leave points) in admin
- [x] Verify referral invite link + its share link
- [x] (prompt + app link done; icon clicks not browser-verified) Check all share icons; prompt web visitors to download the app (LW App Store link)
- [x] Full player top icons (share, like, minimize, 3 dots) white
- [x] Sharing analytics: share taps per channel, visits from shared links, referral sign-ups by channel, app download taps — Admin → Analytics → Sharing
- [x] Stem worker: correct vocal-isolation settings (retry "Resounding Praise" from Stem Studio)
- [x] YouTube-style offline fallback: no internet → open Downloads so saved songs play; offer return when back online
- [x] Native feel on mobile/tablet: no bounce, tap flashes, long-press callouts or text selection; offline-first caching
- [x] Offline downloads follow the account: song + karaoke track + video saved together, restored on any device, offline plays synced on reconnect, My Stats on Profile

- [x] Offline fallback to Downloads with automatic return and refresh on reconnect
- [x] Faster repeat loading through saved app files and artwork
- [x] Mini player hide/reveal on phones: down-chevron or swipe down to tuck away, centered handle to bring back, choice remembered across pages and reloads
- [x] Enable editors to edit song details in Manage Songs; existing editor update policy verified, three permission tests pass; live editor-session save awaits signed-in verification.
- [x] Enable editors to add songs and upload song/instrumental audio; server-side editor policies verified and four permission tests pass; live editor-account creation awaits signed-in verification.
- [x] Encrypted offline downloads v3: device-bound licences (5 devices, 30 days capped by subscription), resumable 1 MB chunk queue, safe full-history restore (newest first, Wi-Fi/space checks), streaming playback with seeking, device manager, sign-out cleanup, legacy migration; byte-identical decryption and offline play verified, 8 rule tests pass.

## Secure Offline Downloads — QA & hardening (Oct 19)
- [x] Account library: soft delete, quality/media type/size columns, unique (user, song, quality), owner update policy, live updates
- [x] Backend: 60 requests/hour limit, 403 when not entitled / not owned / revoked, AES-KW device wrapping, master-key version; testable handler + 12 backend tests
- [x] Device: OPFS chunk storage with IndexedDB fallback (verified in a production build)
- [x] Playback route /__offline/<song> (keeps /offline-stream alias)
- [x] Streaming playback without the offline helper (MediaSource, with seeking); in-memory copy only where neither exists
- [x] Sync: live updates, reconcile (re-save wins over older removal), batched renewals, wait-and-continue at the hourly limit
- [x] UI: shared download button states, album-card saves, Download all (albums/playlists/collections), Downloads tabs/sort, Settings → Downloads, sign-out confirmation, contrast + reduced motion
- [x] Unit tests 1–8, backend tests 9–11, browser tests 12–14 (tests/e2e/offline_downloads_e2e.py)
- [x] Admin self-test page /dev/offline-selftest with copy report + expire/renew tools
- [x] QA report + manual device checklist
- [ ] Real-device checks (Android, iPhone, desktop) from the QA report checklist — needs physical phones

- [x] Praise Night albums from LMM LIVE TV (loveworldmusic.org): 15 albums + 248 songs added, audio linked to outside hosts, no karaoke; 79 without working audio, 23 unopenable pages, 1 full-concert recording skipped.
- [x] songs_library_v2.csv import: 67 missing songs added (10 HSLHS compilation albums + Loveworld Best Songs Vol 3 created, covers in app assets), no karaoke; skipped 67 without audio, 21 dead/page links, 19 already present under a variant title, repeats already in other albums, 1 full concert. Playback verified.
- [x] loveworldlyrics.com/albums import: 10 missing albums created (7 new generated covers, 3 source covers in app assets) + 502 songs, audio linked to outside hosts, no karaoke (instrumental pieces use their own audio); skipped 164 already in app, 35 repeat listings, 13 without working audio. Playback verified.
- [x] KingsSpace channel 2104 video import: 654 direct MP4 videos linked (all files checked: playable, quick-start), songs with video 87 → 741; Videos lists paged past 1,000
- [x] 19 held-back KingsSpace videos: all are different songs; 16 were already on their own songs, 1 duplicated an existing video; added 2 new songs with sound + video ("Oh Most High", "Lord God, I Give You Thanks")
- [ ] Lyrics for "Oh Most High" and "Lord God, I Give You Thanks" — not on loveworldlyrics.com; waiting on a source
- [ ] YouTube batch (505 matches) — waiting on the user's go-ahead; many now covered by KingsSpace

## Scale audit (10k users)
- [x] Faster lookups for notifications, song videos, games, categories, albums, playlists
- [x] Access rules checked once per request instead of once per row
- [x] Old scheduled-job history trimmed, auto-cleared daily (keeps 3 days)
- [x] Background refresh slowed: bell 2 min, feature switches 5 min, albums/recent no polling, challenge gate 1 min
- [x] Scheduled notifications hidden until their send time
- [x] Song lists past 1,000 songs load in full (Library, Manage Songs, playlist pickers, analytics, Stem Studio, Discover karaoke)
- [ ] Real 10,000-user load test — needs a load-testing service and the user's go-ahead (costs and traffic)

- [x] Video-mode "Up Next" list in the full player (phone bottom sheet + desktop side panel): real play order, filters, drag/swipe/menu queue edits with Undo, Save as playlist, Autoplay switch, 8-second countdown, more videos when it runs low. Signed-in checks at 360px and 1280px pass; real video playing to its end and the countdown not yet seen (test browser can't play the video files).
- [x] Video player: Shuffle and Repeat buttons; 30% less space between the video controls and Up Next
- [x] Video player: full-screen button (whole video; iPhone uses its own player; phones turn sideways where allowed)
- [x] Video controls check: 30-second skips with on-video hint; Previous goes to the last song with a video; next video keeps the same player (full screen stays on); repeat-all with one video replays it; lock-screen/headphone buttons control the video. All verified with real playback except lock-screen buttons.

- [x] Music Videos For You: tapping a video while a song is playing must open Video mode and keep playing videos

- [x] Share Cards with QR codes (songs, albums, official playlists) + playlist ?id= deep link
- [x] Admin user details: total streams with Song/Karaoke/Video breakdown

- [x] Share cards: wave-shaped QR (soundwave bars from the logo), two styles (Royal Glass Wave, Symphony Arch) with a style switch in the Share card window
- [x] Share cards: no website address printed on any card design
- [x] Share cards: Spotify-style sharing to all socials and statuses (tall story-size card, phone share sheet with the image for WhatsApp status / Instagram & Facebook stories, link ready to paste)
- [x] Share: verify every social share link (KingsChat, WhatsApp, Facebook, X, Telegram, email) uses each app's current official share address
- [x] Lyrics share button: Premium-only copy/share of lyrics
- [x] Share cards (QR) Premium-only

- [x] Artist Profiles (/artist/:slug, follow, stats, admin /admin/artists) — needs profile/cover photos uploaded by admin
- [x] Video Comments (per video, replies, likes, live updates, admin moderation tab) — not yet tested with two live accounts
- [x] Artist page takes its colours from the profile photo (colourful, graceful)
- [x] Restyle artist page (Spotify-style ref) and video comments (YouTube Music ref)

- [x] QR scans without the app: Android opens app / Play Store; other phones get a Get-the-app sheet
- [x] App links file: merged the Play Console "App signing key" SHA-256 fingerprints for com.loveworld.worship alongside the existing key and the Median wrapper; validity check passes. Needs a publish to reach the live site.
- [x] App update editor: Newest Android version code (latestVersionCode)
- [x] Listening time + app sessions in Command Centre and User details
- [x] Get-the-app banner no longer covers artist page back / ⋮ buttons
- [x] Deleted comments with replies: text wiped, replies kept under "Comment deleted" (listener + admin)
- [x] 10-second free-listener playback break with admin-managed cards

## Feature posters — next updates
- [x] Songs Of Heaven Stories: cinematic portrait (2400×3000) and landscape (2560×1440) promos for the AI-illustrated Healing Songs story experience; branding, typography, artwork and margins visually verified.
- [x] Revised both Songs Of Heaven Stories promos with the full title and “Coming soon to Loveworld Music +” launch message; version 2 exports visually inspected with no clipping.
- [x] Songs Of Heaven Stories v3: enlarged descriptive text, prominently highlighted “Where Healing Songs Become Living Stories,” and made portrait “STORIES” icy blue with a dark outline; both layouts visually verified.
- [x] Create a Full HD 1920 × 1080 landscape abstract poster with six existing feature mockup groups, yellow/teal reference styling, a headphone-wearing figure, and the supplied five-mode headline; checked margins and exported an 11.87 MB uncompressed PNG without upscaling. Not a new large-format print-resolution master.
- [x] Choose Ocean sunset still for the “Project Lyrics Effortlessly” poster; capture real “The Healing Christ” Stage Mode at 1950 × 4220 and preserve the screen in a matching print layout.
- [x] Export all six corrected posters as 6000 × 8824 sRGB PNGs with 200 DPI metadata, each over 10 MB; render headline text at print resolution, preserve app mockups and store branding, inspect every poster, refine lighting/edges/store sizing, and add print notes and new versions to the existing collection. Smaller source mockups are enlarged, not newly detailed; a physical print proof remains recommended.
- [ ] Five-mode colour-box poster: five coloured boxes (Full Song, Instrumental, Video, Games, Stage), each with its real mockup and people using the app like the reference; footer with Loveworld Music+ and Available on Loveworld App Store + Google Play.
- [x] Hero banner image rendering reverted to original (user decision: keep as it had been)
- [x] Rhapsody hero slide shows the day's featured scripture reference + opening scripture
- [x] Rhapsody Daily hero: the day's picture is trimmed to its centred photograph and fills the hero edge to edge (no blurred extension, no white bars), topic in extra-bold white with the date beneath, scripture reference removed; verified signed-in on phone, tablet and desktop with zero white edge pixels.

## Catalogue gaps vs loveworldlyrics.com
- [x] Added 31 missing Praise And Worship songs to their matching albums (Praise Night N with Pastor Chris → Praise Night With Pastor Chris N; Special Worship Renditions). 29 are lyrics-only because the source has no working audio.
- [ ] Waiting on the owner: audio files for the 29 lyrics-only songs; decision on Kiddies Praise Hour 1 (album not on the platform), the 2.5-hour Praise Night 24 compilation, and the 2 Orchestra gaps.
- [x] Added the 17 missing Healing songs: 15 with audio into Healing Streams Live Healing Services With Pastor (October 2026) (source Days 1-3 combined), 2 lyrics-only into HSLHS Vol. 5.

## SOH Stories (Songs of Heaven with Pastor Chris: Stories)
- [x] Phase 1 — Database and access rules. Verified live: publishing without a film link is refused; removing a published story's film link is refused; a free listener reads no film link while a Premium listener does; the song's "has story" flag turned on at publish and off at delete; search finds The Miracle by story title and by song title.
- [x] First story: "The Miracle" (trailer, from The Healing Christ) listed as Coming soon and set as the hero slide; trailer played in the browser for a free listener.
- [x] Phase 2 — Admin: /admin/soh-stories (list, phone cards, add/edit, link checks with the exact error, in-form preview, publish checklist, delete by typing the title, comment moderation tab), Manage Songs icon + "With story" filter, Feature Toggle, Analytics card. Checked signed-in; delete-by-name, "With story" filter and comment moderation were built but not clicked through.
- [x] Phase 3 — Player: "Story" tab opens the film in its own view; four tabs stay on one line with equal 44px-high columns at 320, 360, 375, 390 and 412px (three tabs at 320 and 412); free listener gets the Premium offer with Watch trailer while Video mode stays selected; Premium listener sees the opening, the film plays, progress is saved separately and resumes without the opening. Two-tab row, mid-film expiry and real-phone sound/lock-screen behaviour not checked.
- [x] Phase 4 — /soh-stories page, story details (share incl. KingsChat, comments on published stories), "SOH Stories" group in app search, sidebar entry, artist menu item, "Experience SOH Stories" home row directly above Music Videos For You with identical card sizes at 390, 768 and 1280px. Search group and artist menu item built but not clicked through.
- [x] Phase 5 — Cinematic layer: gold-line opening, 16:9 watching view with fading controls and full screen, end card with Play the song / Watch again / next-story countdown, empty, no-match, unavailable and couldn't-play states, reduced-motion fallbacks. Countdown to a next story, YouTube film links and reduced-motion mode not exercised in the browser.
- [x] Cinematic "Coming Soon — Loveworld Music+" hero banner added to the home hero (built from the trailer sky and the supplied gold emblem); opens SOH Stories.
- [x] SOH Stories page in a streaming-style layout: wide hero, sideways rows (Continue watching, All stories, Coming soon, categories), cards that enlarge after a short hover with trailer preview, play, More info, duration and song; phones keep tap-to-play.
- [x] SOH Stories hero slides chosen and ordered by the admin (star a story, move up/down, remove) — verified add + reorder + slides appearing in that order.
- [x] SOH Stories page header: no emblem, only the title and "Short films that bring every song to life".
- [x] Adopt the supplied Netflix mobile references on SOH Stories: top category chips, tall rounded featured poster, clear paired actions, compact portrait rows on phones, wide desktop presentation and expanded hover previews. Preserve admin slide management and existing playback/access rules.
- [x] All-users "Coming Soon" notification for The Miracle: thrilling launch copy, cast artwork and a direct /soh-stories link; delivered to all 4,381 in-app notification centres and accepted for web push. Android push was rejected by its OneSignal API credentials and needs a valid replacement key.
- [ ] Home-row order uses each story's sort order; a separate "curated stories" picker in Appearance is not built yet.
- [ ] Editors can open SOH Stories from the Manage Songs icon, but it is not in the editor's own menu — needs the owner's decision.

## SOH Stories movie player (streaming-style controls)
- [x] Volume and mute on desktop, remembered for next time — checked in the browser
- [x] Playback speed (0.75×, Normal, 1.25×, 1.5×, 2×), remembered — checked
- [x] Double-tap a side to skip 10 seconds with on-screen feedback; keys: arrows (skip / volume), M mute, F full screen, K or Space play, C captions — skip, mute, volume and K checked on desktop, double-tap checked at 320px and in landscape
- [x] Loaded-ahead bar behind the progress line and a time bubble while dragging — checked
- [x] More stories panel inside the player with an Autoplay switch — built; appears once a second story is published, so not yet seen with real stories
- [x] Screen lock on phones (checked) and picture-in-picture where the device supports it (button shown; not exercised)
- [x] Captions switch for stories that have a captions file (admin pastes a .vtt or .srt link in the story form) — built; no story has captions yet
- [x] Skip intro button when the admin sets "Intro ends at (seconds)"; end screen keeps Play the song / Watch again / Next story — built; no story has an intro time yet
- [x] Phone and landscape fit: centre play and skip buttons, tools along the bottom, no overflow at 320px — checked at 320×640 and 844×390

## Notification sending
- [x] Free notifications include Free, all trials, and expired-plan accounts still carrying a paid label; inbox and Free push share the resolved account IDs. Premium tag targeting stays unchanged. Thirteen audience/report tests pass; no real announcement sent during testing.
- [x] Admin sees the real outcome per place after sending: in-app inbox, website push, Android app push, with the reason when one is refused
- [ ] Waiting on the owner: a new Android push key saved as ONESIGNAL_ANDROID_REST_API_KEY (the current one is refused)
- [x] Namecheap: the URL Redirect Record for loveworldmusickaraoke.com is removed. Public DNS now serves only 185.158.133.1 and the site answers over HTTPS from that address.

## Several movies per song
- [x] Full player Story capsule: one movie opens straight away; several show a count and open a picker with posters, titles and watch/trailer labels (films first, then coming soon, in the admin's sort order); the song's other films follow on in the movie player. Checked on phone and desktop with three example stories on The Healing Christ (examples only, nothing saved); two rule tests pass. Not yet seen with real stories, since only The Miracle exists.
- [x] Admin: a song can carry several stories; each row shows how many stories its song has (tap to see them all), a + button adds another story with the song already chosen, and the form lists the song's other stories. Checked signed-in on desktop with an example second story; no story was saved.
- [x] Search: every movie connected to a song is returned for the song title, story title or artist, by the one search all tabs share. Checked against the live search with a temporary second story that was not kept; the search tabs themselves were not clicked through with two real stories.
- [x] Story picker look: midnight panel with a pale-gold title and count, poster rows with length and Coming soon tags, gold play buttons, soft lift on hover and a gentle staggered entrance (off for reduced motion); floats as a rounded card on desktop. Reviewed at 390px and 1280px.

## SOH Stories popup announcement
- [x] Activated the all-users homepage popup with the exact original Coming soon push title, message and image, a Watch trailer link, two-second delay and every-visit display as requested. Live popup with loaded image and reappearance after reopening Home in the same session verified; no duplicate push sent.

- [x] Popup Watch trailer opens The Miracle directly in the shared in-app movie player, without a document reload or browser tab. Component test passes and real trailer time advances in browser verification. Other story watch actions checked in code; separate native Android source remains unavailable.

## App update announcement
- [x] Published the version-aware popup and activated the all-users update announcement for builds below 120 (version 7.6). Live website checks with simulated builds 119/120/121 pass, including hiding on return after an update; separate Android app version reporting remains unverified.
- [x] Add polished navy/gold update artwork and actual installed-version audience checks. Nine rule tests and a store-return test pass; simulated older/current/newer builds checked at 390 and 1280px. Real Android app remains unverified.
- [x] Send the same update announcement as an in-app notification to all users, with the popup's title, message and navy/gold graphic. Verified in the bell: 4,475 inboxes, graphic loads in the list and detail view, Open Link opens the LW AppStore page.
- [x] Repeat the update announcement in-app three times today at 9:00 AM, 12:00 noon and 3:00 PM (UTC+1): three scheduled all-user copies with the same graphic and store link, 4,475 recipients each; no push or extra immediate send.

## Miracle coming-soon popup
- [x] Paused the "The Miracle is coming…" home popup for all users (enabled = false); text, picture, buttons and every-visit setting kept so it can be switched back on from admin. Home page checked in the browser: popup no longer appears.
