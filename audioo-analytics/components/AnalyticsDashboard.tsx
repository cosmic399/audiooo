'use client';

import { useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Clock,
  Copy,
  Database,
  Download,
  Headphones,
  LogOut,
  RefreshCw,
  Search,
  Smartphone,
  Sparkles,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { ConsolidatedAnalytics } from '@/lib/types';
import { cn, formatDuration, formatHours } from '@/lib/utils';

type TabKey = 'overview' | 'tracks' | 'events' | 'account';

interface DashboardProps {
  initialData: ConsolidatedAnalytics;
  username: string;
  syncToken: string;
  usingDefaultPassword: boolean;
  usingDefaultSyncToken: boolean;
}

export function AnalyticsDashboard({
  initialData,
  username,
  syncToken,
  usingDefaultPassword,
  usingDefaultSyncToken,
}: DashboardProps) {
  const router = useRouter();
  const [data, setData] = useState<ConsolidatedAnalytics>(initialData);
  const [tab, setTab] = useState<TabKey>('overview');
  const [profileFilter, setProfileFilter] = useState<string>(initialData.selectedProfile || 'ALL');
  const [loading, setLoading] = useState(false);
  const [trackSearch, setTrackSearch] = useState('');
  const [eventFilter, setEventFilter] = useState<string>('ALL');
  const [hoveredHour, setHoveredHour] = useState<number | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  const originUrl =
    typeof window !== 'undefined' ? window.location.origin : 'https://audioo-analytics.vercel.app';

  async function refreshData(targetProfile = profileFilter) {
    setLoading(true);
    try {
      const res = await fetch(`/api/analytics?profile=${encodeURIComponent(targetProfile)}`, {
        cache: 'no-store',
      });
      if (res.status === 401) {
        router.push('/login');
        return;
      }
      if (res.ok) {
        const next = (await res.json()) as ConsolidatedAnalytics;
        setData(next);
      }
    } finally {
      setLoading(false);
    }
  }

  async function handleSeedSample() {
    setLoading(true);
    try {
      await fetch('/api/analytics/test-seed', { method: 'POST' });
      await refreshData(profileFilter);
    } finally {
      setLoading(false);
    }
  }

  async function handleResetData() {
    setConfirmResetOpen(false);
    setLoading(true);
    try {
      await fetch(`/api/analytics?profile=${encodeURIComponent(profileFilter)}`, {
        method: 'DELETE',
      });
      await refreshData('ALL');
      setProfileFilter('ALL');
    } finally {
      setLoading(false);
    }
  }

  async function handleLogout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  function copyText(key: string, val: string) {
    navigator.clipboard.writeText(val);
    setCopiedField(key);
    window.setTimeout(() => setCopiedField(null), 1800);
  }

  const maxHourly = useMemo(
    () => Math.max(1, ...data.hourlyDistribution.map((h) => h.events)),
    [data.hourlyDistribution]
  );

  const maxWeekday = useMemo(
    () => Math.max(1, ...data.weekdayDistribution.map((w) => w.events)),
    [data.weekdayDistribution]
  );

  const filteredTracks = useMemo(() => {
    const q = trackSearch.trim().toLowerCase();
    if (!q) return data.topTracks;
    return data.topTracks.filter(
      (t) => t.title.toLowerCase().includes(q) || t.artist.toLowerCase().includes(q)
    );
  }, [data.topTracks, trackSearch]);

  const filteredEvents = useMemo(() => {
    if (eventFilter === 'ALL') return data.recentEvents;
    return data.recentEvents.filter((e) => e.eventType === eventFilter);
  }, [data.recentEvents, eventFilter]);

  const storageLabel =
    data.storageMode === 'postgres'
      ? 'Postgres Connected'
      : data.storageMode === 'supabase'
        ? 'Supabase Connected'
        : 'Local / Temp Store';

  return (
    <div className="min-h-dvh bg-zinc-950 text-zinc-100">
      {/* Header Navigation */}
      <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex size-9 items-center justify-center rounded-lg border border-emerald-500/30 bg-emerald-500/10 text-emerald-400">
              <Headphones className="size-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-balance text-sm font-bold text-zinc-100 sm:text-base">
                  Audiooo Analytics
                </h1>
                <span
                  className={cn(
                    'rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold',
                    data.storageMode === 'local-file'
                      ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                      : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                  )}
                >
                  {storageLabel}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                Signed in as <span className="font-mono text-zinc-200">{username}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              id="profile-filter"
              name="profileFilter"
              aria-label="Filter by device"
              value={profileFilter}
              onChange={(e) => {
                const next = e.target.value;
                setProfileFilter(next);
                void refreshData(next);
              }}
              className="rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 focus:border-emerald-500 focus:outline-none"
            >
              <option value="ALL">All Devices ({data.profiles.length})</option>
              {data.profiles.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => refreshData(profileFilter)}
              aria-label="Refresh analytics"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition-transform duration-150 ease-out active:scale-95"
            >
              <RefreshCw className={cn('size-3.5', loading && 'animate-spin')} />
              Refresh
            </button>

            <button
              type="button"
              onClick={handleLogout}
              aria-label="Sign out"
              className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition-transform duration-150 ease-out active:scale-95"
            >
              <LogOut className="size-3.5" />
              Sign out
            </button>
          </div>
        </div>

        {/* Section Tabs */}
        <div className="mx-auto flex max-w-6xl gap-1 px-4 pb-2 sm:px-6">
          {(
            [
              { key: 'overview', label: 'Overview', icon: BarChart3 },
              { key: 'tracks', label: 'Tracks & Affinity', icon: Sparkles },
              { key: 'events', label: 'Live Events', icon: Activity },
              { key: 'account', label: 'Account & Phone Sync', icon: UserCheck },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors duration-150 ease-out',
                  active
                    ? 'bg-emerald-500 text-zinc-950'
                    : 'text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
                )}
              >
                <Icon className="size-3.5" />
                {item.label}
              </button>
            );
          })}
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
        {/* Empty State Action */}
        {data.kpis.totalEvents === 0 && data.kpis.totalPlays === 0 && tab !== 'account' && (
          <section className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-6">
            <h2 className="text-balance text-base font-bold text-zinc-100">
              No synced phone telemetry yet
            </h2>
            <p className="mt-1 max-w-xl text-pretty text-sm text-zinc-400">
              Open Settings on your Audiooo Android app and paste this site URL and sync key, or load a sample batch right now to verify every metric chart.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <button
                type="button"
                onClick={handleSeedSample}
                disabled={loading}
                className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-bold text-zinc-950 transition-transform duration-150 ease-out active:scale-95"
              >
                Send Sample Telemetry Batch
              </button>
              <button
                type="button"
                onClick={() => setTab('account')}
                className="rounded-lg border border-zinc-700 bg-zinc-900 px-4 py-2 text-xs font-semibold text-zinc-200"
              >
                View Phone Pairing Setup
              </button>
            </div>
          </section>
        )}

        {tab === 'overview' && (
          <>
            {/* Primary KPI Strip */}
            <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <KpiCard
                label="Devices Using App"
                value={`${data.kpis.activeDevicesCount}`}
                sub={`${data.kpis.activeDevices24h} active in last 24h`}
              />
              <KpiCard
                label="Listening Time"
                value={formatHours(data.kpis.totalListenSec)}
                sub={`${formatDuration(data.kpis.totalListenSec)} recorded`}
              />
              <KpiCard
                label="Completion Rate"
                value={`${data.kpis.completionRatePct}%`}
                sub={`${data.kpis.totalCompletes} finished vs ${data.kpis.totalSkips} early skips`}
              />
              <KpiCard
                label="Average Speed"
                value={`${data.kpis.avgSpeed.toFixed(2)}x`}
                sub={`Peak hour ${String(data.kpis.peakHour).padStart(2, '0')}:00`}
              />
              <KpiCard
                label="Tracked Songs"
                value={`${data.kpis.uniqueTracks}`}
                sub={`${data.kpis.totalPlays} plays • ${data.kpis.downloadsCount} offline`}
              />
            </section>

            {/* Live Device Fleet & Latest Plays Across Devices */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-balance text-sm font-bold text-zinc-100">
                      Device Fleet ({data.devices.length})
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Click any device to inspect its individual listening stats
                    </p>
                  </div>
                  {profileFilter !== 'ALL' && (
                    <button
                      type="button"
                      onClick={() => {
                        setProfileFilter('ALL');
                        void refreshData('ALL');
                      }}
                      className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-emerald-300"
                    >
                      Show All
                    </button>
                  )}
                </div>

                {data.devices.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No phones synced yet. Devices appear here automatically when users close the app.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.devices.map((dev) => (
                      <button
                        key={dev.profileId}
                        type="button"
                        onClick={() => {
                          setProfileFilter(dev.profileId);
                          void refreshData(dev.profileId);
                        }}
                        className="flex w-full items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2.5 text-left transition-colors duration-150 hover:border-emerald-500/50"
                      >
                        <div className="min-w-0 flex-1 pr-3">
                          <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
                            <span className="font-mono text-emerald-400">{dev.profileId}</span>
                            <span className="truncate text-zinc-300">{dev.deviceName}</span>
                          </div>
                          <div className="mt-0.5 truncate text-[11px] text-zinc-400">
                            {dev.lastTrackTitle
                              ? `Last played: ${dev.lastTrackTitle}`
                              : 'Waiting for first playback'}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px] tabular-nums">
                          <div className="text-zinc-200">
                            v{dev.appVersion} • {formatDuration(dev.totalListenSec ?? 0)}
                          </div>
                          <div className="text-zinc-500">
                            {dev.downloadsCount} offline • {new Date(dev.lastSyncAtMs).toLocaleTimeString()}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-balance text-sm font-bold text-zinc-100">
                      What Devices Are Playing
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Latest song activity received across your connected phones
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('events')}
                    className="rounded-md border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] font-semibold text-zinc-300"
                  >
                    Full Log
                  </button>
                </div>

                {data.recentEvents.length === 0 ? (
                  <p className="text-xs text-zinc-500">
                    No playback events received yet.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {data.recentEvents.slice(0, 6).map((ev) => (
                      <div
                        key={`ov_${ev.profileId}_${ev.id}`}
                        className="flex items-center justify-between rounded-lg border border-zinc-800/60 bg-zinc-950/60 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 pr-3">
                          <div className="truncate font-semibold text-zinc-100">{ev.title}</div>
                          <div className="truncate text-[11px] text-zinc-400">
                            <span className="font-mono text-emerald-400">{ev.profileId}</span> • {ev.artist}
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px] tabular-nums">
                          <div
                            className={cn(
                              ev.eventType === 'skip_early'
                                ? 'text-rose-400'
                                : ev.eventType === 'complete' || ev.eventType === 'download'
                                  ? 'text-emerald-400'
                                  : 'text-zinc-300'
                            )}
                          >
                            {ev.eventType} ({ev.speed.toFixed(2)}x)
                          </div>
                          <div className="text-zinc-500">
                            {new Date(ev.createdAtMs).toLocaleTimeString()}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>

            {/* Circadian 24h Distribution + Weekday Matrix */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-3">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4 lg:col-span-2">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-balance text-sm font-bold text-zinc-100">
                      24-Hour Listening Pattern
                    </h2>
                    <p className="text-xs text-zinc-400">
                      Music vs fast-speed podcast telemetry by hour of day
                    </p>
                  </div>
                  {hoveredHour !== null && (
                    <div className="rounded-md border border-zinc-700 bg-zinc-950 px-2.5 py-1 font-mono text-xs tabular-nums text-emerald-300">
                      {data.hourlyDistribution[hoveredHour].label}: {data.hourlyDistribution[hoveredHour].events} events
                    </div>
                  )}
                </div>

                <div className="flex h-44 items-end gap-1.5 pt-2">
                  {data.hourlyDistribution.map((h) => {
                    const heightPct = Math.max(4, Math.round((h.events / maxHourly) * 100));
                    const fastShare = h.events > 0 ? Math.round((h.podcastFastEvents / h.events) * 100) : 0;
                    return (
                      <div
                        key={h.hour}
                        onMouseEnter={() => setHoveredHour(h.hour)}
                        onMouseLeave={() => setHoveredHour(null)}
                        className="group flex flex-1 flex-col items-center gap-1"
                      >
                        <div className="flex h-36 w-full items-end">
                          <div
                            style={{ height: `${heightPct}%` }}
                            className="relative w-full overflow-hidden rounded-t bg-emerald-500/80 transition-opacity duration-150 group-hover:bg-emerald-400"
                          >
                            {fastShare > 0 && (
                              <div
                                style={{ height: `${fastShare}%` }}
                                className="absolute inset-x-0 top-0 bg-amber-400/90"
                              />
                            )}
                          </div>
                        </div>
                        <span className="font-mono text-[9px] tabular-nums text-zinc-500">
                          {h.hour % 3 === 0 ? h.hour : ''}
                        </span>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex gap-4 font-mono text-[11px] text-zinc-400">
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-emerald-500/80" /> Standard Speed
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="size-2.5 rounded-sm bg-amber-400/90" /> Fast / Long-Form (1.35x+)
                  </span>
                </div>
              </div>

              {/* Weekday & Speed Breakdown */}
              <div className="space-y-4">
                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                  <h2 className="mb-3 text-balance text-sm font-bold text-zinc-100">
                    Weekly Activity
                  </h2>
                  <div className="space-y-2">
                    {data.weekdayDistribution.map((w) => (
                      <div key={w.day} className="flex items-center gap-2 text-xs">
                        <span className="w-8 font-mono text-zinc-400">{w.day}</span>
                        <div className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-800">
                          <div
                            style={{ width: `${Math.round((w.events / maxWeekday) * 100)}%` }}
                            className="h-full rounded-full bg-emerald-500"
                          />
                        </div>
                        <span className="w-10 text-right font-mono tabular-nums text-zinc-300">
                          {w.events}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                  <h2 className="mb-3 text-balance text-sm font-bold text-zinc-100">
                    Playback Speed Tiers
                  </h2>
                  {data.speedBuckets.length === 0 ? (
                    <p className="text-xs text-zinc-500">No speed events yet.</p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {data.speedBuckets.map((sb) => (
                        <div
                          key={sb.speedLabel}
                          className="rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 font-mono text-xs tabular-nums"
                        >
                          <span className="font-bold text-emerald-400">{sb.speedLabel}</span>{' '}
                          <span className="text-zinc-400">{sb.pct}%</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </section>

            {/* Content Format Breakdown + Top Creators */}
            <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <h2 className="mb-3 text-balance text-sm font-bold text-zinc-100">
                  Cache & Duration Tiers
                </h2>
                <div className="space-y-2.5">
                  {data.durationSegments.map((seg) => (
                    <div
                      key={seg.label}
                      className="flex items-center justify-between rounded-lg border border-zinc-800/80 bg-zinc-950/70 px-3 py-2.5"
                    >
                      <div>
                        <div className="text-xs font-semibold text-zinc-100">{seg.label}</div>
                        <div className="text-[11px] text-zinc-400">{seg.sublabel}</div>
                      </div>
                      <div className="text-right font-mono text-xs tabular-nums">
                        <div className="font-bold text-emerald-400">
                          {seg.tracks} {seg.tracks === 1 ? 'track' : 'tracks'}
                        </div>
                        <div className="text-zinc-400">{formatDuration(seg.listenSec)}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
                <h2 className="mb-3 text-balance text-sm font-bold text-zinc-100">
                  Top Artists & Channels
                </h2>
                {data.topArtists.length === 0 ? (
                  <p className="text-xs text-zinc-500">No artist stats synced yet.</p>
                ) : (
                  <div className="space-y-2">
                    {data.topArtists.map((a) => (
                      <div
                        key={a.artist}
                        className="flex items-center justify-between rounded-lg border border-zinc-800/60 bg-zinc-950/50 px-3 py-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 pr-3">
                          <div className="truncate font-semibold text-zinc-100">{a.artist}</div>
                          <div className="text-[11px] text-zinc-400">
                            {a.tracks} tracks • {a.plays} plays
                          </div>
                        </div>
                        <div className="text-right font-mono tabular-nums">
                          <div className="font-bold text-emerald-400">{formatDuration(a.listenSec)}</div>
                          <div className="text-[11px] text-zinc-400">avg {a.avgAffinity} pts</div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </section>
          </>
        )}

        {tab === 'tracks' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div>
                <h2 className="text-balance text-sm font-bold text-zinc-100">
                  Recommendation Engine Affinity Leaderboard
                </h2>
                <p className="text-xs text-zinc-400">
                  Score = +1.0 Play, +0.25 per 30s, +3.0 Complete, -2.0 Early Skip (&lt;20s), +4.0 Download, +3.0 Playlist Add
                </p>
              </div>
              <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-1.5">
                <Search className="size-3.5 text-zinc-500" />
                <input
                  id="track-filter"
                  name="trackFilter"
                  value={trackSearch}
                  onChange={(e) => setTrackSearch(e.target.value)}
                  placeholder="Filter track or artist..."
                  className="bg-transparent text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none"
                />
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/70">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/60 font-mono text-[11px] text-zinc-400">
                  <tr>
                    <th className="px-4 py-3">Track</th>
                    <th className="px-3 py-3 text-right">Plays</th>
                    <th className="px-3 py-3 text-right">Completes</th>
                    <th className="px-3 py-3 text-right">Early Skips</th>
                    <th className="px-3 py-3 text-right">Listen Time</th>
                    <th className="px-4 py-3 text-right">Affinity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 tabular-nums">
                  {filteredTracks.map((t) => (
                    <tr key={`${t.profileId}_${t.trackId}`} className="hover:bg-zinc-800/30">
                      <td className="max-w-xs px-4 py-2.5">
                        <div className="truncate font-semibold text-zinc-100">{t.title}</div>
                        <div className="truncate text-[11px] text-zinc-400">
                          {t.artist} • <span className="font-mono">{t.profileId}</span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono">{t.playCount}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-emerald-400">{t.completeCount}</td>
                      <td className="px-3 py-2.5 text-right font-mono text-rose-400">{t.skipCount}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{formatDuration(t.totalListenSec)}</td>
                      <td className="px-4 py-2.5 text-right font-mono font-bold text-emerald-300">
                        {t.affinityScore.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                  {filteredTracks.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                        No track metrics recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {data.skippedTracks.length > 0 && (
              <div className="rounded-xl border border-rose-500/25 bg-zinc-900/70 p-4">
                <h3 className="mb-2 text-sm font-bold text-rose-300">
                  Most Skipped Under 20 Seconds (Negative Signal)
                </h3>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {data.skippedTracks.map((s) => (
                    <div
                      key={s.trackId}
                      className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
                    >
                      <span className="truncate pr-2 font-medium text-zinc-200">{s.title}</span>
                      <span className="font-mono tabular-nums text-rose-400">{s.skipCount} skips</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {tab === 'events' && (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
              <div>
                <h2 className="text-balance text-sm font-bold text-zinc-100">
                  Raw Listening Event Log ({data.kpis.totalEvents})
                </h2>
                <p className="text-xs text-zinc-400">
                  Streamed in batches from your Android Audiooo SQLite database
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {['ALL', 'play_start', 'listen_tick', 'complete', 'skip_early', 'download', 'playlist_add'].map(
                  (evtType) => (
                    <button
                      key={evtType}
                      type="button"
                      onClick={() => setEventFilter(evtType)}
                      className={cn(
                        'rounded-md border px-2.5 py-1 font-mono text-[11px] font-semibold',
                        eventFilter === evtType
                          ? 'border-emerald-500 bg-emerald-500/15 text-emerald-300'
                          : 'border-zinc-800 bg-zinc-950 text-zinc-400'
                      )}
                    >
                      {evtType}
                    </button>
                  )
                )}
              </div>
            </div>

            <div className="overflow-x-auto rounded-xl border border-zinc-800 bg-zinc-900/70">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800 bg-zinc-950/60 font-mono text-[11px] text-zinc-400">
                  <tr>
                    <th className="px-4 py-2.5">Signal</th>
                    <th className="px-3 py-2.5">Track</th>
                    <th className="px-3 py-2.5">Device</th>
                    <th className="px-3 py-2.5 text-right">Speed</th>
                    <th className="px-3 py-2.5 text-right">Position</th>
                    <th className="px-4 py-2.5 text-right">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/60 tabular-nums">
                  {filteredEvents.map((ev) => (
                    <tr key={`${ev.profileId}_${ev.id}`} className="hover:bg-zinc-800/30">
                      <td className="px-4 py-2 font-mono font-semibold">
                        <span
                          className={cn(
                            ev.eventType === 'skip_early'
                              ? 'text-rose-400'
                              : ev.eventType === 'complete' || ev.eventType === 'download'
                                ? 'text-emerald-400'
                                : 'text-zinc-300'
                          )}
                        >
                          {ev.eventType}
                        </span>
                      </td>
                      <td className="max-w-xs truncate px-3 py-2 text-zinc-200">{ev.title}</td>
                      <td className="px-3 py-2 font-mono text-zinc-400">{ev.profileId}</td>
                      <td className="px-3 py-2 text-right font-mono">{ev.speed.toFixed(2)}x</td>
                      <td className="px-3 py-2 text-right font-mono">{formatDuration(ev.positionSec)}</td>
                      <td className="px-4 py-2 text-right font-mono text-zinc-400">
                        {new Date(ev.createdAtMs).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                  {filteredEvents.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                        No matching events yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {tab === 'account' && (
          <section className="space-y-4">
            {(usingDefaultPassword || usingDefaultSyncToken || data.storageMode === 'local-file') && (
              <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200">
                <strong>Vercel Production Checklist:</strong>{' '}
                {data.storageMode === 'local-file' &&
                  'Attach Postgres (`DATABASE_URL`) or Supabase (`NEXT_PUBLIC_SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`) in Vercel Environment Variables so telemetry persists permanently across serverless cold starts. '}
                {usingDefaultPassword && 'Set `ADMIN_USERNAME`, `ADMIN_PASSWORD`, and `SESSION_SECRET`. '}
                {usingDefaultSyncToken && 'Set `INGEST_SYNC_TOKEN`.'}
              </div>
            )}

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              {/* Android Sync Connection Card */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Smartphone className="size-4 text-emerald-400" />
                  <h2 className="text-balance text-sm font-bold text-zinc-100">
                    Connect Your Audiooo Android Phone
                  </h2>
                </div>
                <p className="mb-4 text-pretty text-xs text-zinc-400">
                  No account sign-up needed on phones — each device auto-generates a unique Device ID and uploads a batch when the user exits. Paste these defaults only if customizing a build.
                </p>

                <div className="space-y-3">
                  <CopyField
                    label="Analytics Site URL"
                    value={originUrl}
                    copied={copiedField === 'url'}
                    onCopy={() => copyText('url', originUrl)}
                  />
                  <CopyField
                    label="Phone Sync Key (Bearer Token)"
                    value={syncToken}
                    copied={copiedField === 'token'}
                    onCopy={() => copyText('token', syncToken)}
                  />
                </div>
              </div>

              {/* Account, Connected Devices & Export */}
              <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-5">
                <div className="mb-3 flex items-center gap-2">
                  <Database className="size-4 text-emerald-400" />
                  <h2 className="text-balance text-sm font-bold text-zinc-100">
                    Connected Devices & Data Export
                  </h2>
                </div>

                {data.devices.length === 0 ? (
                  <p className="mb-4 text-xs text-zinc-400">
                    No phones have checked in yet. Once your phone syncs, its Profile ID, app version, Downloads count, and playlist summary appear here.
                  </p>
                ) : (
                  <div className="mb-4 space-y-2">
                    {data.devices.map((dev) => (
                      <div
                        key={dev.profileId}
                        className="flex items-center justify-between rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs"
                      >
                        <div>
                          <div className="font-semibold text-zinc-100">
                            {dev.profileId} • {dev.deviceName}
                          </div>
                          <div className="font-mono text-[11px] text-zinc-400">
                            v{dev.appVersion} • {dev.downloadsCount} offline • {dev.playlistsCount} playlists
                          </div>
                        </div>
                        <div className="text-right font-mono text-[11px] text-emerald-400">
                          {new Date(dev.lastSyncAtMs).toLocaleTimeString()}
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <a
                    href={`/api/analytics/export?profile=${encodeURIComponent(profileFilter)}&format=csv`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200"
                  >
                    <Download className="size-3.5" /> Export Tracks CSV
                  </a>
                  <a
                    href={`/api/analytics/export?profile=${encodeURIComponent(profileFilter)}&format=json`}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-950 px-3 py-2 text-xs font-semibold text-zinc-200"
                  >
                    <Download className="size-3.5" /> Export Full JSON
                  </a>
                  <button
                    type="button"
                    onClick={handleSeedSample}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300"
                  >
                    <Sparkles className="size-3.5" /> Test Sample Sync
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300"
                  >
                    <Trash2 className="size-3.5" /> Clear Telemetry
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>

      {/* AlertDialog for destructive clear action */}
      {confirmResetOpen && (
        <div
          role="alertdialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-zinc-800 bg-zinc-900 p-5 shadow-2xl">
            <h3 className="text-base font-bold text-zinc-100">Clear stored telemetry?</h3>
            <p className="mt-1.5 text-pretty text-xs text-zinc-400">
              Deletes synced listening events and track metrics for {profileFilter === 'ALL' ? 'all profiles' : profileFilter}. Your phone local DB remains untouched unless reset separately.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="rounded-lg border border-zinc-700 px-3 py-1.5 text-xs font-semibold text-zinc-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleResetData}
                className="rounded-lg bg-rose-500 px-3 py-1.5 text-xs font-bold text-white"
              >
                Delete Data
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/70 p-4">
      <div className="flex items-center justify-between text-xs font-medium text-zinc-400">
        <span>{label}</span>
        <Clock className="size-3.5 text-zinc-600" />
      </div>
      <div className="mt-2 font-mono text-2xl font-bold tabular-nums text-zinc-100">
        {value}
      </div>
      <div className="mt-1 text-[11px] text-zinc-400">{sub}</div>
    </div>
  );
}

function CopyField({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div>
      <div className="mb-1 text-xs font-medium text-zinc-400">{label}</div>
      <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2">
        <code className="flex-1 truncate font-mono text-xs text-emerald-300">{value}</code>
        <button
          type="button"
          onClick={onCopy}
          className="inline-flex items-center gap-1 rounded border border-zinc-700 bg-zinc-900 px-2 py-1 text-[11px] font-semibold text-zinc-200"
        >
          <Copy className="size-3" />
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}
