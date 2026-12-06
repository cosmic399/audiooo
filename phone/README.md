# Audiooo Phone (Standalone Android App)

Standalone Kotlin + Jetpack Compose Android audio app living completely separate from the Next.js web app.

## Architecture
- **100% On-Device Extraction**: Uses `NewPipeExtractor` directly from the phone's own IP (no Vercel/Render backend or API quotas).
- **Background Playback**: Uses Android `Media3` (`ExoPlayer` + `MediaSessionService`) with lock-screen and notification media controls.
- **Smart Disk Caching & Offline Save**:
  - Uses `SimpleCache` + `CacheWriter` to cache songs in full (`<= 25 min`), cap long mixes/podcasts at **25 minutes**, and pre-cache the next track in Queue / Similar.
  - Direct offline audio download (`↓`) saves `.m4a`/`.webm` into `Music/Audiooo/`.
- **Minimalist Dual-Theme UI**:
  - Live toggle between **4-Neon Pitch-Black Cyber** and **Classic Spotify**.
  - Seamless single-page scroll into **Similar** / **Queue (`▲▼` reorder)** / **Playlists**.
  - Clean song rows (title + artist only); tapping any row opens the Action Sheet (**Play Now**, **Add to Queue**, **Add to Playlist**, **Save Offline**).
  - Swipe right-to-left (or tap Search) for session-saved YouTube search, plus **Neko AI** local command assistant.

## Building the APK
- **GitHub Actions (No local Android Studio required)**: Push to `main` (or trigger `Build Audiooo Phone APK` manually under the **Actions** tab) and download `audiooo-phone-apk`.
- **Local Android Studio**: Open `phone/` in Android Studio and run **Build > Build APK(s)**.
