package com.bqsqwad.ai

enum class AiMode(
    val id: String,
    val label: String
) {
    GENERAL("general", "General AI"),
    LIVE_VOICE("live-voice", "AI Live Voice"),
    LIVE_CAMERA("live-camera", "AI Live Camera"),
    BUSINESS("business", "AI Business"),
    STUDIO("studio", "Studio"),
    LIFEMATTERS("lifematters", "AI Life Mathis"),
    LEARNING("learning", "AI Learning"),
    COMPANION("companion", "AI Companions"),
    FRONTIER("frontier", "Frontier Lab"),
    TRUTHGUARD("truthguard", "TruthGuard AI")
}

data class AiFeature(
    val id: String,
    val name: String,
    val description: String,
    val mode: AiMode,
    val category: String
)

object Features {

    val all: List<AiFeature> = listOf(
        AiFeature(
            id = "general",
            name = "General AI",
            description = "Chat, reason, write and solve problems.",
            mode = AiMode.GENERAL,
            category = "Core AI"
        ),
        AiFeature(
            id = "live_voice",
            name = "AI Live Voice",
            description = "Talk naturally with BQ Sqwad AI.",
            mode = AiMode.LIVE_VOICE,
            category = "Live AI"
        ),
        AiFeature(
            id = "live_camera",
            name = "AI Live Camera",
            description = "Let BQ Sqwad AI understand what your camera sees.",
            mode = AiMode.LIVE_CAMERA,
            category = "Live AI"
        ),
        AiFeature(
            id = "business",
            name = "AI Business",
            description = "Business planning, ideas and analysis.",
            mode = AiMode.BUSINESS,
            category = "Productivity"
        ),
        AiFeature(
            id = "life_mathis",
            name = "AI Life Mathis",
            description = "Organize goals, decisions and everyday life.",
            mode = AiMode.LIFEMATTERS,
            category = "Productivity"
        ),
        AiFeature(
            id = "learning",
            name = "AI Learning",
            description = "Learn subjects with an AI tutor.",
            mode = AiMode.LEARNING,
            category = "Education"
        ),
        AiFeature(
            id = "companion",
            name = "AI Companions",
            description = "Create useful AI companions for different tasks.",
            mode = AiMode.COMPANION,
            category = "AI Tools"
        ),
        AiFeature(
            id = "truthguard",
            name = "TruthGuard AI",
            description = "Analyze information and identify questionable claims.",
            mode = AiMode.TRUTHGUARD,
            category = "AI Tools"
        ),
        AiFeature(
            id = "frontier",
            name = "Frontier Lab",
            description = "Explore advanced BQ Sqwad AI capabilities.",
            mode = AiMode.FRONTIER,
            category = "Advanced"
        ),
        AiFeature(
            id = "studio",
            name = "Studio",
            description = "Create and work with AI media.",
            mode = AiMode.STUDIO,
            category = "Creation"
        )
    )

    val categories: List<String>
        get() = all.map { it.category }.distinct()

    fun category(name: String): List<AiFeature> {
        return all.filter { it.category == name }
    }

    fun byId(id: String): AiFeature? {
        return all.firstOrNull { it.id == id }
    }
}
