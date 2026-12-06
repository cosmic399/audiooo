import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function parseMessageLocally(message: string) {
  const trimmed = message.trim();
  const text = trimmed.toLowerCase();

  // 1. Create Playlist command
  const createMatch = trimmed.match(
    /^(?:create|make|new)\s+(?:a\s+)?(?:playlist\s+)?(?:called\s+|named\s+)?(.+?)(?:\s+playlist)?$/i
  );
  if (
    createMatch &&
    (text.includes('playlist') || text.startsWith('create ') || text.startsWith('make '))
  ) {
    const playlistName = createMatch[1].replace(/\bplaylist\b/gi, '').trim();
    if (playlistName) {
      return {
        action: 'create_playlist',
        playlistName,
        reply: `Created playlist "${playlistName}".`,
      };
    }
  }

  // 2. Play Playlist command
  const playPlaylistMatch = trimmed.match(
    /^(?:play|start|load)\s+(?:my\s+)?playlist\s+(.+)$/i
  );
  if (playPlaylistMatch) {
    const playlistName = playPlaylistMatch[1].trim();
    return {
      action: 'play_playlist',
      playlistName,
      reply: `Loading playlist "${playlistName}".`,
    };
  }

  // 3. Add to Playlist command
  const addMatch = trimmed.match(/^add\s+(.+?)\s+to\s+(.+)$/i);
  if (addMatch && !/\b(?:the\s+)?queue\b/i.test(addMatch[2])) {
    const rawQuery = addMatch[1].trim();
    const query = /^(?:this|this song|this track|current|current song)$/i.test(rawQuery)
      ? 'this'
      : rawQuery;
    const playlistName = addMatch[2].replace(/\bplaylist\b/gi, '').trim();
    return {
      action: 'add_to_playlist',
      query,
      playlistName,
      reply:
        query === 'this'
          ? `Adding the current track to "${playlistName}".`
          : `Finding "${query}" to add to "${playlistName}".`,
    };
  }

  // 4. Like / Favorite current track
  if (
    text === 'like' ||
    text === 'favorite' ||
    text.includes('like this') ||
    text.includes('save this song') ||
    text.includes('add to favorites')
  ) {
    return {
      action: 'like',
      reply: 'Toggled favorite status on the current track.',
    };
  }

  // 5. Loop command
  if (text.includes('loop') || text.includes('repeat')) {
    const isOff =
      text.includes('off') ||
      text.includes('stop') ||
      text.includes('disable') ||
      text.includes('dont') ||
      text.includes("don't");
    return {
      action: 'loop',
      loopState: !isOff,
      reply: `Track repeat ${!isOff ? 'enabled' : 'disabled'}.`,
    };
  }

  // 6. Shuffle command
  if (text.includes('shuffle')) {
    return {
      action: 'shuffle',
      reply: 'Shuffled the playback queue.',
    };
  }

  // 7. Clear Queue command
  if (text.includes('clear queue') || text.includes('empty queue') || text.includes('reset queue')) {
    return {
      action: 'clear_queue',
      reply: 'Cleared the playback queue.',
    };
  }

  // 8. Previous track command
  if (
    text === 'prev' ||
    text === 'previous' ||
    text === 'back' ||
    text.includes('previous song') ||
    text.includes('previous track')
  ) {
    return {
      action: 'previous',
      reply: 'Playing previous track.',
    };
  }

  // 9. Next / Skip command
  if (
    text === 'skip' ||
    text === 'next' ||
    text.includes('play next') ||
    text.includes('skip song') ||
    text.includes('next song') ||
    text.includes('next track')
  ) {
    return {
      action: 'next',
      reply: 'Skipping to next track.',
    };
  }

  // 10. Queue up a song
  const queueMatch =
    trimmed.match(/^(?:queue|add\s+to\s+queue)\s+(.+)$/i) ||
    trimmed.match(/^add\s+(.+?)\s+to\s+(?:the\s+)?queue$/i);
  if (queueMatch) {
    const query = queueMatch[1].trim();
    return {
      action: 'queue',
      query,
      reply: `Searching for "${query}" to queue next.`,
    };
  }

  // 11. Search without immediate auto-play
  const searchMatch = trimmed.match(/^(?:search|find|lookup)\s+(?:for\s+)?(.+)$/i);
  if (searchMatch) {
    const query = searchMatch[1].trim();
    return {
      action: 'search',
      query,
      reply: `Searching YouTube audio for "${query}".`,
    };
  }

  // 12. Play command (explicit)
  const playMatch = trimmed.match(/^(?:play|listen\s+to|stream)\s+(.+)$/i);
  if (playMatch) {
    const query = playMatch[1].trim();
    return {
      action: 'play',
      query,
      reply: `Finding and playing "${query}".`,
    };
  }

  // 13. Resume commands
  if (text === 'play' || text === 'resume' || text === 'unpause' || text === 'continue') {
    return {
      action: 'resume',
      reply: 'Resuming playback.',
    };
  }

  // 14. Pause commands
  if (text === 'pause' || text === 'stop' || text === 'halt') {
    return {
      action: 'pause',
      reply: 'Playback paused.',
    };
  }

  // 15. Help or fallback: if user types a song/artist name directly (>2 chars and not a greeting), search it!
  if (
    text === 'help' ||
    text === 'commands' ||
    text === 'hi' ||
    text === 'hello' ||
    text === 'hey'
  ) {
    return {
      action: 'chat',
      reply: `Ready in zero-limit local command mode. Try:
• "play [song or artist]"
• "search [query]" (pick from results)
• "queue [song]" / "next" / "previous"
• "loop" / "shuffle" / "like"
• "create playlist [name]" / "add this to [playlist]"
• Paste any YouTube video or playlist URL`,
    };
  }

  return {
    action: 'play',
    query: trimmed,
    reply: `Searching and playing "${trimmed}".`,
  };
}

