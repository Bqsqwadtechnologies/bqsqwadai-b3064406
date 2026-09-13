package com.bqsqwad.ai.ui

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
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.BusinessCenter
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Science
import androidx.compose.material.icons.filled.School
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.VerifiedUser
import androidx.compose.material.icons.filled.VideoLibrary
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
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
    content: @Composable (PaddingValues) -> Unit,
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
                                title,
                                fontWeight = FontWeight.Bold,
                                fontSize = 18.sp,
                            )

                            Text(
                                subtitle,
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
        content(padding)
    }
}

@Composable
fun BusinessScreen(
    onBack: () -> Unit,
) {
    var prompt by remember { mutableStateOf("") }

    FeatureScreenShell(
        title = "AI Business",
        subtitle = "Your intelligent business workspace",
        icon = Icons.Filled.BusinessCenter,
        onBack = onBack,
    ) { padding ->

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                WorkspaceHero(
                    title = "Build with AI",
                    description = "Plan your business, create customer responses, write marketing content and solve business problems with BQ Sqwad AI.",
                    icon = Icons.Filled.BusinessCenter,
                )
            }

            item {
                WorkspaceInput(
                    value = prompt,
                    onValueChange = { prompt = it },
                    placeholder = "What do you need help with?",
                    buttonText = "Ask Business AI",
                    icon = Icons.Filled.Send,
                    onClick = {
                        // Connected to the real Business backend in the next integration pass.
                    },
                )
            }

            item {
                Text(
                    "Business tools",
                    fontWeight = FontWeight.Bold,
                    fontSize = 17.sp,
                )
            }

            items(
                listOf(
                    "Business strategy" to "Develop plans, ideas and growth strategies.",
                    "Customer support" to "Create professional customer replies and support workflows.",
                    "Marketing" to "Create campaigns, product descriptions and promotional content.",
                    "Business knowledge" to "Organize information your AI business assistant can use.",
                    "Communication" to "Prepare professional emails, messages and announcements.",
                )
            ) { (title, description) ->
                ActionCard(
                    title = title,
                    description = description,
                    icon = Icons.Filled.AutoAwesome,
                )
            }
        }
    }
}

@Composable
fun LearningScreen(
    onBack: () -> Unit,
) {
    var prompt by remember { mutableStateOf("") }

    FeatureScreenShell(
        title = "AI Learning",
        subtitle = "Your personal AI tutor",
        icon = Icons.Filled.School,
        onBack = onBack,
    ) { padding ->

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                WorkspaceHero(
                    title = "Learn anything",
                    description = "Understand difficult topics, study lessons, practice questions and build your knowledge step by step.",
                    icon = Icons.Filled.School,
                )
            }

            item {
                WorkspaceInput(
                    value = prompt,
                    onValueChange = { prompt = it },
                    placeholder = "What do you want to learn?",
                    buttonText = "Start Learning",
                    icon = Icons.Filled.School,
                    onClick = {
                        // Connected to the real Learning backend in the next integration pass.
                    },
                )
            }

            item {
                Text(
                    "Learning tools",
                    fontWeight = FontWeight.Bold,
                    fontSize = 17.sp,
                )
            }

            items(
                listOf(
                    "Explain a topic" to "Get clear explanations at the level you need.",
                    "Practice questions" to "Test your understanding with generated practice.",
                    "Study materials" to "Work with your notes and learning materials.",
                    "Study plan" to "Create a structured plan around your learning goals.",
                    "Progress" to "Keep track of your learning journey.",
                )
            ) { (title, description) ->
                ActionCard(
                    title = title,
                    description = description,
                    icon = Icons.Filled.CheckCircle,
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
    ) { padding ->

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                WorkspaceHero(
                    title = "Your AI companion",
                    description = "Choose and personalize an AI experience designed around the way you want to interact.",
                    icon = Icons.Filled.Favorite,
                )
            }

            items(
                listOf(
                    "Companion personality" to "Customize the personality and communication style.",
                    "Conversation preferences" to "Choose how your companion communicates with you.",
                    "Memory" to "Manage information your companion is allowed to remember.",
                    "Companion settings" to "Manage your personal AI experience.",
                )
            ) { (title, description) ->
                ActionCard(
                    title = title,
                    description = description,
                    icon = Icons.Filled.Favorite,
                )
            }
        }
    }
}

@Composable
fun LifeMattersScreen(
    onBack: () -> Unit,
) {
    var prompt by remember { mutableStateOf("") }

    FeatureScreenShell(
        title = "AI Life Mathis",
        subtitle = "Strategic life intelligence",
        icon = Icons.Filled.Explore,
        onBack = onBack,
    ) { padding ->

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                WorkspaceHero(
                    title = "Think. Plan. Decide.",
                    description = "Use AI to organize goals, compare options and think through important decisions.",
                    icon = Icons.Filled.Explore,
                )
            }

            item {
                WorkspaceInput(
                    value = prompt,
                    onValueChange = { prompt = it },
                    placeholder = "What are you thinking about?",
                    buttonText = "Think With AI",
                    icon = Icons.Filled.Explore,
                    onClick = {
                        // Connected to Life Mathis backend in the integration pass.
                    },
                )
            }

            items(
                listOf(
                    "Goal planning" to "Turn an important goal into practical steps.",
                    "Decision workspace" to "Compare choices and organize your thinking.",
                    "Life planning" to "Build structured plans for major goals.",
                    "Reflection" to "Organize thoughts and identify useful next steps.",
                )
            ) { (title, description) ->
                ActionCard(
                    title = title,
                    description = description,
                    icon = Icons.Filled.Explore,
                )
            }
        }
    }
}

