package com.bqsqwad.ai.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.bqsqwad.ai.Account
import com.bqsqwad.ai.Backend

/**
 * Home. The first thing the user sees after signing in: their credit balance and
 * a way into everything the app does. Nothing here opens a browser.
 */
@Composable
fun HomeScreen(
    onOpenChat: () -> Unit,
    onNewChat: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenVoice: () -> Unit,
    onOpenCamera: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    var account by remember { mutableStateOf<Account?>(null) }
    LaunchedEffect(Unit) { account = runCatching { Backend.account() }.getOrNull() }

    Scaffold(containerColor = MaterialTheme.colorScheme.background) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(20.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Text(
                "BQ Sqwad AI",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                account?.name?.takeIf { it.isNotBlank() }?.let { "Welcome back, $it." }
                    ?: "Welcome back.",
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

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
                        "Plan: ${account?.plan ?: "free"}",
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
            HomeTile(Icons.Filled.Mic, "Voice", "Speak, and hear the answer back", onOpenVoice)
            HomeTile(Icons.Filled.CameraAlt, "Live camera", "Show something and ask about it", onOpenCamera)
            HomeTile(Icons.Filled.Person, "Profile and settings", "Account, credits and sign out", onOpenSettings)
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
