'use client';

import { useRef, useEffect } from 'react';
import { Sparkles, Send, Trash2, Loader2, Terminal } from 'lucide-react';
import type { ChatMessage } from '@/lib/types';

interface AiCopilotProps {
  messages: ChatMessage[];
  chatInput: string;
  setChatInput: (val: string) => void;
  isChatLoading: boolean;
  onSendChat: (e?: React.FormEvent, customMsg?: string) => void;
  onClearChat: () => void;
  onQuickAction: (action: 'pause' | 'resume' | 'next' | 'loop' | 'shuffle' | 'clear_queue') => void;
}

const QUICK_CHIPS: Array<
  | { label: string; cmd: string; action?: never }
  | { label: string; action: 'pause' | 'resume' | 'next' | 'loop' | 'shuffle' | 'clear_queue'; cmd?: never }
> = [
  { label: '🎧 Chill Lofi', cmd: 'play chill lofi beats' },
  { label: '🌃 Synthwave', cmd: 'play synthwave night drive' },
  { label: '⏭️ Next', action: 'next' },
  { label: '🔀 Shuffle', action: 'shuffle' },
  { label: '🔁 Loop', action: 'loop' },
  { label: '⏸️ Pause', action: 'pause' },
  { label: '🧹 Clear Queue', action: 'clear_queue' },
];

export default function AiCopilot({
  messages,
  chatInput,
  setChatInput,
  isChatLoading,
  onSendChat,
  onClearChat,
  onQuickAction,
}: AiCopilotProps) {
  const listContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = listContainerRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [messages, isChatLoading]);

  return (
    <section className="studio-panel rounded-3xl p-4 sm:p-5 flex flex-col h-[520px] lg:h-[calc(100vh-148px)] lg:min-h-[480px] lg:max-h-[720px]">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-white/10">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-300">
            <Sparkles className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-white">
                AI Command Copilot
              </h2>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <p className="text-[10px] text-zinc-500">
              Natural commands, playlists & YouTube URLs
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClearChat}
          className="p-2 rounded-xl text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          title="Clear conversation"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Chat History */}
      <div
        ref={listContainerRef}
        className="flex-1 overflow-y-auto pr-1 flex flex-col gap-3 mb-3"
      >
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-line ${
              msg.sender === 'user'
                ? 'self-end bg-emerald-500/20 border border-emerald-500/30 text-emerald-50 rounded-br-md'
                : 'self-start studio-surface text-zinc-200 rounded-bl-md'
            }`}
          >
            {msg.sender === 'ai' && (
              <div className="flex items-center gap-1.5 text-[10px] font-mono text-emerald-400/90 mb-1">
                <Terminal className="w-3 h-3" />
                <span>COPILOT</span>
              </div>
            )}
            <p>{msg.text}</p>
          </div>
        ))}

        {isChatLoading && (
          <div className="self-start studio-surface rounded-2xl rounded-bl-md px-3.5 py-2.5 text-xs text-zinc-300 flex items-center gap-2">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
            <span>Executing command...</span>
          </div>
        )}
      </div>

      {/* Quick Action Pills */}
      <div className="flex gap-1.5 overflow-x-auto pb-2 mb-2 no-scrollbar">
        {QUICK_CHIPS.map((chip, i) => (
          <button
            key={i}
            type="button"
            onClick={() => {
              if (chip.cmd) {
                onSendChat(undefined, chip.cmd);
              } else if (chip.action) {
                onQuickAction(chip.action);
              }
            }}
            className="px-2.5 py-1.5 rounded-xl studio-surface studio-surface-hover text-[11px] font-medium text-zinc-300 hover:text-white whitespace-nowrap shrink-0 transition-all cursor-pointer"
          >
            {chip.label}
          </button>
        ))}
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => onSendChat(e)}
        className="flex items-center gap-2 p-1.5 rounded-2xl bg-black/50 border border-white/10 focus-within:border-emerald-400/50 transition-colors"
      >
        <input
          type="text"
          value={chatInput}
          onChange={(e) => setChatInput(e.target.value)}
          disabled={isChatLoading}
          placeholder='Try "play linkin park", "shuffle", "loop"...'
          className="flex-1 min-w-0 bg-transparent px-3 py-2 text-xs text-white placeholder:text-zinc-500 outline-none disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={!chatInput.trim() || isChatLoading}
          className="px-3.5 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-zinc-800 disabled:text-zinc-500 text-zinc-950 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-not-allowed"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Run</span>
        </button>
      </form>
    </section>
  );
}
