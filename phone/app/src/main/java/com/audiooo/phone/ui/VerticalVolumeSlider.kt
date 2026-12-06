package com.audiooo.phone.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlin.math.roundToInt

@Composable
fun VerticalVolumeSlider(
    value: Float,
    onValueChange: (Float) -> Unit,
    colors: AudioooColors,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier.width(34.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.SpaceBetween
    ) {
        Text(
            text = "${(value * 100).roundToInt()}",
            color = colors.neonGreen,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            fontFamily = FontFamily.Monospace
        )

        Canvas(
            modifier = Modifier
                .width(26.dp)
                .height(166.dp)
                .pointerInput(Unit) {
                    detectTapGestures { offset ->
                        val next = (1f - (offset.y / size.height.toFloat())).coerceIn(0f, 1f)
                        onValueChange(next)
                    }
                }
                .pointerInput(Unit) {
                    detectVerticalDragGestures { change, _ ->
                        change.consume()
                        val next = (1f - (change.position.y / size.height.toFloat())).coerceIn(0f, 1f)
                        onValueChange(next)
                    }
                }
        ) {
            val railWidth = 4.dp.toPx()
            val centerX = size.width / 2f

            // Background rail
            drawRoundRect(
                color = colors.surfaceElevated,
                topLeft = Offset(centerX - railWidth / 2f, 0f),
                size = Size(railWidth, size.height),
                cornerRadius = CornerRadius(railWidth, railWidth)
            )

            // Active fill from bottom up
            val fillH = size.height * value.coerceIn(0f, 1f)
            val fillTop = size.height - fillH
            drawRoundRect(
                brush = Brush.verticalGradient(
                    colors = listOf(colors.neonGreen, colors.neonBlue, colors.neonPink)
                ),
                topLeft = Offset(centerX - railWidth / 2f, fillTop),
                size = Size(railWidth, fillH),
                cornerRadius = CornerRadius(railWidth, railWidth)
            )

            // Minimalist glowing thumb
            drawCircle(
                color = if (colors.isCyber) colors.neonYellow else androidx.compose.ui.graphics.Color.White,
                radius = 6.dp.toPx(),
                center = Offset(centerX, fillTop.coerceIn(6.dp.toPx(), size.height - 6.dp.toPx()))
            )
        }

        Text(
            text = "VOL",
            color = colors.textMuted,
            fontSize = 10.sp,
            fontWeight = FontWeight.SemiBold,
            fontFamily = FontFamily.Monospace
        )
    }
}
