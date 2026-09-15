package com.bqsqwad.ai.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Star
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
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
        modifier = Modifier.fillMaxSize().padding(20.dp)
    ) {
        Spacer(modifier = Modifier.height(28.dp))

        Text(text = "BQ Sqwad AI", style = MaterialTheme.typography.headlineLarge)
        Spacer(modifier = Modifier.height(6.dp))
        Text(text = "The AI That Grows With You", style = MaterialTheme.typography.bodyLarge)

        Spacer(modifier = Modifier.height(30.dp))

        Button(onClick = onOpenChat, modifier = Modifier.fillMaxWidth()) {
            Text("Start Chat")
        }

        Spacer(modifier = Modifier.height(12.dp))

        OutlinedButton(onClick = { showFeatures = true }, modifier = Modifier.fillMaxWidth()) {
            Text("✦ Explore AI Features")
        }

        Spacer(modifier = Modifier.height(10.dp))

        OutlinedButton(onClick = onOpenCharacters, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Default.Star, contentDescription = null)
            Spacer(modifier = Modifier.size(6.dp))
            Text("Landly City Characters")
        }

        Spacer(modifier = Modifier.height(22.dp))

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HomeAction(Modifier.weight(1f), { Icon(Icons.Default.History, null) }, "History", onOpenHistory)
            HomeAction(Modifier.weight(1f), { Icon(Icons.Default.Mic, null) }, "Voice", onOpenVoice)
        }

        Spacer(modifier = Modifier.height(10.dp))

        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            HomeAction(Modifier.weight(1f), { Icon(Icons.Default.CameraAlt, null) }, "Camera", onOpenCamera)
            HomeAction(Modifier.weight(1f), { Icon(Icons.Default.Settings, null) }, "Settings", onOpenSettings)
        }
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
    OutlinedButton(onClick = onClick, modifier = modifier) {
        icon()
        Spacer(modifier = Modifier.size(4.dp))
        Text(text)
    }
}
