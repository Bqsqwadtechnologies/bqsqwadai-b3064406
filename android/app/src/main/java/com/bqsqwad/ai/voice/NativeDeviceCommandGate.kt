package com.bqsqwad.ai.voice

/** Mirrors the website's cheap device-command gate so ordinary chat never calls the command interpreter. */
object NativeDeviceCommandGate {
    private val questionOpeners = Regex("^(can|could|would|will|do|does|did|is|are|was|were|should|shall|may|who|what|whats|what's|why|how|when|where|which|tell|explain|describe|write|draft|compose|summar|translate|teach|show me how|help me understand|i want|i need|i would like|please explain|give me)\\b", RegexOption.IGNORE_CASE)
    private val deviceTarget = Regex("\\b(torch|flash ?light|flash|brightness|screen light|volume|mute|dial|dialler|alarm|timer|wi-?fi|hotspot|bluetooth|my phone|maps?|directions?|nearby|near me|camera|phone settings|my location|where am i|settings|whatsapp|youtube|instagram|facebook|telegram|spotify|gmail)\\b", RegexOption.IGNORE_CASE)
    private val imperativeStart = Regex("^(turn|switch|open|launch|start|stop|kill|enable|disable|set|increase|decrease|lower|raise|dim|brighten|mute|unmute|call|dial|ring|text|message|navigate|take me to|power off|shut ?down|restart)\\b", RegexOption.IGNORE_CASE)
    private val directContactCommand = Regex("^(call|dial|ring|text|message)\\s+\\S+", RegexOption.IGNORE_CASE)

    fun couldBeDeviceCommand(text: String): Boolean {
        val clean = text.trim()
        if (clean.isBlank() || clean.length > 120) return false
        if (clean.contains("?")) return false
        if (clean.split(Regex("\\s+")).size > 8) return false
        if (questionOpeners.containsMatchIn(clean)) return false
        if (!imperativeStart.containsMatchIn(clean)) return false
        return deviceTarget.containsMatchIn(clean) || directContactCommand.matches(clean)
    }
}
