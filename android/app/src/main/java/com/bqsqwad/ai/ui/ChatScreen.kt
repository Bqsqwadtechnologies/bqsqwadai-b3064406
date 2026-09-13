package com.bqsqwad.ai.ui

import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.ChatViewModel

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    model: ChatViewModel,
    onOpenHistory: () -> Unit = {},
    onOpenVoice: () -> Unit = {},
    onOpenCamera: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    onSelectFeature: (com.bqsqwad.ai.AiFeature) -> Unit = {}
) {
    val context = LocalContext.current

    var text by remember { mutableStateOf("") }
    var showFeatures by remember { mutableStateOf(false) }
    var showMenu by remember { mutableStateOf(false) }
    var selectedImage by remember { mutableStateOf<String?>(null) }

    val imagePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->

        if (uri == null) return@rememberLauncherForActivityResult

        runCatching {
            val resolver = context.contentResolver
            val mime = resolver.getType(uri) ?: return@runCatching

            if (!mime.startsWith("image/")) {
                return@runCatching
            }

            val bytes = resolver.openInputStream(uri)
                ?.use { it.readBytes() }
                ?: return@runCatching

            if (bytes.isEmpty()) {
                return@runCatching
            }

            val encoded = Base64.encodeToString(
                bytes,
                Base64.NO_WRAP
            )

            selectedImage = "data:$mime;base64,$encoded"
        }
    }

    LaunchedEffect(Unit) {
        model.refreshCredits()
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = "BQ Sqwad AI",
                            fontWeight = FontWeight.Bold
                        )

                        Text(
                            text = model.mode.value.label,
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                },
                navigationIcon = {
                    IconButton(
                        onClick = onOpenHistory
                    ) {
                        Icon(
                            Icons.Default.Menu,
                            contentDescription = "History"
                        )
                    }
                },
                actions = {
                    model.credits.value?.let { credits ->
                        Text(
                            text = "₿ $credits",
                            style = MaterialTheme.typography.labelMedium,
                            modifier = Modifier.padding(horizontal = 6.dp)
                        )
                    }

                    IconButton(
                        onClick = {
                            showMenu = !showMenu
                        }
                    ) {
                        Icon(
                            Icons.Default.MoreVert,
                            contentDescription = "More"
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors()
            )
        },
        bottomBar = {
            ChatComposer(
                text = text,
                onTextChange = { text = it },
                selectedImage = selectedImage,
                streaming = model.streaming.value,
                onRemoveImage = {
                    selectedImage = null
                },
                onAttach = {
                    imagePicker.launch("image/*")
                },
                onVoice = onOpenVoice,
                onCamera = onOpenCamera,
                onSend = {
                    val message = text.trim()

                    if (
                        message.isNotBlank() ||
                        selectedImage != null
                    ) {
                        model.send(
                            text = message,
                            imageDataUrl = selectedImage
                        )

                        text = ""
                        selectedImage = null
                    }
                }
            )
        }
    ) { padding ->

        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
        ) {

            if (model.messages.isEmpty()) {
                EmptyChat(
                    onOpenFeatures = {
                        showFeatures = true
                    },
                    onVoice = onOpenVoice,
                    onCamera = onOpenCamera
                )
            } else {
                MessageList(
                    messages = model.messages
                )
            }

            if (model.streaming.value) {
                StreamingIndicator(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 88.dp)
                )
            }

            model.error.value?.let { message ->
                ErrorBanner(
                    message = message,
                    canRetry = model.canRetry.value,
                    onRetry = model::retry,
                    onDismiss = {
                        model.error.value = null
                    },
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(12.dp)
                )
            }

            if (showMenu) {
                ChatMenu(
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .padding(8.dp),
                    onDismiss = {
                        showMenu = false
                    },
                    onHistory = {
                        showMenu = false
                        onOpenHistory()
                    },
                    onFeatures = {
                        showMenu = false
                        showFeatures = true
                    },
                    onSettings = {
                        showMenu = false
                        onOpenSettings()
                    },
                    onNewChat = {
                        showMenu = false
                        model.startNewChat()
                    }
                )
            }
        }
    }

    if (showFeatures) {
        FeatureHubSheet(
            activeMode = model.mode.value,
            onDismiss = {
                showFeatures = false
            },
            onSelectFeature = { feature ->
                showFeatures = false
                onSelectFeature(feature)
            }
        )
    }
}

