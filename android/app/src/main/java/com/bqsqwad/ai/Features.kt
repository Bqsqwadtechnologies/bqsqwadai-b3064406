package com.bqsqwad.ai

enum class AiMode(
    val id: String,
    val label: String
) {
    GENERAL(
        "general",
        "General AI"
    ),

    LIVE_VOICE(
        "live-voice",
        "AI Live Voice"
    ),

    LIVE_CAMERA(
        "live-camera",
        "AI Live Camera"
    ),

    BUSINESS(
        "business",
        "AI Business"
    ),

    STUDIO(
        "studio",
        "Studio"
    ),

    LIFEMATTERS(
        "lifematters",
        "AI Life Mathis"
    ),

    LEARNING(
        "learning",
        "AI Learning"
    ),

    COMPANION(
        "companion",
        "AI Companions"
    ),

    FRONTIER(
        "frontier",
        "Frontier Lab"
    ),

    TRUTHGUARD(
        "truthguard",
        "TruthGuard AI"
    )
}

data class AiFeature(
    val id: String,
    val title: String,
    val description: String,
    val mode: AiMode
)

val AI_FEATURES =
    listOf(

        AiFeature(
            id = "general",
            title = "General AI",
            description =
                "Chat with BQ Sqwad AI.",
            mode = AiMode.GENERAL
        ),

        AiFeature(
            id = "live_voice",
            title = "AI Live Voice",
            description =
                "Talk naturally with BQ Sqwad AI.",
            mode = AiMode.LIVE_VOICE
        ),

        AiFeature(
            id = "live_camera",
            title = "AI Live Camera",
            description =
                "Let BQ Sqwad AI understand what your camera sees.",
            mode = AiMode.LIVE_CAMERA
        ),

        AiFeature(
            id = "business",
            title = "AI Business",
            description =
                "Business planning and assistance.",
            mode = AiMode.BUSINESS
        ),

        AiFeature(
            id = "lifematters",
            title = "AI Life Mathis",
            description =
                "Planning, decisions and everyday life assistance.",
            mode = AiMode.LIFEMATTERS
        ),

        AiFeature(
            id = "learning",
            title = "AI Learning",
            description =
                "Study and understand difficult subjects.",
            mode = AiMode.LEARNING
        ),

        AiFeature(
            id = "companion",
            title = "AI Companions",
            description =
                "Create and use your AI companion.",
            mode = AiMode.COMPANION
        ),

        AiFeature(
            id = "truthguard",
            title = "TruthGuard AI",
            description =
                "Check information and identify questionable claims.",
            mode = AiMode.TRUTHGUARD
        ),

        AiFeature(
            id = "frontier",
            title = "Frontier Lab",
            description =
                "Explore advanced BQ Sqwad AI capabilities.",
            mode = AiMode.FRONTIER
        ),

        AiFeature(
            id = "studio",
            title = "Studio",
            description =
                "Create AI-powered media and content.",
            mode = AiMode.STUDIO
        )
    )
