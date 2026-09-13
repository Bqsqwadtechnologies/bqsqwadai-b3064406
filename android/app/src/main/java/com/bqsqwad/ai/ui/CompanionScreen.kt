package com.bqsqwad.ai.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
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
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ChevronRight
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.animation.animateColorAsState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.AiMode

data class BqCompanion(
    val id: String,
    val name: String,
    val description: String,
    val role: String,
    val color: Color,
    val iconType: CompanionIconType
)

enum class CompanionIconType {
    AI,
    PERSON,
    CHAT
}

object BqCompanions {

    val all = listOf(
        BqCompanion(
            id = "general_companion",
            name = "BQ Companion",
            description = "A versatile AI companion for everyday conversations, ideas and questions.",
            role = "Everyday AI",
            color = Color(0xFF287CF7),
            iconType = CompanionIconType.AI
        ),
        BqCompanion(
            id = "study_companion",
            name = "Study Companion",
            description = "Helps you understand lessons, organize revision and work through difficult topics.",
            role = "Learning",
            color = Color(0xFF7C5CFC),
            iconType = CompanionIconType.AI
        ),
        BqCompanion(
            id = "creative_companion",
            name = "Creative Companion",
            description = "Helps develop stories, ideas, concepts, scripts and creative projects.",
            role = "Creative",
            color = Color(0xFFE34D9A),
            iconType = CompanionIconType.AI
        ),
        BqCompanion(
            id = "business_companion",
            name = "Business Companion",
            description = "Helps explore business ideas, plans, strategies and practical decisions.",
            role = "Business",
            color = Color(0xFF18A979),
            iconType = CompanionIconType.AI
        ),
        BqCompanion(
            id = "planning_companion",
            name = "Life Companion",
            description = "Helps organize goals, plans, decisions and everyday tasks.",
            role = "Life & Planning",
            color = Color(0xFFFF8A3D),
            iconType = CompanionIconType.PERSON
        )
    )

    fun byId(id: String): BqCompanion {
        return all.firstOrNull { it.id == id } ?: all.first()
    }
}

@Composable
fun CompanionScreen(
    onBack: () -> Unit,
    onOpenChat: (BqCompanion) -> Unit
) {
    var selected by remember {
        mutableStateOf(BqCompanions.all.first())
    }

    val background =
        Brush.verticalGradient(
            listOf(
                Color(0xFF030611),
                Color(0xFF071225),
                Color(0xFF030611)
            )
        )

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(background)
    ) {

        Column(
            modifier = Modifier
                .fillMaxSize()
                .navigationBarsPadding()
        ) {

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = 8.dp,
                        end = 18.dp,
                        top = 12.dp,
                        bottom = 8.dp
                    ),
                verticalAlignment = Alignment.CenterVertically
            ) {

                IconButton(
                    onClick = onBack
                ) {
                    Icon(
                        imageVector = Icons.Default.ArrowBack,
                        contentDescription = "Back",
                        tint = Color.White
                    )
                }

                Column(
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        text = "AI Companions",
                        color = Color.White,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold
                    )

                    Text(
                        text = "Choose an AI built for the way you want to work.",
                        color = Color.White.copy(alpha = 0.55f),
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                BqSqwadAppIcon(
                    modifier = Modifier.size(38.dp)
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(horizontal = 20.dp)
            ) {

                Spacer(
                    modifier = Modifier.size(16.dp)
                )

                CompanionHero(
                    selected = selected
                )

                Spacer(
                    modifier = Modifier.size(18.dp)
                )

                Text(
                    text = "Choose a companion",
                    color = Color.White,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold
                )

                Spacer(
                    modifier = Modifier.size(10.dp)
                )

                LazyColumn(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(
                        items = BqCompanions.all,
                        key = { it.id }
                    ) { companion ->

                        CompanionCard(
                            companion = companion,
                            selected = companion.id == selected.id,
                            onClick = {
                                selected = companion
                            }
                        )
                    }
                }

                Spacer(
                    modifier = Modifier.size(12.dp)
                )

                Button(
                    onClick = {
                        onOpenChat(selected)
                    },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 8.dp),
                    shape = RoundedCornerShape(18.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF287CF7)
                    )
                ) {
                    Icon(
                        imageVector = Icons.Default.Chat,
                        contentDescription = null
                    )

                    Spacer(
                        modifier = Modifier.size(8.dp)
                    )

                    Text(
                        text = "Start with ${selected.name}"
                    )
                }
            }
        }
    }
}

