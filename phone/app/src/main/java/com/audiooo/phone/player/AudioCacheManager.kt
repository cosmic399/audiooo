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
import androidx.media3.datasource.DefaultDataSource
import androidx.media3.datasource.cache.CacheDataSource
import androidx.media3.datasource.cache.CacheWriter
import androidx.media3.datasource.cache.ContentMetadata
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.datasource.okhttp.OkHttpDataSource
import coil.annotation.ExperimentalCoilApi
import coil.imageLoader
import com.audiooo.phone.data.OkHttpDownloader
import com.audiooo.phone.model.Track
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.job
import kotlinx.coroutines.withContext
import okhttp3.Request
import java.io.File
import java.io.FileOutputStream

data class DownloadedFileResult(
    val displayPath: String,
    val localUri: String,
    val sizeBytes: Long
)

@OptIn(UnstableApi::class)
object AudioCacheManager {

    private const val MAX_CACHE_BYTES = 150L * 1024L * 1024L // 150 MB LRU disk cap for ephemeral streams
    const val DEFAULT_PREFETCH_WINDOW_SEC = 1500L // 25-minute sliding window for long tracks
    private const val BROWSER_USER_AGENT =
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36"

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
        val httpFactory = OkHttpDataSource.Factory(OkHttpDownloader.getInstance().client)
            .setUserAgent(BROWSER_USER_AGENT)

        // Wrap in DefaultDataSource.Factory so Media3 plays BOTH remote https:// and local content:// / file:// offline files
        val upstreamFactory = DefaultDataSource.Factory(context.applicationContext, httpFactory)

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

    private fun estimateBytesPerSec(
        track: Track,
        contentLength: Long,
        effectiveDurationMs: Long
    ): Long {
        if (contentLength > 0L && effectiveDurationMs > 1000L) {
            return (contentLength * 1000L / effectiveDurationMs).coerceIn(4_000L, 128_000L)
        }
        return (track.streamBitrateKbps.coerceIn(64, 320) * 1000L) / 8L
    }

    /**
     * Returns approximate cached seconds available ahead of [positionMs].
     */
    fun getCachedRunwaySecondsAhead(
        context: Context,
        track: Track,
        positionMs: Long,
        durationMs: Long,
        windowSeconds: Long = DEFAULT_PREFETCH_WINDOW_SEC
    ): Long {
        val key = cacheKeyFor(track.id)
        val cache = getCache(context)
        val effectiveDurMs = durationMs.takeIf { it > 0L } ?: (track.durationSec * 1000L)
        val contentLength = ContentMetadata.getContentLength(cache.getContentMetadata(key))
        val bytesPerSec = estimateBytesPerSec(track, contentLength, effectiveDurMs)
        if (bytesPerSec <= 0L) return 0L

        val checkWindowSec = if (windowSeconds <= 0L) DEFAULT_PREFETCH_WINDOW_SEC else windowSeconds
        val startByte = ((positionMs.coerceAtLeast(0L) / 1000.0) * bytesPerSec).toLong()
        val maxCheckBytes = bytesPerSec * checkWindowSec
        val lookahead = if (contentLength > 0L) {
            (contentLength - startByte).coerceIn(0L, maxCheckBytes)
        } else {
            maxCheckBytes
        }
        if (lookahead <= 0L) return checkWindowSec

        val cachedAhead = runCatching { cache.getCachedBytes(key, startByte, lookahead) }.getOrDefault(0L)
        return cachedAhead / bytesPerSec
    }

    @kotlin.OptIn(ExperimentalCoilApi::class)
    fun getEphemeralCacheBytes(context: Context): Long {
        val mediaBytes = runCatching { getCache(context).cacheSpace }.getOrDefault(0L)
        val imageBytes = runCatching { context.applicationContext.imageLoader.diskCache?.size ?: 0L }
            .getOrDefault(0L)
        return mediaBytes + imageBytes
    }

