package com.bqsqwad.ai

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Brush
import androidx.compose.material.icons.filled.BusinessCenter
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Science
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.ui.graphics.vector.ImageVector

/**
 * The BQ Sqwad AI feature collection, kept in step with the website's
 * `src/lib/modes.ts` and `src/components/chat/FeatureMenu.tsx`. Nothing here is
 * invented: every entry is a mode the backend already serves.
 */
enum class AiMode(val id: String, val label: String) {
    GENERAL("general", "General AI"),
    LIVE_VOICE("live-voice", "AI Live Voice"),
    LIVE_CAMERA("live-camera", "AI Live Camera"),
    BUSINESS("business", "AI Business"),
    STUDIO("studio", "Studio"),
    LIFEMATTERS("lifematters", "AI Life Mathis"),
    LEARNING("learning", "AI Learning"),
    COMPANION("companion", "AI Companions"),
    FRONTIER("frontier", "Frontier Lab"),
    TRUTHGUARD("truthguard", "TruthGuard AI");

    companion object {
        fun of(id: String?): AiMode = entries.firstOrNull { it.id == id } ?: GENERAL
    }
}

data class AiFeature(
    val mode: AiMode,
    val label: String,
    val description: String,
    val category: String,
    val icon: ImageVector,
    /** True when picking it opens its own native screen instead of chat. */
    val opensOwnScreen: Boolean = false,
)

val AI_FEATURES: List<AiFeature> = listOf(
    AiFeature(
        AiMode.GENERAL, "General AI", "Ask anything, any time",
        "CHAT", Icons.Filled.AutoAwesome,
    ),
    AiFeature(
        AiMode.LIVE_VOICE, "AI Live Voice", "Real-time multimodal speech",
        "LIVE", Icons.Filled.Mic, opensOwnScreen = true,
    ),
    AiFeature(
        AiMode.LIVE_CAMERA, "AI Live Camera", "Real-time vision assistant",
        "LIVE", Icons.Filled.CameraAlt, opensOwnScreen = true,
    ),
    AiFeature(
        AiMode.BUSINESS, "AI Business", "Strategic enterprise intelligence",
        "SPECIALIZED", Icons.Filled.BusinessCenter,
    ),
    AiFeature(
        AiMode.LIFEMATTERS, "AI Life Mathis", "Strategic life intelligence engine",
        "SPECIALIZED", Icons.Filled.Explore,
    ),
    AiFeature(
        AiMode.LEARNING, "AI Learning", "Subject intelligence engine",
        "SPECIALIZED", Icons.Filled.School,
    ),
    AiFeature(
        AiMode.COMPANION, "AI Companions", "Relatable persona assistants",
        "SPECIALIZED", Icons.Filled.Favorite,
    ),
    AiFeature(
        AiMode.TRUTHGUARD, "TruthGuard AI", "Verify claims and detect false information",
        "SPECIALIZED", Icons.Filled.VerifiedUser,
    ),
    AiFeature(
        AiMode.FRONTIER, "Frontier Lab", "Deeper reasoning for hard problems",
        "SPECIALIZED", Icons.Filled.Science,
    ),
    AiFeature(
        AiMode.STUDIO, "Studio", "Images, video and professional FX",
        "STUDIO", Icons.Filled.Brush,
    ),
)

val FEATURE_CATEGORIES: List<String> = AI_FEATURES.map { it.category }.distinct()
