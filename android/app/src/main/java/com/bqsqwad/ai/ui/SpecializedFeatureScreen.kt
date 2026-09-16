package com.bqsqwad.ai.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Create
import androidx.compose.material.icons.filled.Flask
import androidx.compose.material.icons.filled.Gavel
import androidx.compose.material.icons.filled.GraduationCap
import androidx.compose.material.icons.filled.Lightbulb
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.ChatViewModel

private data class SpecialistSpec(
    val title: String,
    val eyebrow: String,
    val description: String,
    val icon: androidx.compose.ui.graphics.vector.ImageVector,
    val accent: Color,
    val capabilities: List<String>,
    val prompts: List<String>
)

private fun specialistSpec(mode: AiMode): SpecialistSpec = when (mode) {
    AiMode.LEARNING -> SpecialistSpec(
        title = "AI Learning",
        eyebrow = "PERSONAL AI TEACHER",
        description = "Learn concepts step by step, practise with questions, and turn difficult topics into clear explanations.",
        icon = Icons.Default.GraduationCap,
        accent = Color(0xFF7C5CFC),
        capabilities = listOf("Step-by-step teaching", "Revision support", "Practice questions", "Clear explanations"),
        prompts = listOf("Teach me this topic from the beginning", "Quiz me and explain my mistakes", "Make a revision plan for me")
    )
    AiMode.TRUTHGUARD -> SpecialistSpec(
        title = "TruthGuard AI",
        eyebrow = "EVIDENCE & CLAIM CHECKING",
        description = "Examine claims, headlines and messages carefully. Ask BQ Sqwad AI to separate evidence, uncertainty and unsupported conclusions.",
        icon = Icons.Default.Security,
        accent = Color(0xFF35C98B),
        capabilities = listOf("Claim analysis", "Evidence-focused reasoning", "Uncertainty awareness", "Source-aware answers"),
        prompts = listOf("Check this claim carefully", "Analyze this headline", "What evidence would verify this?")
    )
    AiMode.STUDIO -> SpecialistSpec(
        title = "Studio",
        eyebrow = "AI CREATION WORKSPACE",
        description = "Plan creative projects, develop concepts, write scripts and work with the media capabilities available through the BQ Sqwad AI backend.",
        icon = Icons.Default.VideoLibrary,
        accent = Color(0xFFE34D9A),
        capabilities = listOf("Creative direction", "Script development", "Media planning", "Project ideation"),
        prompts = listOf("Build a concept for my project", "Write a short production script", "Help me plan this creative project")
    )
    AiMode.LIFEMATTERS -> SpecialistSpec(
        title = "AI Life Mathis",
        eyebrow = "LIFE & DECISION INTELLIGENCE",
        description = "Turn goals, choices and everyday problems into structured plans and practical next steps.",
        icon = Icons.Default.Lightbulb,
        accent = Color(0xFFFF9B45),
        capabilities = listOf("Goal planning", "Decision breakdowns", "Prioritisation", "Action plans"),
        prompts = listOf("Help me plan an important goal", "Break this decision into options", "Turn my priorities into a plan")
    )
    AiMode.FRONTIER -> SpecialistSpec(
        title = "Frontier Lab",
        eyebrow = "ADVANCED AI EXPLORATION",
        description = "Explore advanced reasoning and experimental workflows while keeping the primary BQ Sqwad AI backend in control of the actual response.",
        icon = Icons.Default.Flask,
        accent = Color(0xFF38BDF8),
        capabilities = listOf("Advanced reasoning", "Experiment design", "Complex analysis", "Exploration workflows"),
        prompts = listOf("Explore this problem deeply", "Design an experiment", "Compare several approaches")
    )
    else -> specialistSpec(AiMode.GENERAL)
}

