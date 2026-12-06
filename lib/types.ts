export interface Track {
  id: string;
  title: string;
  artist: string;
  streamUrl: string;
  thumbnail?: string;
  duration?: number;
  engine?: string;
}

export interface Metrics {
  playCount: number;
  totalTime: number; // seconds
  lastListened: string;
}

export interface ChatMessage {
  sender: 'user' | 'ai';
  text: string;
}

export type ProfileId = 'Guest' | 'Profile A' | 'Profile B';

export function formatTime(time: number): string {
  if (typeof time !== 'number' || Number.isNaN(time) || !Number.isFinite(time) || time < 0) {
    return '0:00';
  }
  const totalSecs = Math.floor(time);
  const hours = Math.floor(totalSecs / 3600);
  const mins = Math.floor((totalSecs % 3600) / 60);
  const secs = totalSecs % 60;
  if (hours > 0) {
    return `${hours}:${mins < 10 ? '0' : ''}${mins}:${secs < 10 ? '0' : ''}${secs}`;
  }
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}
