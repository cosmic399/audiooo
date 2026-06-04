import { NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

// Upgraded local parser supporting Playlists & Queue/Loop commands
function parseMessageLocally(message: string) {
  const text = message.trim().toLowerCase();

  // 1. Create Playlist command (e.g. "create a chill playlist" or "create playlist gym")
  const createMatch = message.trim().match(/^(?:create\s+a\s+playlist|create\s+playlist|make\s+a\s+playlist|make\s+playlist)\s+(.+)$/i);
  if (createMatch) {
    const playlistName = createMatch[1].replace(/playlist/i, '').trim();
    return {
      action: 'create_playlist',
      playlistName: playlistName,
      reply: `Created a new playlist named "${playlistName}".`
    };
  }

  // 2. Play Playlist command (e.g. "play my chill playlist" or "play playlist gym")
  const playPlaylistMatch = message.trim().match(/^(?:play\s+my\s+playlist|play\s+playlist)\s+(.+)$/i);
  if (playPlaylistMatch) {
    const playlistName = playPlaylistMatch[1].trim();
    return {
      action: 'play_playlist',
      playlistName: playlistName,
      reply: `Loading and playing playlist "${playlistName}".`
    };
  }

  // 3. Add to Playlist command (e.g. "add this song to chill" or "add lofi to gym")
  // Regex matches: "add [song] to [playlist]"
  const addMatch = message.trim().match(/^add\s+(.+)\s+to\s+(.+)$/i);
  if (addMatch) {
    const query = addMatch[1].trim();
    const playlistName = addMatch[2].replace(/playlist/i, '').trim();
    return {
      action: 'add_to_playlist',
      query: query,
      playlistName: playlistName,
      reply: `Adding "${query}" to your "${playlistName}" playlist.`
    };
  }

  // 4. Loop command
  if (text.includes('loop')) {
    const isOff = text.includes('off') || text.includes('stop') || text.includes('disable') || text.includes('dont') || text.includes("don't");
    return {
      action: 'loop',
      loopState: !isOff,
      reply: `Looping is now ${!isOff ? 'enabled' : 'disabled'} for the current song.`
    };
  }

  // 5. Clear Queue command
  if (text.includes('clear queue') || text.includes('empty queue') || text.includes('reset queue')) {
    return {
      action: 'clear_queue',
      reply: 'Play queue has been cleared.'
    };
  }

  // 6. Next / Skip command
  if (text === 'skip' || text === 'next' || text.includes('play next') || text.includes('skip song') || text.includes('next song')) {
    return {
      action: 'next',
      reply: 'Skipping to the next track.'
    };
  }

  // 7. Queue up a song (e.g. "queue lofi beats" or "add synthwave to queue")
  const queueMatch = message.trim().match(/^(?:queue|add\s+to\s+queue|add)\s+(.+)$/i) ||
                     message.trim().match(/^add\s+(.+)\s+to\s+(?:the\s+)?queue$/i);
  if (queueMatch) {
    const query = queueMatch[1].trim();
    return {
      action: 'queue',
      query: query,
      reply: `Adding "${query}" to the play queue.`
    };
  }

  // 8. Play command (with query)
  const playRegex = /^(?:play|listen\s+to|search\s+for|stream)\s+(.+)$/i;
  const playMatch = message.trim().match(playRegex);
  if (playMatch) {
    const query = playMatch[1].trim();
    return {
      action: 'play',
      query: query,
      reply: `Searching and playing "${query}"!`
    };
  }

  // 9. Resume commands
  if (text === 'play' || text === 'resume' || text === 'unpause' || text === 'continue') {
    return {
      action: 'resume',
      reply: 'Resuming playback.'
    };
  }

  // 10. Pause commands
  if (text === 'pause' || text === 'stop' || text === 'halt') {
    return {
      action: 'pause',
      reply: 'Playback paused.'
    };
  }

  // Default chat fallback
  return {
    action: 'chat',
    reply: `Local Command Mode active. Here are the commands you can use:
• "play [song]" (e.g. "play hip hop")
• "queue [song]" (e.g. "queue jazz")
• "create playlist [name]" (e.g. "create playlist party")
• "add [song] to [playlist]" (e.g. "add this to party")
• "play playlist [name]"
• "loop" / "loop off"
• "next" / "clear queue"`
  };
}

const systemInstruction = `You are an AI router controlling a personal audio streaming console.
Classify the user's message into one of these actions:
- 'play' (wants to search & start streaming a new track immediately. Example: "play jazz"). Extract 'query' parameter.
- 'queue' (wants to search & add a track to the play queue. Example: "queue up synthwave"). Extract 'query' parameter.
- 'pause' (wants to pause playback).
- 'resume' (wants to resume playback).
- 'next' (wants to skip to the next song).
- 'loop' (wants to turn track loop on or off. Example: "loop this song", "turn off repeat"). Extract 'loopState' (boolean).
- 'clear_queue' (wants to wipe the current play queue).
- 'create_playlist' (wants to create a new empty playlist. Example: "make a party playlist"). Extract 'playlistName' parameter.
- 'add_to_playlist' (wants to add a song to a playlist. Example: "add this song to party", "add lo-fi to gym"). Extract 'playlistName' and 'query' (use "this" if they refer to the currently playing song).
- 'play_playlist' (wants to load and play a playlist. Example: "play my party playlist"). Extract 'playlistName' parameter.
- 'chat' (general chat or questions not related to player commands).

You must return a JSON response matching the following schema:
{
  "action": "play" | "queue" | "pause" | "resume" | "next" | "loop" | "clear_queue" | "create_playlist" | "add_to_playlist" | "play_playlist" | "chat",
  "query": string (optional, only include when action is 'play', 'queue', or 'add_to_playlist'),
  "loopState": boolean (optional, only include when action is 'loop'),
  "playlistName": string (optional, only include when action is 'create_playlist', 'add_to_playlist', or 'play_playlist'),
  "reply": string (required, a short natural reply confirming what was done. Under 2 sentences.)
}`;

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const { message } = body;

    if (!message) {
      return NextResponse.json({ error: 'Missing message parameter' }, { status: 400 });
    }

    const groqKey = process.env.GROQ_API_KEY;
    const geminiKey = process.env.NEXT_PUBLIC_GEMINI_API_KEY || process.env.GEMINI_API_KEY;
    
    // 1. ENGINE A: Groq API (If GROQ_API_KEY is configured)
    if (groqKey && groqKey !== 'your_groq_api_key_here') {
      try {
        console.log("Routing chat via Groq API (Llama)...");
        const groqRes = await fetch("https://api.groq.com/openai/v1/chat/completions", {
          method: "POST",
          headers: {
            "Authorization": `Bearer ${groqKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            model: "llama-3.3-70b-versatile",
            messages: [
              { role: "system", content: systemInstruction },
              { role: "user", content: message }
            ],
            response_format: { type: "json_object" },
            temperature: 0.1
          }),
          signal: AbortSignal.timeout(6000)
        });

        if (groqRes.ok) {
          const data = await groqRes.json();
          const content = data.choices?.[0]?.message?.content;
          const parsed = JSON.parse(content);
          if (parsed && parsed.action && parsed.reply) {
            console.log("Groq classification success.");
            return NextResponse.json({
              action: parsed.action,
              query: parsed.query || null,
              loopState: typeof parsed.loopState === 'boolean' ? parsed.loopState : null,
              playlistName: parsed.playlistName || null,
              reply: parsed.reply
            });
          }
        }
      } catch (err: any) {
        console.warn("Groq API routing failure:", err.message);
      }
    }

    // 2. ENGINE B: Gemini API (Fallback or default, using gemini-1.5-flash to bypass the 20-req/day limit on 2.5-flash)
    const isGeminiPlaceholder = !geminiKey || geminiKey === 'your_actual_gemini_api_key_here';
    if (!isGeminiPlaceholder) {
      try {
        console.log("Routing chat via Gemini API (gemini-1.5-flash for rate limit protection)...");
        const genAI = new GoogleGenerativeAI(geminiKey);
        
        // Using gemini-1.5-flash which provides 1,500 free requests per day (vs 2.5-flash's 20 requests)
        const model = genAI.getGenerativeModel({
          model: 'gemini-1.5-flash',
          systemInstruction: systemInstruction
        });

        const response = await model.generateContent({
          contents: [{ role: 'user', parts: [{ text: message }] }],
          generationConfig: {
            responseMimeType: 'application/json',
          }
        });

        const text = response.response.text();
        const parsed = JSON.parse(text);

        if (parsed && parsed.action && parsed.reply) {
          console.log("Gemini 1.5 classification success.");
          return NextResponse.json({
            action: parsed.action,
            query: parsed.query || null,
            loopState: typeof parsed.loopState === 'boolean' ? parsed.loopState : null,
            playlistName: parsed.playlistName || null,
            reply: parsed.reply
          });
        }
      } catch (apiError: any) {
        console.error("Gemini API Error:", apiError.message);
        
        // If it's a rate limit error, inject a helpful warning to the user
        const isQuotaError = apiError.message && apiError.message.includes('429');
        const fallbackResult = parseMessageLocally(message);
        const warningPrefix = isQuotaError 
          ? `[Gemini Quota Exceeded. Fallback local parsing active. Configure a GROQ_API_KEY in .env.local to bypass limits!] \n\n`
          : `[AI Connection Error: ${apiError.message}] \n\n`;
          
        return NextResponse.json({
          ...fallbackResult,
          reply: warningPrefix + fallbackResult.reply
        });
      }
    }

    // 3. ENGINE C: Local Parser (If no API keys configured)
    console.log("Gemini/Groq keys missing. Running local rule-based parser.");
    const localResult = parseMessageLocally(message);
    return NextResponse.json(localResult);

  } catch (err: any) {
    console.error("Chat API error:", err);
    return NextResponse.json({ error: 'Internal Server Error', details: err.message }, { status: 500 });
  }
}