const systemInstruction = `You are an AI audio assistant controlling a personal YouTube audio-only streaming studio.
Classify the user's message into one of these actions:
- 'play': search and immediately play a track (extract 'query').
- 'search': search and display results so the user can pick (extract 'query').
- 'queue': search and add a track to the queue (extract 'query').
- 'pause': pause current playback.
- 'resume': resume current playback.
- 'next': skip to next track.
- 'previous': go back to previous track.
- 'shuffle': shuffle the current queue.
- 'like': favorite/like the currently playing track.
- 'loop': toggle repeat ('loopState' boolean).
- 'clear_queue': clear the queue.
- 'create_playlist': create a playlist (extract 'playlistName').
- 'add_to_playlist': add a track to a playlist (extract 'playlistName' and 'query'; use "this" for current track).
- 'play_playlist': load and play a playlist (extract 'playlistName').
- 'chat': general conversation or help.

Return valid JSON only:
{
  "action": "play" | "search" | "queue" | "pause" | "resume" | "next" | "previous" | "shuffle" | "like" | "loop" | "clear_queue" | "create_playlist" | "add_to_playlist" | "play_playlist" | "chat",
  "query"?: string,
  "loopState"?: boolean,
  "playlistName"?: string,
  "reply": string
}`;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { message } = body;

    if (!message || typeof message !== 'string') {
      return NextResponse.json({ error: 'Missing message parameter' }, { status: 400 });
    }

    const groqKey = process.env.GROQ_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY || process.env.NEXT_PUBLIC_GEMINI_API_KEY;

    // 1. Groq (optional)
    if (groqKey && groqKey !== 'your_groq_api_key_here') {
      try {
        const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${groqKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: 'llama-3.3-70b-versatile',
            messages: [
              { role: 'system', content: systemInstruction },
              { role: 'user', content: message },
            ],
            response_format: { type: 'json_object' },
            temperature: 0.1,
          }),
          signal: AbortSignal.timeout(6000),
        });

        if (groqRes.ok) {
          const data = await groqRes.json();
          const content = data.choices?.[0]?.message?.content;
          const parsed = JSON.parse(content);
          if (parsed?.action && parsed?.reply) {
            return NextResponse.json(parsed);
          }
        }
      } catch (err: unknown) {
        console.warn('[API /chat] Groq fallback:', err instanceof Error ? err.message : String(err));
      }
    }

    // 2. Gemini (optional, modern model with graceful fallback)
    if (geminiKey && geminiKey !== 'your_actual_gemini_api_key_here') {
      const genAI = new GoogleGenerativeAI(geminiKey);
      for (const modelName of ['gemini-2.5-flash', 'gemini-2.0-flash']) {
        try {
          const model = genAI.getGenerativeModel({
            model: modelName,
            systemInstruction,
          });
          const response = await model.generateContent({
            contents: [{ role: 'user', parts: [{ text: message }] }],
            generationConfig: { responseMimeType: 'application/json' },
          });
          const parsed = JSON.parse(response.response.text());
          if (parsed?.action && parsed?.reply) {
            return NextResponse.json(parsed);
          }
        } catch (err: unknown) {
          console.warn(
            `[API /chat] ${modelName} fallback:`,
            err instanceof Error ? err.message : String(err)
          );
        }
      }
    }

    // 3. Zero-limit Local Intent Router
    return NextResponse.json(parseMessageLocally(message));
  } catch (err: unknown) {
    console.error('[API /chat] Error:', err);
    return NextResponse.json(
      {
        error: 'Internal Server Error',
        details: err instanceof Error ? err.message : String(err),
      },
      { status: 500 }
    );
  }
}