    /**
     * Deletes cached stream chunks for tracks no longer needed (not in active queue/up-next).
     */
    suspend fun pruneCacheKeeping(context: Context, keepTrackIds: Set<String>) = withContext(Dispatchers.IO) {
        val keepKeys = keepTrackIds.map { cacheKeyFor(it) }.toSet()
        val cache = getCache(context)
        val existingKeys = runCatching { cache.keys.toSet() }.getOrDefault(emptySet())
        existingKeys.forEach { key ->
            if (key !in keepKeys) {
                runCatching { cache.removeResource(key) }
            }
        }
    }

    /**
     * Cleans unneeded ephemeral streaming + image disk cache (never touches saved offline files in Music/Audiooo).
     */
    @kotlin.OptIn(ExperimentalCoilApi::class)
    suspend fun clearEphemeralCache(
        context: Context,
        preserveTrackIds: Set<String> = emptySet()
    ) = withContext(Dispatchers.IO) {
        val preserveKeys = preserveTrackIds.map { cacheKeyFor(it) }.toSet()
        val cache = getCache(context)
        val keys = runCatching { cache.keys.toSet() }.getOrDefault(emptySet())
        keys.forEach { key ->
            if (key !in preserveKeys) {
                runCatching { cache.removeResource(key) }
            }
        }
        runCatching {
            val loader = context.applicationContext.imageLoader
            loader.memoryCache?.clear()
            loader.diskCache?.clear()
        }
    }

    fun isLocalUriPlayable(context: Context, localUri: String?): Boolean {
        if (localUri.isNullOrBlank()) return false
        return runCatching {
            val uri = Uri.parse(localUri)
            if (uri.scheme == "file") {
                uri.path?.let { File(it).exists() } ?: false
            } else {
                context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { true } ?: false
            }
        }.getOrDefault(false)
    }

    fun deleteLocalFile(context: Context, localUri: String?): Boolean {
        if (localUri.isNullOrBlank()) return false
        return runCatching {
            val uri = Uri.parse(localUri)
            if (uri.scheme == "file") {
                uri.path?.let { File(it).delete() } ?: false
            } else {
                context.contentResolver.delete(uri, null, null) > 0
            }
        }.getOrDefault(false)
    }

