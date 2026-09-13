package com.bqsqwad.ai.ui

import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.Button
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.bqsqwad.ai.AiFeature
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.Features
import com.bqsqwad.ai.R

@Composable
fun ChatScreen(
    model: ChatViewModel,
    onOpenHistory: () -> Unit,
    onOpenVoice: () -> Unit,
    onOpenCamera: () -> Unit,
    onOpenSettings: () -> Unit,
    onSelectFeature: (AiFeature) -> Unit
) {
    var text by remember { mutableStateOf("") }
    var showFeatures by remember { mutableStateOf(false) }
    var showMenu by remember { mutableStateOf(false) }

    val messages = model.messages
    val listState = rememberLazyListState()

    val imagePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult

        val context = LocalContext.current

        runCatching {
            val bytes = context.contentResolver
                .openInputStream(uri)
                ?.use { it.readBytes() }
                ?: return@runCatching

            if (bytes.size > 6 * 1024 * 1024) return@runCatching

            val encoded = Base64.encodeToString(bytes, Base64.NO_WRAP)
            val mime = context.contentResolver.getType(uri) ?: "image/jpeg"

            model.send(
                text = text,
                imageDataUrl = "data:$mime;base64,$encoded"
            )

            text = ""
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.lastIndex)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .imePadding()
    ) {

        Column(
            modifier = Modifier.fillMaxSize()
        ) {

            TopBar(
                onHistory = onOpenHistory,
                onNewChat = {
                    model.startNewChat()
                },
                onSettings = onOpenSettings,
                onMenu = {
                    showMenu = true
                }
            )

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            ) {

                if (messages.isEmpty()) {
                    EmptyChatLogo()
                }

                LazyColumn(
                    state = listState,
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = androidx.compose.foundation.layout.PaddingValues(
                        horizontal = 12.dp,
                        vertical = 16.dp
                    ),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(
                        items = messages,
                        key = { it.id }
                    ) { message ->
                        MessageBubble(message)
                    }

                    if (model.streaming.value) {
                        item {
                            Text(
                                text = "BQ Sqwad AI is thinking…",
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.padding(12.dp)
                            )
                        }
                    }
                }
            }

            if (model.mode.value != com.bqsqwad.ai.AiMode.GENERAL) {
                Text(
                    text = model.mode.value.label,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(horizontal = 18.dp, vertical = 4.dp)
                )
            }

            TextButton(
                onClick = {
                    showFeatures = true
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp)
            ) {
                Text("✦ AI Features")
            }

            Composer(
                value = text,
                onValueChange = { text = it },
                onImage = {
                    imagePicker.launch("image/*")
                },
                onVoice = onOpenVoice,
                onSend = {
                    if (text.isNotBlank()) {
                        model.send(text)
                        text = ""
                    }
                },
                enabled = !model.streaming.value
            )
        }
    }

    if (showFeatures) {
        FeatureHubSheet(
            activeMode = model.mode.value,
            onDismiss = {
                showFeatures = false
            },
            onSelectFeature = {
                onSelectFeature(it)
            }
        )
    }

    if (showMenu) {
        ModalBottomSheet(
            onDismissRequest = {
                showMenu = false
            }
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(20.dp)
            ) {
                Text(
                    text = "BQ Sqwad AI",
                    style = MaterialTheme.typography.headlineSmall
                )

                Spacer(modifier = Modifier.height(12.dp))

                Button(
                    onClick = {
                        showMenu = false
                        onOpenHistory()
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.History, null)
                    Spacer(modifier = Modifier.size(8.dp))
                    Text("Chat History")
                }

                Button(
                    onClick = {
                        showMenu = false
                        onOpenCamera()
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.CameraAlt, null)
                    Spacer(modifier = Modifier.size(8.dp))
                    Text("AI Live Camera")
                }

                Button(
                    onClick = {
                        showMenu = false
                        onOpenSettings()
                    },
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(Icons.Default.Settings, null)
                    Spacer(modifier = Modifier.size(8.dp))
                    Text("Settings")
                }

                Spacer(modifier = Modifier.height(18.dp))
            }
        }
    }
}

@Composable
private fun TopBar(
    onHistory: () -> Unit,
    onNewChat: () -> Unit,
    onSettings: () -> Unit,
    onMenu: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 8.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {

        Text(
            text = "BQ Sqwad AI",
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.weight(1f)
        )

        IconButton(onClick = onHistory) {
            Icon(Icons.Default.History, "History")
        }

        IconButton(onClick = onNewChat) {
            Icon(Icons.Default.Add, "New chat")
        }

        IconButton(onClick = onSettings) {
            Icon(Icons.Default.Settings, "Settings")
        }

        IconButton(onClick = onMenu) {
            Icon(Icons.Default.Menu, "Menu")
        }
    }
}

@Composable
private fun EmptyChatLogo() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .alpha(0.18f),
        contentAlignment = Alignment.Center
    ) {
        AsyncImage(
            model = R.drawable.bq_sqwad_logo,
            contentDescription = "BQ Sqwad",
            modifier = Modifier.size(210.dp),
            contentScale = ContentScale.Fit
        )
    }
}

@Composable
private fun MessageBubble(
    message: ChatMessage
) {
    val isUser = message.role == "user"

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isUser) {
            Arrangement.End
        } else {
            Arrangement.Start
        }
    ) {

        Surface(
            modifier = Modifier
                .fillMaxWidth(0.88f),
            shape = RoundedCornerShape(20.dp),
            tonalElevation = 2.dp
        ) {
            Column(
                modifier = Modifier.padding(14.dp)
            ) {

                if (message.imageDataUrl != null) {
                    AsyncImage(
                        model = message.imageDataUrl,
                        contentDescription = "Attached image",
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp)),
                        contentScale = ContentScale.Crop
                    )

                    if (message.text.isNotBlank()) {
                        Spacer(modifier = Modifier.height(8.dp))
                    }
                }

                if (message.text.isNotBlank()) {
                    Text(
                        text = message.text
                    )
                }
            }
        }
    }
}

@Composable
private fun Composer(
    value: String,
    onValueChange: (String) -> Unit,
    onImage: () -> Unit,
    onVoice: () -> Unit,
    onSend: () -> Unit,
    enabled: Boolean
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(10.dp),
        verticalAlignment = Alignment.Bottom
    ) {

        IconButton(
            onClick = onImage,
            enabled = enabled
        ) {
            Icon(Icons.Default.Image, "Attach image")
        }

        OutlinedTextField(
            value = value,
            onValueChange = onValueChange,
            modifier = Modifier.weight(1f),
            enabled = enabled,
            placeholder = {
                Text("Message BQ Sqwad AI…")
            },
            maxLines = 5,
            shape = RoundedCornerShape(22.dp)
        )

        IconButton(
            onClick = onVoice,
            enabled = enabled
        ) {
            Icon(Icons.Default.Mic, "Voice")
        }

        IconButton(
            onClick = onSend,
            enabled = enabled && value.isNotBlank()
        ) {
            Icon(Icons.Default.Send, "Send")
        }
    }
}
