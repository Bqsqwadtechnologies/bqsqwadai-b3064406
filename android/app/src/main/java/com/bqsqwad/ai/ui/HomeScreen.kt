package com.bqsqwad.ai.ui

import androidx.compose.foundation.background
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.unit.sp
import com.bqsqwad.ai.AiFeature
import com.bqsqwad.ai.AiMode

@Composable
fun HomeScreen(
    onOpenChat: () -> Unit,
    onOpenHistory: () -> Unit,
    onOpenVoice: () -> Unit,
    onOpenCamera: () -> Unit,
    onOpenSettings: () -> Unit,
    onOpenCharacters: () -> Unit,
    onSelectFeature: (AiFeature) -> Unit
) {
    var showFeatures by remember { mutableStateOf(false) }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF030712))
            .verticalScroll(rememberScrollState())
            .navigationBarsPadding()
            .padding(horizontal = 18.dp, vertical = 16.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            BqSqwadAppIcon(modifier = Modifier.size(46.dp))
            Column(modifier = Modifier.weight(1f)) {
                Text("BQ Sqwad AI", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 20.sp)
                Text("The AI That Grows With You", color = Color(0xFF91A4B8), style = MaterialTheme.typography.bodySmall)
            }
            OutlinedButton(onClick = onOpenSettings, modifier = Modifier.size(48.dp), contentPadding = androidx.compose.foundation.layout.PaddingValues(0.dp)) {
                Icon(Icons.Default.Settings, contentDescription = "Settings")
            }
        }

        Spacer(Modifier.height(22.dp))

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(28.dp),
            colors = CardDefaults.cardColors(containerColor = Color.Transparent)
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .background(
                        Brush.linearGradient(
                            listOf(Color(0xFF0A274A), Color(0xFF071321), Color(0xFF0B1524))
                        )
                    )
                    .padding(22.dp)
            ) {
                Column {
                    Text("YOUR AI WORKSPACE", color = Color(0xFF61B8FF), style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(7.dp))
                    Text("What are we building today?", color = Color.White, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(7.dp))
                    Text("Chat, learn, create, explore and switch between BQ Sqwad AI tools from one place.", color = Color(0xFFB7C7D9), style = MaterialTheme.typography.bodyMedium)
                    Spacer(Modifier.height(18.dp))
                    Button(
                        onClick = onOpenChat,
                        modifier = Modifier.fillMaxWidth().height(52.dp),
                        shape = RoundedCornerShape(16.dp),
                        colors = ButtonDefaults.buttonColors(containerColor = Color(0xFF1976D2))
                    ) {
                        Text("Start a new chat", fontWeight = FontWeight.Bold)
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        OutlinedButton(
            onClick = { showFeatures = true },
            modifier = Modifier.fillMaxWidth().height(52.dp),
            shape = RoundedCornerShape(16.dp)
        ) {
            Text("✦  Explore all AI features", fontWeight = FontWeight.SemiBold)
        }

        Spacer(Modifier.height(16.dp))

        Text("Quick access", color = Color.White, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
        Spacer(Modifier.height(9.dp))

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(9.dp)) {
            HomeAction(Modifier.weight(1f), { Icon(Icons.Default.History, null) }, "History", onOpenHistory)
            HomeAction(Modifier.weight(1f), { Icon(Icons.Default.Mic, null) }, "Voice", onOpenVoice)
            HomeAction(Modifier.weight(1f), { Icon(Icons.Default.CameraAlt, null) }, "Camera", onOpenCamera)
        }

        Spacer(Modifier.height(18.dp))

        Card(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            colors = CardDefaults.cardColors(containerColor = Color(0xFF081321))
        ) {
            Column(modifier = Modifier.padding(18.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(
                        modifier = Modifier.size(42.dp).clip(RoundedCornerShape(14.dp)).background(Color(0xFF3B1D57)),
                        contentAlignment = Alignment.Center
                    ) { Icon(Icons.Default.Star, null, tint = Color(0xFFE8A7FF)) }
                    Spacer(Modifier.size(12.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Text("Landly City", color = Color.White, fontWeight = FontWeight.Bold)
                        Text("Meet the BQ Sqwad hero roster", color = Color(0xFF91A4B8), style = MaterialTheme.typography.bodySmall)
                    }
                    OutlinedButton(onClick = onOpenCharacters) { Text("Explore") }
                }
            }
        }

        Spacer(Modifier.height(24.dp))
    }

    if (showFeatures) {
        FeatureHubSheet(
            activeMode = AiMode.GENERAL,
            onDismiss = { showFeatures = false },
            onSelectFeature = { feature ->
                showFeatures = false
                onSelectFeature(feature)
            }
        )
    }
}

@Composable
private fun HomeAction(
    modifier: Modifier,
    icon: @Composable () -> Unit,
    text: String,
    onClick: () -> Unit
) {
    OutlinedButton(
        onClick = onClick,
        modifier = modifier.height(64.dp),
        shape = RoundedCornerShape(16.dp),
        contentPadding = androidx.compose.foundation.layout.PaddingValues(horizontal = 6.dp)
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            icon()
            Spacer(Modifier.height(3.dp))
            Text(text, style = MaterialTheme.typography.labelSmall)
        }
    }
}
