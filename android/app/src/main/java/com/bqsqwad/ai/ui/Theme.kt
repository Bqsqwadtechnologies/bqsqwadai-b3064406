package com.bqsqwad.ai.ui

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

// BQ Sqwad AI identity: pure black app background, dark grey surfaces for cards
// and panels. Matches the website so the two never look like different products.
private val Black = Color(0xFF000000)
private val Panel = Color(0xFF141414)
private val PanelHigh = Color(0xFF1E1E1E)
private val Accent = Color(0xFF4F8DFD)
private val OnDark = Color(0xFFF5F5F5)
private val MutedDark = Color(0xFFA1A1AA)

private val DarkScheme = darkColorScheme(
    primary = Accent,
    onPrimary = Color.White,
    background = Black,
    onBackground = OnDark,
    surface = Panel,
    onSurface = OnDark,
    surfaceVariant = PanelHigh,
    onSurfaceVariant = MutedDark,
    outline = Color(0xFF2A2A2A),
)

private val LightScheme = lightColorScheme(
    primary = Accent,
    onPrimary = Color.White,
    background = Color(0xFFFFFFFF),
    onBackground = Color(0xFF0B0B0B),
    surface = Color(0xFFF4F4F5),
    onSurface = Color(0xFF0B0B0B),
    surfaceVariant = Color(0xFFE7E7EA),
    onSurfaceVariant = Color(0xFF52525B),
    outline = Color(0xFFD4D4D8),
)

@Composable
fun BqTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = if (isSystemInDarkTheme()) DarkScheme else LightScheme,
        content = content,
    )
}
