package com.audiooo.phone.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke

@Composable
fun NekoCatIcon(
    colors: AudioooColors,
    modifier: Modifier = Modifier
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height

        // Left Ear
        val leftEar = Path().apply {
            moveTo(w * 0.14f, h * 0.40f)
            lineTo(w * 0.25f, h * 0.10f)
            lineTo(w * 0.42f, h * 0.30f)
            close()
        }
        drawPath(leftEar, color = Color.Black)
        drawPath(leftEar, color = colors.neonYellow, style = Stroke(width = w * 0.055f))

        // Right Ear
        val rightEar = Path().apply {
            moveTo(w * 0.86f, h * 0.40f)
            lineTo(w * 0.75f, h * 0.10f)
            lineTo(w * 0.58f, h * 0.30f)
            close()
        }
        drawPath(rightEar, color = Color.Black)
        drawPath(rightEar, color = colors.neonBlue, style = Stroke(width = w * 0.055f))

        // Head Shell
        drawRoundRect(
            color = Color.Black,
            topLeft = Offset(w * 0.16f, h * 0.28f),
            size = Size(w * 0.68f, h * 0.56f),
            cornerRadius = CornerRadius(w * 0.16f, w * 0.16f)
        )
        drawRoundRect(
            color = Color.White,
            topLeft = Offset(w * 0.16f, h * 0.28f),
            size = Size(w * 0.68f, h * 0.56f),
            cornerRadius = CornerRadius(w * 0.16f, w * 0.16f),
            style = Stroke(width = w * 0.05f)
        )

        // Cyber Visor Shades
        val visor = Path().apply {
            moveTo(w * 0.22f, h * 0.44f)
            lineTo(w * 0.78f, h * 0.44f)
            lineTo(w * 0.72f, h * 0.62f)
            lineTo(w * 0.28f, h * 0.62f)
            close()
        }
        drawPath(visor, color = colors.neonBlue)
        drawPath(visor, color = colors.neonPink, style = Stroke(width = w * 0.04f))

        // Glowing Eye Slits inside Visor
        drawLine(
            color = colors.neonGreen,
            start = Offset(w * 0.33f, h * 0.53f),
            end = Offset(w * 0.44f, h * 0.53f),
            strokeWidth = w * 0.06f
        )
        drawLine(
            color = colors.neonGreen,
            start = Offset(w * 0.56f, h * 0.53f),
            end = Offset(w * 0.67f, h * 0.53f),
            strokeWidth = w * 0.06f
        )
    }
}