@Composable
private fun CompanionHero(
    selected: BqCompanion
) {
    val infinite =
        rememberInfiniteTransition(
            label = "companion_hero"
        )

    val scale by infinite.animateFloat(
        initialValue = 0.97f,
        targetValue = 1.03f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                1800,
                easing = FastOutSlowInEasing
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "hero_scale"
    )

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(26.dp),
        colors = CardDefaults.cardColors(
            containerColor = Color.White.copy(alpha = 0.055f)
        )
    ) {
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .padding(20.dp)
        ) {

            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {

                Box(
                    modifier = Modifier
                        .size(82.dp)
                        .scale(scale)
                        .background(
                            Brush.radialGradient(
                                listOf(
                                    selected.color.copy(alpha = 0.85f),
                                    selected.color.copy(alpha = 0.22f),
                                    Color.Transparent
                                )
                            ),
                            CircleShape
                        ),
                    contentAlignment = Alignment.Center
                ) {

                    Icon(
                        imageVector =
                            when (selected.iconType) {
                                CompanionIconType.AI ->
                                    Icons.Default.AutoAwesome

                                CompanionIconType.PERSON ->
                                    Icons.Default.Person

                                CompanionIconType.CHAT ->
                                    Icons.Default.Chat
                            },
                        contentDescription = null,
                        tint = Color.White,
                        modifier = Modifier.size(34.dp)
                    )
                }

                Spacer(
                    modifier = Modifier.size(16.dp)
                )

                Column(
                    modifier = Modifier.weight(1f)
                ) {

                    Text(
                        text = selected.name,
                        color = Color.White,
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold
                    )

                    Text(
                        text = selected.role,
                        color = selected.color,
                        style = MaterialTheme.typography.labelMedium
                    )

                    Spacer(
                        modifier = Modifier.size(5.dp)
                    )

                    Text(
                        text = selected.description,
                        color = Color.White.copy(alpha = 0.62f),
                        style = MaterialTheme.typography.bodySmall
                    )
                }
            }
        }
    }
}

@Composable
private fun CompanionCard(
    companion: BqCompanion,
    selected: Boolean,
    onClick: () -> Unit
) {
    val borderAlpha by animateColorAsState(
        targetValue =
            if (selected) 0.8f else 0f,
        label = "companion_border"
    )

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(
            containerColor =
                if (selected) {
                    companion.color.copy(alpha = 0.12f)
                } else {
                    Color.White.copy(alpha = 0.045f)
                }
        ),
        border =
            androidx.compose.foundation.BorderStroke(
                width = 1.dp,
                color = companion.color.copy(
                    alpha = borderAlpha
                )
            )
    ) {

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(15.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {

            Box(
                modifier = Modifier
                    .size(50.dp)
                    .background(
                        companion.color.copy(alpha = 0.16f),
                        CircleShape
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector =
                        when (companion.iconType) {
                            CompanionIconType.AI ->
                                Icons.Default.AutoAwesome

                            CompanionIconType.PERSON ->
                                Icons.Default.Person

                            CompanionIconType.CHAT ->
                                Icons.Default.Chat
                        },
                    contentDescription = null,
                    tint = companion.color,
                    modifier = Modifier.size(23.dp)
                )
            }

            Spacer(
                modifier = Modifier.size(13.dp)
            )

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = companion.name,
                    color = Color.White,
                    fontWeight = FontWeight.SemiBold,
                    style = MaterialTheme.typography.bodyLarge
                )

                Text(
                    text = companion.role,
                    color = Color.White.copy(alpha = 0.48f),
                    style = MaterialTheme.typography.labelSmall
                )
            }

            AnimatedVisibility(
                visible = selected
            ) {
                Icon(
                    imageVector = Icons.Default.Check,
                    contentDescription = "Selected",
                    tint = companion.color,
                    modifier = Modifier.size(22.dp)
                )
            }

            if (!selected) {
                Icon(
                    imageVector = Icons.Default.ChevronRight,
                    contentDescription = null,
                    tint = Color.White.copy(alpha = 0.35f)
                )
            }
        }
    }
}
