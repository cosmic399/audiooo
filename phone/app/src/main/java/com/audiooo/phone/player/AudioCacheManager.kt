package com.audiooo.phone.player

import android.content.ContentValues
import android.content.Context
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import androidx.annotation.OptIn
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.DataSpec
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.datasource.okhttp.OkHttpDataSource
import com.audiooo.phone.data.OkHttpDownloader
import com.audiooo.phone.model.Track
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream

@OptIn(UnstableApi::class)
object AudioCacheManager {

    private const val MAX_CACHE_BYTES = 512L * 1024L * 1024L // 512 MB LRU disk cache
    private const val MAX_PREFETCH_SECONDS = 1500L // 25-minute cap for long tracks

    @Volatile
    private var simpleCache: SimpleCache? = null

    fun cacheKeyFor(trackId: String): String = "yt_$trackId"

    fun getCache(context: Context): SimpleCache {
        return simpleCache ?: synchronized(this) {
            simpleCache ?: run {
                val appCtx = context.applicationContext
                val dir = File(appCtx.cacheDir, "audiooo_media_cache")
                val dbProvider = StandaloneDatabaseProvider(appCtx)
                val evictor = LeastRecentlyUsedCacheEvictor(MAX_CACHE_BYTES)
                SimpleCache(dir, evictor, dbProvider).also { simpleCache = it }
            }
        }
    }

    fun provideCacheDataSourceFactory(context: Context): CacheDataSource.Factory {
        val upstreamFactory = OkHttpDataSource.Factory(OkHttpDownloader.getInstance().client)
            .setUserAgent(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"
            )

        return CacheDataSource.Factory()
            .setCache(getCache(context))
            .setUpstreamDataSourceFactory(upstreamFactory)
            .setFlags(CacheDataSource.FLAG_IGNORE_CACHE_ON_ERROR)
    }

    fun isTrackCached(context: Context, trackId: String): Boolean {
        val key = cacheKeyFor(trackId)
        val cachedBytes = runCatching { getCache(context).getCachedBytes(key, 0L, 64L * 1024L) }
            .getOrDefault(0L)
        return cachedBytes > 0L
    }

    /**
     * Caches full audio for songs <= 25 min, or first 25 minutes for long mixes/podcasts.
     */
    suspend fun prefetchTrackWith25MinCap(
        context: Context,
        track: Track,
        streamUrl: String
    ) = withContext(Dispatchers.IO) {
        val key = cacheKeyFor(track.id)
        val cache = getCache(context)
        if (cache.getCachedBytes(key, 0L, 64L * 1024L) > 512L * 1024L) {
            return@withContext
        }

        val lengthBytes = if (track.durationSec in 1..MAX_PREFETCH_SECONDS) {
            C.LENGTH_UNBOUNDED.toLong()
        } else {
            // Bytes per second = bitrateKbps * 1000 / 8; 25 minutes = 1500 seconds
            val bps = (track.streamBitrateKbps.coerceIn(64, 320) * 1000L) / 8L
            bps * MAX_PREFETCH_SECONDS
        }

        val dataSource = provideCacheDataSourceFactory(context).createDataSource()
        val dataSpec = DataSpec.Builder()
            .setUri(Uri.parse(streamUrl))
            .setKey(key)
            .setPosition(0L)
            .setLength(lengthBytes)
            .build()

        runCatching {
            CacheWriter(dataSource, dataSpec, null, null).cache()
        }
    }

    suspend fun downloadTrackToMusic(
        context: Context,
        track: Track,
        streamUrl: String,
        extension: String
    ): Result<String> = withContext(Dispatchers.IO) {
        runCatching {
            val safeName = track.title
                .replace(Regex("[^a-zA-Z0-9._ -]"), "")
                .trim()
                .ifBlank { "audiooo_${track.id}" }
                .take(64)
            val fileName = "$safeName.$extension"
            val mimeType = if (extension == "m4a") "audio/mp4" else "audio/webm"

            val req = Request.Builder().url(streamUrl).get().build()
            OkHttpDownloader.getInstance().client.newCall(req).execute().use { res ->
                if (!res.isSuccessful) {
                    throw IllegalStateException("Download failed HTTP ${res.code}")
                }
                val body = res.body ?: throw IllegalStateException("Empty audio body")

                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    val values = ContentValues().apply {
                        put(MediaStore.Audio.Media.DISPLAY_NAME, fileName)
                        put(MediaStore.Audio.Media.TITLE, track.title)
                        put(MediaStore.Audio.Media.ARTIST, track.artist)
                        put(MediaStore.Audio.Media.MIME_TYPE, mimeType)
                        put(MediaStore.Audio.Media.RELATIVE_PATH, Environment.DIRECTORY_MUSIC + "/Audiooo")
                        put(MediaStore.Audio.Media.IS_PENDING, 1)
                    }
                    val resolver = context.contentResolver
                    val uri = resolver.insert(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, values)
                        ?: throw IllegalStateException("Could not create MediaStore audio entry")

                    resolver.openOutputStream(uri)?.use { out ->
                        body.byteStream().use { input -> input.copyTo(out) }
                    } ?: throw IllegalStateException("Could not open output stream")

                    values.clear()
                    values.put(MediaStore.Audio.Media.IS_PENDING, 0)
                    resolver.update(uri, values, null, null)
                    "Music/Audiooo/$fileName"
                } else {
                    @Suppress("DEPRECATION")
                    val dir = File(
                        Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MUSIC),
                        "Audiooo"
                    ).apply { mkdirs() }
                    val outFile = File(dir, fileName)
                    FileOutputStream(outFile).use { out ->
                        body.byteStream().use { input -> input.copyTo(out) }
                    }
                    outFile.absolutePath
                }
            }
        }
    }
}