@Composable
fun SpecializedFeatureScreen(
    mode: AiMode,
    model: ChatViewModel,
    onBack: () -> Unit,
    onOpenChat: () -> Unit
) {
    val spec = remember(mode) { specialistSpec(mode) }
    var draft by remember { mutableStateOf("") }

    val background = Brush.verticalGradient(
        listOf(Color(0xFF02050C), Color(0xFF071427), Color(0xFF02050C))
    )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(background)
    ) {
        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .navigationBarsPadding(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 28.dp)
        ) {
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(start = 8.dp, end = 18.dp, top = 10.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(onClick = onBack) {
                        Icon(Icons.Default.ArrowBack, "Back", tint = Color.White)
                    }
                    Column(Modifier.weight(1f)) {
                        Text(spec.title, color = Color.White, fontWeight = FontWeight.Bold, style = MaterialTheme.typography.titleLarge)
                        Text(spec.eyebrow, color = spec.accent, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold)
                    }
                    BqSqwadAppIcon(Modifier.size(38.dp))
                }
            }

            item {
                Spacer(Modifier.height(14.dp))
                Card(
                    modifier = Modifier.padding(horizontal = 18.dp),
                    shape = RoundedCornerShape(28.dp),
                    colors = CardDefaults.cardColors(containerColor = Color.White.copy(alpha = 0.055f))
                ) {
                    Column(Modifier.padding(22.dp)) {
                        Box(
                            modifier = Modifier
                                .size(64.dp)
                                .clip(CircleShape)
                                .background(spec.accent.copy(alpha = 0.14f))
                                .border(1.dp, spec.accent.copy(alpha = 0.35f), CircleShape),
                            contentAlignment = Alignment.Center
                        ) {
                            Icon(spec.icon, null, tint = spec.accent, modifier = Modifier.size(31.dp))
                        }
                        Spacer(Modifier.height(16.dp))
                        Text(spec.title, color = Color.White, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(7.dp))
                        Text(spec.description, color = Color.White.copy(alpha = 0.65f), style = MaterialTheme.typography.bodyMedium)
                        Spacer(Modifier.height(16.dp))
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Default.CheckCircle, null, tint = spec.accent, modifier = Modifier.size(17.dp))
                            Spacer(Modifier.size(7.dp))
                            Text("Connected to the existing BQ Sqwad AI backend", color = Color.White.copy(alpha = 0.58f), style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
            }

            item {
                Text(
                    "What you can do",
                    modifier = Modifier.padding(start = 20.dp, top = 22.dp, bottom = 10.dp),
                    color = Color.White,
                    fontWeight = FontWeight.SemiBold,
                    style = MaterialTheme.typography.titleMedium
                )
            }

            items(spec.capabilities) { capability ->
                Row(
                    modifier = Modifier.padding(horizontal = 20.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(Icons.Default.CheckCircle, null, tint = spec.accent, modifier = Modifier.size(18.dp))
                    Spacer(Modifier.size(10.dp))
                    Text(capability, color = Color.White.copy(alpha = 0.78f), style = MaterialTheme.typography.bodyMedium)
                }
            }

            item {
                Text(
                    "Start with an idea",
                    modifier = Modifier.padding(start = 20.dp, top = 22.dp, bottom = 10.dp),
                    color = Color.White,
                    fontWeight = FontWeight.SemiBold,
                    style = MaterialTheme.typography.titleMedium
                )
            }

            items(spec.prompts) { prompt ->
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 4.dp)
                        .clip(RoundedCornerShape(16.dp))
                        .clickable {
                            draft = prompt
                        },
                    color = Color.White.copy(alpha = 0.045f),
                    shape = RoundedCornerShape(16.dp),
                    border = androidx.compose.foundation.BorderStroke(1.dp, spec.accent.copy(alpha = 0.16f))
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Icon(Icons.Default.AutoAwesome, null, tint = spec.accent, modifier = Modifier.size(18.dp))
                        Spacer(Modifier.size(10.dp))
                        Text(prompt, color = Color.White.copy(alpha = 0.8f), style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }

            item {
                Spacer(Modifier.height(14.dp))
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp),
                    minLines = 3,
                    maxLines = 6,
                    label = { Text("Your request") },
                    placeholder = { Text("Tell BQ Sqwad AI what you want to do…") },
                    shape = RoundedCornerShape(18.dp),
                    trailingIcon = {
                        IconButton(
                            onClick = {
                                if (draft.isNotBlank()) {
                                    model.setMode(mode)
                                    model.startNewChat()
                                    model.send(draft)
                                    draft = ""
                                    onOpenChat()
                                }
                            },
                            enabled = draft.isNotBlank()
                        ) {
                            Icon(Icons.Default.Send, "Send", tint = if (draft.isNotBlank()) spec.accent else Color.White.copy(alpha = 0.3f))
                        }
                    }
                )
            }

            item {
                Spacer(Modifier.height(12.dp))
                Button(
                    onClick = {
                        model.setMode(mode)
                        onOpenChat()
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp),
                    shape = RoundedCornerShape(18.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = spec.accent)
                ) {
                    Icon(Icons.Default.Create, null)
                    Spacer(Modifier.size(8.dp))
                    Text("Open ${spec.title} workspace")
                }
            }

            item {
                Spacer(Modifier.height(10.dp))
                Text(
                    "Your conversations, credits and authentication remain on the existing BQ Sqwad AI architecture. No separate native pricing or AI provider is created here.",
                    modifier = Modifier.padding(horizontal = 22.dp),
                    color = Color.White.copy(alpha = 0.38f),
                    style = MaterialTheme.typography.labelSmall
                )
            }
        }
    }
}
