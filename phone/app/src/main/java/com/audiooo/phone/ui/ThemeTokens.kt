package com.audiooo.phone.ui

import androidx.compose.ui.graphics.Color
import com.audiooo.phone.model.AppThemeMode

data class AudioooColors(
    val bgTop: Color,
    val bgBase: Color,
    val surface: Color,
    val surfaceElevated: Color,
    val border: Color,
    val textPrimary: Color,
    val textMuted: Color,
    val playBg: Color,
    val playIcon: Color,
    val neonPink: Color,
    val neonBlue: Color,
    val neonYellow: Color,
    val neonGreen: Color,
    val isCyber: Boolean
)

fun colorsFor(mode: AppThemeMode): AudioooColors = when (mode) {
    AppThemeMode.CYBER -> AudioooColors(
        bgTop = Color(0xFF000000),
        bgBase = Color(0xFF000000),
        surface = Color(0xFF0A0A0F),
        surfaceElevated = Color(0xFF14141D),
        border = Color(0x26FFFFFF),
        textPrimary = Color(0xFFFFFFFF),
        textMuted = Color(0xFF9CA3AF),
        playBg = Color(0xFFFF1675),
        playIcon = Color(0xFFFFFFFF),
        neonPink = Color(0xFFFF1675),
        neonBlue = Color(0xFF00F0FF),
        neonYellow = Color(0xFFFCEE0A),
        neonGreen = Color(0xFF39FF14),
        isCyber = true
    )

    AppThemeMode.SPOTIFY -> AudioooColors(
        bgTop = Color(0xFF1B2820),
        bgBase = Color(0xFF121212),
        surface = Color(0xFF181818),
        surfaceElevated = Color(0xFF242424),
        border = Color(0x18FFFFFF),
        textPrimary = Color(0xFFFFFFFF),
        textMuted = Color(0xFFB3B3B3),
        playBg = Color(0xFFFFFFFF),
        playIcon = Color(0xFF000000),
        neonPink = Color(0xFF1DB954),
        neonBlue = Color(0xFF1DB954),
        neonYellow = Color(0xFF1DB954),
        neonGreen = Color(0xFF1DB954),
        isCyber = false
    )
}
