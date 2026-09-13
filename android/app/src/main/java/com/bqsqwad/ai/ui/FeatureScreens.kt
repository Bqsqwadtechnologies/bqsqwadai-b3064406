package com.bqsqwad.ai.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.BusinessCenter
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Science
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun FeatureScreenShell(
    title: String,
    subtitle: String,
    icon: ImageVector,
    onBack: () -> Unit,
    content: @Composable () -> Unit,
) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Surface(
                            modifier = Modifier.size(40.dp),
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.primary,
                                )
                            }
                        }

                        Spacer(Modifier.width(12.dp))

                        Column {
                            Text(
                                text = title,
                                fontWeight = FontWeight.Bold,
                                fontSize = 18.sp,
                            )

                            Text(
                                text = subtitle,
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            Icons.Filled.ArrowBack,
                            contentDescription = "Back",
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                ),
            )
        },
    ) { padding ->
        contentWithPadding(content, padding)
    }
}

@Composable
private fun contentWithPadding(
    content: @Composable () -> Unit,
    padding: PaddingValues,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .padding(padding),
    ) {
        content()
    }
}

@Composable
fun BusinessScreen(
    onBack: () -> Unit,
) {
    FeatureScreenShell(
        title = "AI Business",
        subtitle = "Your intelligent business workspace",
        icon = Icons.Filled.BusinessCenter,
        onBack = onBack,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                FeatureHero(
                    title = "Build your AI business assistant",
                    description = "Configure how BQ Sqwad AI understands your business and helps you handle customer communication.",
                    icon = Icons.Filled.BusinessCenter,
                )
            }

            item {
                BusinessActionCard(
                    title = "Business profile",
                    description = "Set your business name, description, industry and operating information.",
                )
            }

            item {
                BusinessActionCard(
                    title = "AI instructions",
                    description = "Define how your business assistant should communicate with customers.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Customer support",
                    description = "Prepare the AI to answer common customer questions and support requests.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Connected channels",
                    description = "Manage supported communication channels and integrations.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Knowledge",
                    description = "Add business information the AI can use when responding to customers.",
                )
            }
        }
    }
}

@Composable
fun LearningScreen(
    onBack: () -> Unit,
) {
    FeatureScreenShell(
        title = "AI Learning",
        subtitle = "Learn with your personal AI tutor",
        icon = Icons.Filled.School,
        onBack = onBack,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                FeatureHero(
                    title = "Your learning workspace",
                    description = "Choose subjects, study topics and build a learning experience around your goals.",
                    icon = Icons.Filled.School,
                )
            }

            item {
                BusinessActionCard(
                    title = "Choose a subject",
                    description = "Organize your learning by subject and topic.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Learning materials",
                    description = "Work with notes, documents and other study materials.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Practice",
                    description = "Use AI-generated explanations, questions and practice sessions.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Progress",
                    description = "Keep track of what you have learned and what needs more practice.",
                )
            }
        }
    }
}

@Composable
fun CompanionScreen(
    onBack: () -> Unit,
) {
    FeatureScreenShell(
        title = "AI Companions",
        subtitle = "Personal AI experiences",
        icon = Icons.Filled.Favorite,
        onBack = onBack,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                FeatureHero(
                    title = "Choose your AI companion",
                    description = "Explore dedicated AI personalities and experiences.",
                    icon = Icons.Filled.Favorite,
                )
            }

            item {
                BusinessActionCard(
                    title = "Companion settings",
                    description = "Configure your preferred companion experience.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Conversation preferences",
                    description = "Control how your companion interacts with you.",
                )
            }
        }
    }
}

@Composable
fun LifeMattersScreen(
    onBack: () -> Unit,
) {
    FeatureScreenShell(
        title = "AI Life Mathis",
        subtitle = "Strategic life intelligence",
        icon = Icons.Filled.Explore,
        onBack = onBack,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                FeatureHero(
                    title = "Think through important decisions",
                    description = "A dedicated space for planning, reasoning and personal decision support.",
                    icon = Icons.Filled.Explore,
                )
            }

            item {
                BusinessActionCard(
                    title = "Start a life plan",
                    description = "Break a goal into practical steps and decisions.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Decision workspace",
                    description = "Compare options and reason through difficult choices.",
                )
            }
        }
    }
}