@Composable
private fun EmptyChat(
    onOpenFeatures: () -> Unit,
    onVoice: () -> Unit,
    onCamera: () -> Unit
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(
                        MaterialTheme.colorScheme.background,
                        MaterialTheme.colorScheme.surface,
                        MaterialTheme.colorScheme.background
                    )
                )
            ),
        contentAlignment = Alignment.Center
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    horizontal = 24.dp,
                    vertical = 28.dp
                ),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {

            /*
             * IMPORTANT:
             * This uses the existing application launcher icon.
             * It does NOT modify the launcher icon or APK configuration.
             */
            BqSqwadAppIcon(
                modifier = Modifier.size(118.dp)
            )

            Spacer(Modifier.height(22.dp))

            Text(
                text = "BQ Sqwad AI",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.ExtraBold
            )

            Spacer(Modifier.height(7.dp))

            Text(
                text = "The AI That Grows With You",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(Modifier.height(28.dp))

            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(24.dp),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.surface
                ),
                elevation = CardDefaults.cardElevation(
                    defaultElevation = 3.dp
                )
            ) {
                Column(
                    modifier = Modifier.padding(18.dp)
                ) {
                    Text(
                        text = "Your AI. Your World.",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(Modifier.height(5.dp))

                    Text(
                        text = "Chat, create, learn, solve problems and explore the BQ Sqwad AI experience.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    Spacer(Modifier.height(16.dp))

                    Button(
                        onClick = onOpenFeatures,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp)
                    ) {
                        Icon(
                            Icons.Default.Add,
                            contentDescription = null
                        )

                        Spacer(Modifier.size(8.dp))

                        Text(
                            text = "Explore AI Features",
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }

            Spacer(Modifier.height(12.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = onVoice,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(16.dp)
                ) {
                    Icon(
                        Icons.Default.Mic,
                        contentDescription = null
                    )

                    Spacer(Modifier.size(5.dp))

                    Text("Live Voice")
                }

                OutlinedButton(
                    onClick = onCamera,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(16.dp)
                ) {
                    Icon(
                        Icons.Default.CameraAlt,
                        contentDescription = null
                    )

                    Spacer(Modifier.size(5.dp))

                    Text("Live Camera")
                }
            }
        }
    }
}

@Composable
private fun MessageList(
    messages: List<ChatMessage>
) {
    LazyColumn(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 12.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Spacer(Modifier.height(8.dp))
        }

        items(
            items = messages,
            key = { it.id }
        ) { message ->
            MessageBubble(message)
        }

        item {
            Spacer(Modifier.height(12.dp))
        }
    }
}

@Composable
private fun MessageBubble(
    message: ChatMessage
) {
    val user = message.role == "user"

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (user) {
            Arrangement.End
        } else {
            Arrangement.Start
        }
    ) {
        Card(
            modifier = Modifier.fillMaxWidth(
                if (user) 0.88f else 0.94f
            ),
            shape = RoundedCornerShape(18.dp),
            colors = CardDefaults.cardColors(
                containerColor = if (user) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.surfaceVariant
                }
            )
        ) {
            Column(
                modifier = Modifier.padding(14.dp)
            ) {
                message.imageDataUrl?.let { image ->
                    AsyncImage(
                        model = image,
                        contentDescription = "Attached image",
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(12.dp))
                    )

                    if (message.text.isNotBlank()) {
                        Spacer(Modifier.height(8.dp))
                    }
                }

                if (message.text.isNotBlank()) {
                    Text(
                        message.text,
                        color = if (user) {
                            Color.White
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun StreamingIndicator(
    modifier: Modifier
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(18.dp)
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = 14.dp,
                vertical = 8.dp
            ),
            verticalAlignment = Alignment.CenterVertically
        ) {
            CircularProgressIndicator(
                modifier = Modifier.size(16.dp),
                strokeWidth = 2.dp
            )

            Spacer(Modifier.size(8.dp))

            Text("BQ Sqwad AI is thinking…")
        }
    }
}

@Composable
private fun ErrorBanner(
    message: String,
    canRetry: Boolean,
    onRetry: () -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier
) {
    Card(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp)
    ) {
        Column(
            Modifier.padding(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    message,
                    modifier = Modifier.weight(1f)
                )

                IconButton(onClick = onDismiss) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "Dismiss"
                    )
                }
            }

            if (canRetry) {
                TextButton(onClick = onRetry) {
                    Text("Try again")
                }
            }
        }
    }
}

