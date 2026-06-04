# 🎵 Audiooo — AI-Assisted Music Streaming Client

Audiooo is a sleek, premium, next-generation web music player that integrates an AI-powered chat assistant for voice/text playback commands, native streaming capabilities, and a Supabase SQL database to persist playlists, user metrics, and favorite tracks.

---

## ✨ Key Features

- **🤖 AI Playback Assistant**: Control your music queue, search tracks, skip, loop, or clear queues by chatting naturally (e.g., *"play some chillhop"*, *"loop this song"*, *"next"*).
- **📂 Playlist Management**: Create custom playlists and organize tracks seamlessly through a sleek popover UI modal.
- **❤️ Liked Songs**: Keep track of your favorite tunes with single-click favoriting.
- **📊 Real-time Metrics**: Tracks play counts, total listening time, and last-played history per profile.
- **🚗 CarPlay-Style UI Details**: Smooth back-and-forth marquee rolling title animations, sleek metallic borders, and glassmorphic designs built using Vanilla CSS.

---

## 🛠️ Technology Stack

- **Framework**: [Next.js (App Router)](https://nextjs.org/)
- **Styling**: Tailwind CSS & custom CSS glassmorphic tokens
- **Icons**: Lucide React
- **Database / Backend**: Supabase
- **State Management**: React Context / Custom Audio Player hook & wrapper

---

## 💾 Database Setup

Audiooo uses **Supabase** for database operations. Follow these steps to initialize your tables:

1. Create a Supabase project at [Supabase Dashboard](https://supabase.com/).
2. Run the SQL script found in [`schema.sql`](file:///c:/audiooo/schema.sql) in your Supabase SQL Editor to create the necessary tables:
   - `liked_songs` (favorites)
   - `song_metrics` (play count and listen duration tracking)
   - `playlists` (custom playlists)
   - `playlist_tracks` (tracks assigned to playlists)
3. Set your environment variables in `.env.local`:
   ```env
   NEXT_PUBLIC_SUPABASE_URL=your-supabase-project-url
   NEXT_PUBLIC_SUPABASE_ANON_KEY=your-supabase-anon-key
   ```

---

## 🚀 Getting Started

First, install the dependencies:

```bash
npm install
```

Then, run the development server:

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the app in action!

