package com.bqsqwad.ai.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Chat
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.Account
import com.bqsqwad.ai.AiFeature
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.Backend
import com.bqsqwad.ai.R

/**
 * Home. The first thing the user sees after signing in: BQ Sqwad AI branding,
 * their live credit balance, the feature hub behind "+", and a way into
 * everything the app does. Nothing here opens a browser.
 */
@Composable
fun HomeScreen(
    activeMode: AiMode,
    onOpenChat: () -> Unit,
    onNewChat: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenVoice: () -> Unit,
    onOpenCamera: () -> Unit,
    onOpenSettings: () -> Unit,
    onSelectFeature: (AiFeature) -> Unit,
) {
    var account by remember { mutableStateOf<Account?>(null) }
    var hubOpen by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { account = runCatching { Backend.account() }.getOrNull() }

    if (hubOpen) {
        FeatureHubSheet(
            activeMode = activeMode,
            onDismiss = { hubOpen = false },
            onSelect = { feature ->
                hubOpen = false
                onSelectFeature(feature)
            },
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = { hubOpen = true },
                icon = { Icon(Icons.Filled.Add, contentDescription = null) },
                text = { Text("AI features") },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Image(
                    painter = painterResource(R.drawable.bq_logo),
                    contentDescription = "BQ Sqwad AI",
                    modifier = Modifier.size(44.dp),
                )
                Spacer(Modifier.width(12.dp))
                Column {
                    Text(
                        "BQ Sqwad AI",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        account?.name?.takeIf { it.isNotBlank() }?.let { "Welcome back, $it." }
                            ?: "Welcome back.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }

            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(18.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text("Credits", color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(
                        account?.credits?.toString() ?: "—",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        "Plan: ${account?.plan ?: "free"} · Active feature: ${activeMode.label}",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }

            Button(onClick = onNewChat, modifier = Modifier.fillMaxWidth().height(52.dp)) {
                Text("Start a new chat", fontWeight = FontWeight.SemiBold)
            }

            HomeTile(Icons.Filled.Chat, "Continue chatting", "Pick up where you left off", onOpenChat)
            HomeTile(Icons.Filled.History, "Conversations", "Everything you have asked before", onOpenHistory)
            HomeTile(Icons.Filled.Mic, "AI Live Voice", "Speak, and hear the answer back", onOpenVoice)
            HomeTile(Icons.Filled.CameraAlt, "AI Live Camera", "Show something and ask about it", onOpenCamera)
            HomeTile(Icons.Filled.Person, "Profile and settings", "Account, credits and sign out", onOpenSettings)
            Spacer(Modifier.height(72.dp))
        }
    }
}

@Composable
private fun HomeTile(icon: ImageVector, title: String, subtitle: String, onClick: () -> Unit) {
    Card(
        onClick = onClick,
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Row(
            Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Icon(icon, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
            Column {
                Text(title, fontWeight = FontWeight.SemiBold)
                Text(
                    subtitle,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
    }
}