@Composable
private fun ChatComposer(
    text: String,
    onTextChange: (String) -> Unit,
    selectedImage: String?,
    streaming: Boolean,
    onRemoveImage: () -> Unit,
    onAttach: () -> Unit,
    onVoice: () -> Unit,
    onCamera: () -> Unit,
    onSend: () -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(
                horizontal = 10.dp,
                vertical = 8.dp
            )
    ) {

        selectedImage?.let { image ->
            Card(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 6.dp),
                shape = RoundedCornerShape(14.dp)
            ) {
                Row(
                    Modifier.padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    AsyncImage(
                        model = image,
                        contentDescription = "Selected image",
                        modifier = Modifier
                            .size(54.dp)
                            .clip(RoundedCornerShape(8.dp))
                    )

                    Text(
                        "Image attached",
                        modifier = Modifier
                            .weight(1f)
                            .padding(horizontal = 10.dp)
                    )

                    IconButton(onClick = onRemoveImage) {
                        Icon(
                            Icons.Default.Close,
                            contentDescription = "Remove"
                        )
                    }
                }
            }
        }

        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.Bottom
        ) {
            IconButton(
                onClick = onAttach,
                enabled = !streaming
            ) {
                Icon(
                    Icons.Default.AttachFile,
                    contentDescription = "Attach"
                )
            }

            IconButton(
                onClick = onCamera,
                enabled = !streaming
            ) {
                Icon(
                    Icons.Default.CameraAlt,
                    contentDescription = "Camera"
                )
            }

            OutlinedTextField(
                value = text,
                onValueChange = onTextChange,
                modifier = Modifier.weight(1f),
                enabled = !streaming,
                placeholder = {
                    Text("Message BQ Sqwad AI…")
                },
                maxLines = 5,
                keyboardOptions = KeyboardOptions(
                    imeAction = ImeAction.Send
                ),
                keyboardActions = KeyboardActions(
                    onSend = {
                        onSend()
                    }
                ),
                shape = RoundedCornerShape(22.dp)
            )

            Spacer(Modifier.size(4.dp))

            if (streaming) {
                IconButton(
                    onClick = {},
                    enabled = false
                ) {
                    Icon(
                        Icons.Default.Stop,
                        contentDescription = "Generating"
                    )
                }
            } else if (
                text.isBlank() &&
                selectedImage == null
            ) {
                IconButton(onClick = onVoice) {
                    Icon(
                        Icons.Default.Mic,
                        contentDescription = "Voice"
                    )
                }
            } else {
                IconButton(onClick = onSend) {
                    Icon(
                        Icons.Default.Send,
                        contentDescription = "Send"
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatMenu(
    modifier: Modifier,
    onDismiss: () -> Unit,
    onHistory: () -> Unit,
    onFeatures: () -> Unit,
    onSettings: () -> Unit,
    onNewChat: () -> Unit
) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            Modifier.padding(vertical = 6.dp)
        ) {
            MenuItem("New chat", onNewChat)
            MenuItem("AI Features", onFeatures)
            MenuItem("Chat history", onHistory)
            MenuItem("Settings", onSettings)
            MenuItem("Close", onDismiss)
        }
    }
}

@Composable
private fun MenuItem(
    title: String,
    onClick: () -> Unit
) {
    Text(
        title,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(
                horizontal = 20.dp,
                vertical = 13.dp
            )
    )
}