@Composable
fun TruthGuardScreen(
    onBack: () -> Unit,
) {
    FeatureScreenShell(
        title = "TruthGuard AI",
        subtitle = "Verify information",
        icon = Icons.Filled.VerifiedUser,
        onBack = onBack,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                FeatureHero(
                    title = "Check a claim",
                    description = "Analyze information and identify claims that need verification.",
                    icon = Icons.Filled.VerifiedUser,
                )
            }

            item {
                BusinessActionCard(
                    title = "Claim verification",
                    description = "Enter information you want the system to examine.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Verification history",
                    description = "Review previous verification sessions.",
                )
            }
        }
    }
}

@Composable
fun FrontierScreen(
    onBack: () -> Unit,
) {
    FeatureScreenShell(
        title = "Frontier Lab",
        subtitle = "Advanced reasoning workspace",
        icon = Icons.Filled.Science,
        onBack = onBack,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                FeatureHero(
                    title = "Explore harder problems",
                    description = "A dedicated workspace for deeper reasoning and advanced tasks.",
                    icon = Icons.Filled.Science,
                )
            }

            item {
                BusinessActionCard(
                    title = "New research task",
                    description = "Start a structured advanced reasoning session.",
                )
            }

            item {
                BusinessActionCard(
                    title = "Saved work",
                    description = "Return to previous Frontier Lab sessions.",
                )
            }
        }
    }
}

@Composable
fun StudioScreen(
    onBack: () -> Unit,
) {
    FeatureScreenShell(
        title = "Studio",
        subtitle = "Create images, videos and visual content",
        icon = Icons.Filled.VideoLibrary,
        onBack = onBack,
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                FeatureHero(
                    title = "BQ Sqwad Studio",
                    description = "Your dedicated creative workspace for AI-generated visual content.",
                    icon = Icons.Filled.VideoLibrary,
                )
            }

            item {
                StudioActionCard(
                    title = "Create video",
                    description = "Start a new AI video creation project.",
                )
            }

            item {
                StudioActionCard(
                    title = "Create image",
                    description = "Create AI-generated visual content.",
                )
            }

            item {
                StudioActionCard(
                    title = "My creations",
                    description = "View your generated images and videos.",
                )
            }

            item {
                StudioActionCard(
                    title = "Projects",
                    description = "Continue working on saved creative projects.",
                )
            }
        }
    }
}

@Composable
private fun FeatureHero(
    title: String,
    description: String,
    icon: ImageVector,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(24.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.10f),
        ),
    ) {
        Column(
            modifier = Modifier.padding(22.dp),
        ) {
            Surface(
                modifier = Modifier.size(48.dp),
                shape = RoundedCornerShape(15.dp),
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.16f),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        icon,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                    )
                }
            }

            Spacer(Modifier.height(16.dp))

            Text(
                title,
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
            )

            Spacer(Modifier.height(8.dp))

            Text(
                description,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                lineHeight = 21.sp,
            )
        }
    }
}

@Composable
private fun BusinessActionCard(
    title: String,
    description: String,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
        ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Surface(
                modifier = Modifier.size(42.dp),
                shape = RoundedCornerShape(13.dp),
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        Icons.Filled.CheckCircle,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                    )
                }
            }

            Spacer(Modifier.width(14.dp))

            Column(Modifier.weight(1f)) {
                Text(title, fontWeight = FontWeight.Bold)
                Spacer(Modifier.height(4.dp))
                Text(
                    description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            Icon(
                Icons.Filled.Add,
                contentDescription = null,
                tint = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun StudioActionCard(
    title: String,
    description: String,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f),
        ),
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Icon(
                    Icons.Filled.VideoLibrary,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                )

                Spacer(Modifier.width(12.dp))

                Text(
                    title,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
            }

            Spacer(Modifier.height(8.dp))

            Text(
                description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            Spacer(Modifier.height(14.dp))

            Button(
                onClick = { },
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
            ) {
                Text("Open")
            }
        }
    }
}