@Composable
fun TruthGuardScreen(
    onBack: () -> Unit,
) {
    var claim by remember { mutableStateOf("") }

    FeatureScreenShell(
        title = "TruthGuard AI",
        subtitle = "Verify information",
        icon = Icons.Filled.VerifiedUser,
        onBack = onBack,
    ) { padding ->

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                WorkspaceHero(
                    title = "Check information",
                    description = "Examine claims, identify information that needs verification and organize evidence.",
                    icon = Icons.Filled.VerifiedUser,
                )
            }

            item {
                WorkspaceInput(
                    value = claim,
                    onValueChange = { claim = it },
                    placeholder = "Enter a claim to examine",
                    buttonText = "Check Claim",
                    icon = Icons.Filled.VerifiedUser,
                    onClick = {
                        // Connected to TruthGuard backend in the integration pass.
                    },
                )
            }

            items(
                listOf(
                    "Claim verification" to "Analyze a statement that you want to investigate.",
                    "Source checking" to "Review information and supporting sources.",
                    "Verification history" to "Review previous verification sessions.",
                )
            ) { (title, description) ->
                ActionCard(
                    title = title,
                    description = description,
                    icon = Icons.Filled.VerifiedUser,
                )
            }
        }
    }
}

@Composable
fun FrontierScreen(
    onBack: () -> Unit,
) {
    var prompt by remember { mutableStateOf("") }

    FeatureScreenShell(
        title = "Frontier Lab",
        subtitle = "Advanced AI workspace",
        icon = Icons.Filled.Science,
        onBack = onBack,
    ) { padding ->

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                WorkspaceHero(
                    title = "Explore harder problems",
                    description = "A dedicated workspace for advanced reasoning, research and experimental AI tasks.",
                    icon = Icons.Filled.Science,
                )
            }

            item {
                WorkspaceInput(
                    value = prompt,
                    onValueChange = { prompt = it },
                    placeholder = "Describe the problem",
                    buttonText = "Start Research",
                    icon = Icons.Filled.Science,
                    onClick = {
                        // Connected to Frontier backend in the integration pass.
                    },
                )
            }

            items(
                listOf(
                    "Advanced reasoning" to "Work through complex problems step by step.",
                    "Research task" to "Create a structured research workspace.",
                    "Saved work" to "Return to previous Frontier sessions.",
                )
            ) { (title, description) ->
                ActionCard(
                    title = title,
                    description = description,
                    icon = Icons.Filled.Science,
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
    ) { padding ->

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(18.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item {
                WorkspaceHero(
                    title = "BQ Sqwad Studio",
                    description = "Create and manage AI-generated visual content from one professional creative workspace.",
                    icon = Icons.Filled.VideoLibrary,
                )
            }

            item {
                ActionCard(
                    title = "Create video",
                    description = "Generate a new AI video project.",
                    icon = Icons.Filled.VideoLibrary,
                )
            }

            item {
                ActionCard(
                    title = "Create image",
                    description = "Create AI-generated visual content.",
                    icon = Icons.Filled.Image,
                )
            }

            item {
                ActionCard(
                    title = "My creations",
                    description = "View your generated images and videos.",
                    icon = Icons.Filled.VideoLibrary,
                )
            }

            item {
                ActionCard(
                    title = "Projects",
                    description = "Continue working on saved creative projects.",
                    icon = Icons.Filled.Science,
                )
            }
        }
    }
}

@Composable
private fun WorkspaceHero(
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
        Column(Modifier.padding(22.dp)) {
            Surface(
                modifier = Modifier.size(50.dp),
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
private fun WorkspaceInput(
    value: String,
    onValueChange: (String) -> Unit,
    placeholder: String,
    buttonText: String,
    icon: ImageVector,
    onClick: () -> Unit,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface,
        ),
    ) {
        Column(Modifier.padding(16.dp)) {
            OutlinedTextField(
                value = value,
                onValueChange = onValueChange,
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text(placeholder) },
                minLines = 3,
                maxLines = 6,
                shape = RoundedCornerShape(16.dp),
            )

            Spacer(Modifier.height(12.dp))

            Button(
                onClick = onClick,
                enabled = value.isNotBlank(),
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(14.dp),
            ) {
                Icon(icon, contentDescription = null)
                Spacer(Modifier.width(8.dp))
                Text(buttonText)
            }
        }
    }
}

@Composable
private fun ActionCard(
    title: String,
    description: String,
    icon: ImageVector,
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.42f),
        ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(18.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Surface(
                modifier = Modifier.size(44.dp),
                shape = RoundedCornerShape(13.dp),
                color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        icon,
                        contentDescription = null,
                        tint = MaterialTheme.colorScheme.primary,
                    )
                }
            }

            Spacer(Modifier.width(14.dp))

            Column(Modifier.weight(1f)) {
                Text(
                    title,
                    fontWeight = FontWeight.Bold,
                )

                Spacer(Modifier.height(4.dp))

                Text(
                    description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}
