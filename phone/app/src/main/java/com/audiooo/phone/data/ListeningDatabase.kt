package com.audiooo.phone.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.audiooo.phone.model.MetricsSummary
import com.audiooo.phone.model.Track
import com.audiooo.phone.model.TrackMetric
import java.util.Calendar

data class UnsyncedListeningEvent(
    val rowId: Long,
    val profileId: String,
    val trackId: String,
    val title: String,
    val artist: String,
    val eventType: String,
    val positionSec: Long,
    val durationSec: Long,
    val speed: Float,
    val hourOfDay: Int,
    val createdAtMs: Long
)

/**
 * Local SQLite telemetry store (`audiooo_metrics.db`) capturing implicit listening signals
 * (`play_start`, `listen_tick`, `complete`, `skip_early`, `download`, `playlist_add`)
 * to compute per-track affinity scores for the recommendation engine and optional Supabase sync.
 */
class ListeningDatabase(context: Context) :
    SQLiteOpenHelper(context.applicationContext, DB_NAME, null, DB_VERSION) {

    override fun onCreate(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS listening_events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                profile_id TEXT NOT NULL,
                track_id TEXT NOT NULL,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                event_type TEXT NOT NULL,
                position_sec INTEGER DEFAULT 0,
                duration_sec INTEGER DEFAULT 0,
                speed REAL DEFAULT 1.0,
                hour_of_day INTEGER DEFAULT 0,
                created_at_ms INTEGER NOT NULL,
                synced INTEGER DEFAULT 0
            )
            """.trimIndent()
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS song_metrics (
                track_id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                artist TEXT NOT NULL,
                play_count INTEGER DEFAULT 0,
                complete_count INTEGER DEFAULT 0,
                skip_count INTEGER DEFAULT 0,
                total_listen_sec INTEGER DEFAULT 0,
                affinity_score REAL DEFAULT 0.0,
                last_listened_ms INTEGER NOT NULL
            )
            """.trimIndent()
        )
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_events_track ON listening_events(track_id)")
        db.execSQL("CREATE INDEX IF NOT EXISTS idx_events_synced ON listening_events(synced)")
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        onCreate(db)
    }

    @Synchronized
    fun recordEvent(
        profileId: String,
        track: Track,
        eventType: String,
        positionSec: Long = 0L,
        speed: Float = 1.0f,
        listenDeltaSec: Long = 0L
    ) {
        val now = System.currentTimeMillis()
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val db = writableDatabase

        db.beginTransaction()
        try {
            val evtValues = ContentValues().apply {
                put("profile_id", profileId)
                put("track_id", track.id)
                put("title", track.title)
                put("artist", track.artist)
                put("event_type", eventType)
                put("position_sec", positionSec.coerceAtLeast(0L))
                put("duration_sec", track.durationSec.coerceAtLeast(0L))
                put("speed", speed.toDouble())
                put("hour_of_day", hour)
                put("created_at_ms", now)
                put("synced", 0)
            }
            db.insert("listening_events", null, evtValues)

            val existing = queryTrackMetricLocked(db, track.id)
            val plays = (existing?.playCount ?: 0) + if (eventType == EVENT_PLAY_START) 1 else 0
            val completes = (existing?.completeCount ?: 0) + if (eventType == EVENT_COMPLETE) 1 else 0
            val skips = (existing?.skipCount ?: 0) + if (eventType == EVENT_SKIP_EARLY) 1 else 0
            val totalListen = (existing?.totalListenSec ?: 0L) + listenDeltaSec.coerceAtLeast(0L)
            val deltaAffinity = when (eventType) {
                EVENT_PLAY_START -> 1.0
                EVENT_LISTEN_TICK -> 0.25
                EVENT_COMPLETE -> 3.0
                EVENT_SKIP_EARLY -> -2.0
                EVENT_DOWNLOAD -> 4.0
                EVENT_PLAYLIST_ADD -> 3.0
                else -> 0.0
            }
            val affinity = ((existing?.affinityScore ?: 0.0) + deltaAffinity)

            val metricValues = ContentValues().apply {
                put("track_id", track.id)
                put("title", track.title)
                put("artist", track.artist)
                put("play_count", plays)
                put("complete_count", completes)
                put("skip_count", skips)
                put("total_listen_sec", totalListen)
                put("affinity_score", affinity)
                put("last_listened_ms", now)
            }
            db.insertWithOnConflict("song_metrics", null, metricValues, SQLiteDatabase.CONFLICT_REPLACE)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    private fun queryTrackMetricLocked(db: SQLiteDatabase, trackId: String): TrackMetric? {
        db.rawQuery(
            """
            SELECT track_id, title, artist, play_count, complete_count, skip_count,
                   total_listen_sec, affinity_score, last_listened_ms
            FROM song_metrics WHERE track_id = ? LIMIT 1
            """.trimIndent(),
            arrayOf(trackId)
        ).use { cursor ->
            if (!cursor.moveToFirst()) return null
            return TrackMetric(
                trackId = cursor.getString(0),
                title = cursor.getString(1),
                artist = cursor.getString(2),
                playCount = cursor.getInt(3),
                completeCount = cursor.getInt(4),
                skipCount = cursor.getInt(5),
                totalListenSec = cursor.getLong(6),
                affinityScore = cursor.getDouble(7),
                lastListenedMs = cursor.getLong(8)
            )
        }
    }

    @Synchronized
    fun getSummary(limit: Int = 5): MetricsSummary {
        val db = readableDatabase
        var totalEvents = 0L
        db.rawQuery("SELECT COUNT(*) FROM listening_events", null).use { c ->
            if (c.moveToFirst()) totalEvents = c.getLong(0)
        }

        var plays = 0L
        var completes = 0L
        var skips = 0L
        var listenSec = 0L
        db.rawQuery(
            """
            SELECT COALESCE(SUM(play_count), 0),
                   COALESCE(SUM(complete_count), 0),
                   COALESCE(SUM(skip_count), 0),
                   COALESCE(SUM(total_listen_sec), 0)
            FROM song_metrics
            """.trimIndent(),
            null
        ).use { c ->
            if (c.moveToFirst()) {
                plays = c.getLong(0)
                completes = c.getLong(1)
                skips = c.getLong(2)
                listenSec = c.getLong(3)
            }
        }

        val top = mutableListOf<TrackMetric>()
        db.rawQuery(
            """
            SELECT track_id, title, artist, play_count, complete_count, skip_count,
                   total_listen_sec, affinity_score, last_listened_ms
            FROM song_metrics
            ORDER BY affinity_score DESC, total_listen_sec DESC
            LIMIT ?
            """.trimIndent(),
            arrayOf(limit.toString())
        ).use { c ->
            while (c.moveToNext()) {
                top.add(
                    TrackMetric(
                        trackId = c.getString(0),
                        title = c.getString(1),
                        artist = c.getString(2),
                        playCount = c.getInt(3),
                        completeCount = c.getInt(4),
                        skipCount = c.getInt(5),
                        totalListenSec = c.getLong(6),
                        affinityScore = c.getDouble(7),
                        lastListenedMs = c.getLong(8)
                    )
                )
            }
        }

        return MetricsSummary(
            totalEvents = totalEvents,
            totalPlays = plays,
            totalCompletes = completes,
            totalSkips = skips,
            totalListenSec = listenSec,
            topTracks = top
        )
    }

    @Synchronized
    fun getUnsyncedEvents(limit: Int = 100): List<UnsyncedListeningEvent> {
        val list = mutableListOf<UnsyncedListeningEvent>()
        readableDatabase.rawQuery(
            """
            SELECT id, profile_id, track_id, title, artist, event_type, position_sec,
                   duration_sec, speed, hour_of_day, created_at_ms
            FROM listening_events
            WHERE synced = 0
            ORDER BY created_at_ms ASC
            LIMIT ?
            """.trimIndent(),
            arrayOf(limit.toString())
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    UnsyncedListeningEvent(
                        rowId = c.getLong(0),
                        profileId = c.getString(1),
                        trackId = c.getString(2),
                        title = c.getString(3),
                        artist = c.getString(4),
                        eventType = c.getString(5),
                        positionSec = c.getLong(6),
                        durationSec = c.getLong(7),
                        speed = c.getFloat(8),
                        hourOfDay = c.getInt(9),
                        createdAtMs = c.getLong(10)
                    )
                )
            }
        }
        return list
    }

    @Synchronized
    fun markEventsSynced(rowIds: List<Long>) {
        if (rowIds.isEmpty()) return
        val db = writableDatabase
        db.beginTransaction()
        try {
            val placeholders = rowIds.joinToString(",") { "?" }
            val args = rowIds.map { it.toString() }.toTypedArray()
            db.execSQL("UPDATE listening_events SET synced = 1 WHERE id IN ($placeholders)", args)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    @Synchronized
    fun getAllSongMetrics(limit: Int = 500): List<TrackMetric> {
        val list = mutableListOf<TrackMetric>()
        readableDatabase.rawQuery(
            """
            SELECT track_id, title, artist, play_count, complete_count, skip_count,
                   total_listen_sec, affinity_score, last_listened_ms
            FROM song_metrics
            ORDER BY last_listened_ms DESC
            LIMIT ?
            """.trimIndent(),
            arrayOf(limit.toString())
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    TrackMetric(
                        trackId = c.getString(0),
                        title = c.getString(1),
                        artist = c.getString(2),
                        playCount = c.getInt(3),
                        completeCount = c.getInt(4),
                        skipCount = c.getInt(5),
                        totalListenSec = c.getLong(6),
                        affinityScore = c.getDouble(7),
                        lastListenedMs = c.getLong(8)
                    )
                )
            }
        }
        return list
    }

    @Synchronized
    fun getPendingSyncCount(): Long {
        readableDatabase.rawQuery("SELECT COUNT(*) FROM listening_events WHERE synced = 0", null).use { c ->
            return if (c.moveToFirst()) c.getLong(0) else 0L
        }
    }

    @Synchronized
    fun clearAll() {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("listening_events", null, null)
            db.delete("song_metrics", null, null)
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    companion object {
        private const val DB_NAME = "audiooo_metrics.db"
        private const val DB_VERSION = 1

        const val EVENT_PLAY_START = "play_start"
        const val EVENT_LISTEN_TICK = "listen_tick"
        const val EVENT_COMPLETE = "complete"
        const val EVENT_SKIP_EARLY = "skip_early"
        const val EVENT_DOWNLOAD = "download"
        const val EVENT_PLAYLIST_ADD = "playlist_add"
    }
}