    /**
     * Sliding-window prefetch:
     * - Tracks <= [windowSeconds] (or [windowSeconds] <= 0 for full mode) cache 100% from byte 0.
     * - Longer tracks cache [windowSeconds] ahead from [startPositionMs], skipping bytes already on disk.
     */
    suspend fun prefetchSlidingWindow(
        context: Context,
        track: Track,
        streamUrl: String,
        startPositionMs: Long = 0L,
        windowSeconds: Long = DEFAULT_PREFETCH_WINDOW_SEC
    ) = withContext(Dispatchers.IO) {
        val key = cacheKeyFor(track.id)
        val cache = getCache(context)
        val contentLength = ContentMetadata.getContentLength(cache.getContentMetadata(key))
        val effectiveDurMs = track.durationSec * 1000L
        val bytesPerSec = estimateBytesPerSec(track, contentLength, effectiveDurMs)

        val cacheFullTrack = windowSeconds <= 0L || (track.durationSec in 1L..windowSeconds)
        val startByte = if (cacheFullTrack || startPositionMs <= 0L) {
            0L
        } else {
            ((startPositionMs.coerceAtLeast(0L) / 1000.0) * bytesPerSec).toLong()
        }

        val lengthBytes = if (cacheFullTrack) {
            C.LENGTH_UNSET.toLong()
        } else {
            val targetBytes = bytesPerSec * windowSeconds
            if (contentLength > 0L) {
                (contentLength - startByte).coerceIn(1L, targetBytes)
            } else {
                targetBytes
            }
        }

        val probeBytes = if (lengthBytes > 0L) lengthBytes.coerceAtMost(256L * 1024L) else 256L * 1024L
        if (cache.getCachedBytes(key, startByte, probeBytes) >= probeBytes &&
            lengthBytes > 0L &&
            cache.getCachedBytes(key, startByte, lengthBytes) >= (lengthBytes * 9L) / 10L
        ) {
            return@withContext
        }

        val dataSource = provideCacheDataSourceFactory(context).createDataSource()
        val dataSpec = DataSpec.Builder()
            .setUri(Uri.parse(streamUrl))
            .setKey(key)
            .setPosition(startByte)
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
        extension: String,
        onProgress: (Float) -> Unit = {}
    ): Result<DownloadedFileResult> = withContext(Dispatchers.IO) {
        runCatching {
            val safeName = track.title
                .replace(Regex("[^a-zA-Z0-9._ -]"), "")
                .trim()
                .ifBlank { "audiooo_${track.id}" }
                .take(64)
            val uniqueName = "${safeName}_${track.id.take(6)}.$extension"
            val mimeType = if (extension == "m4a") "audio/mp4" else "audio/webm"

            val req = Request.Builder()
                .url(streamUrl)
                .header("User-Agent", BROWSER_USER_AGENT)
                .header("Accept", "*/*")
                .header("Referer", "https://www.youtube.com/")
                .get()
                .build()

            val call = OkHttpDownloader.getInstance().client.newCall(req)
            val jobHandle = currentCoroutineContext().job.invokeOnCompletion { cause ->
                if (cause != null) {
                    call.cancel()
                }
            }
            try {
                call.execute().use { res ->
                    if (!res.isSuccessful) {
                        throw IllegalStateException("Download failed HTTP ${res.code}")
                    }
                    val body = res.body ?: throw IllegalStateException("Empty audio body")
                    val totalBytes = body.contentLength()
                    var written = 0L
                    val buffer = ByteArray(16 * 1024)

                    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        val values = ContentValues().apply {
                            put(MediaStore.Downloads.DISPLAY_NAME, uniqueName)
                            put(MediaStore.Downloads.TITLE, track.title)
                            put(MediaStore.Downloads.MIME_TYPE, mimeType)
                            put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS + "/Audiooo")
                            put(MediaStore.Downloads.IS_PENDING, 1)
                        }
                        val resolver = context.contentResolver
                        val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
                            ?: throw IllegalStateException("Could not create MediaStore Downloads entry")

                        try {
                            resolver.openOutputStream(uri)?.use { out ->
                                body.byteStream().use { input ->
                                    while (true) {
                                        currentCoroutineContext().ensureActive()
                                        val read = input.read(buffer)
                                        if (read == -1) break
                                        out.write(buffer, 0, read)
                                        written += read
                                        if (totalBytes > 0) {
                                            onProgress((written.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                                        }
                                    }
                                }
                            } ?: throw IllegalStateException("Could not open output stream")

                            values.clear()
                            values.put(MediaStore.Downloads.IS_PENDING, 0)
                            resolver.update(uri, values, null, null)
                            onProgress(1f)
                            DownloadedFileResult(
                                displayPath = "Download/Audiooo/$uniqueName",
                                localUri = uri.toString(),
                                sizeBytes = written
                            )
                        } catch (e: Throwable) {
                            runCatching { resolver.delete(uri, null, null) }
                            if (e is CancellationException) throw e
                            throw e
                        }
                    } else {
                        @Suppress("DEPRECATION")
                        val dir = File(
                            Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOWNLOADS),
                            "Audiooo"
                        ).apply { mkdirs() }
                        val outFile = File(dir, uniqueName)
                        try {
                            FileOutputStream(outFile).use { out ->
                                body.byteStream().use { input ->
                                    while (true) {
                                        currentCoroutineContext().ensureActive()
                                        val read = input.read(buffer)
                                        if (read == -1) break
                                        out.write(buffer, 0, read)
                                        written += read
                                        if (totalBytes > 0) {
                                            onProgress((written.toFloat() / totalBytes.toFloat()).coerceIn(0f, 1f))
                                        }
                                    }
                                }
                            }
                            onProgress(1f)
                            DownloadedFileResult(
                                displayPath = outFile.absolutePath,
                                localUri = Uri.fromFile(outFile).toString(),
                                sizeBytes = written
                            )
                        } catch (e: Throwable) {
                            runCatching { outFile.delete() }
                            if (e is CancellationException) throw e
                            throw e
                        }
                    }
                }
            } finally {
                jobHandle.dispose()
            }
        }
    }
}
