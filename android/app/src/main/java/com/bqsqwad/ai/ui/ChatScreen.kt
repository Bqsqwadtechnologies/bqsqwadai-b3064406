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
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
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
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.bqsqwad.ai.AiFeature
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
    onSelectFeature: (AiFeature) -> Unit = {}
) {
    val context = LocalContext.current

    var text by remember { mutableStateOf("") }
    var showFeatures by remember { mutableStateOf(false) }
    var showMenu by remember { mutableStateOf(false) }
    var selectedImage by remember { mutableStateOf<String?>(null) }

    val imagePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->

        if (uri == null) {
            return@rememberLauncherForActivityResult
        }

        runCatching {
            val resolver = context.contentResolver
            val mime = resolver.getType(uri)

            if (mime == null || !mime.startsWith("image/")) {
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

    fun sendMessage() {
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
                            contentDescription = "Chat history"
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
                    sendMessage()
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
                        .padding(bottom = 110.dp)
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

            BqSqwadAppIcon(
                modifier = Modifier.size(118.dp)
            )

            Spacer(
                modifier = Modifier.height(22.dp)
            )

            Text(
                text = "BQ Sqwad AI",
                style = MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.ExtraBold
            )

            Spacer(
                modifier = Modifier.height(7.dp)
            )

            Text(
                text = "The AI That Grows With You",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Spacer(
                modifier = Modifier.height(28.dp)
            )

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

                    Spacer(
                        modifier = Modifier.height(5.dp)
                    )

                    Text(
                        text = "Chat, create, learn, solve problems and explore the BQ Sqwad AI experience.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )

                    Spacer(
                        modifier = Modifier.height(16.dp)
                    )

                    Button(
                        onClick = onOpenFeatures,
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp)
                    ) {
                        Icon(
                            Icons.Default.Add,
                            contentDescription = null
                        )

                        Spacer(
                            modifier = Modifier.size(8.dp)
                        )

                        Text(
                            text = "Explore AI Features",
                            fontWeight = FontWeight.SemiBold
                        )
                    }
                }
            }

            Spacer(
                modifier = Modifier.height(12.dp)
            )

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

                    Spacer(
                        modifier = Modifier.size(5.dp)
                    )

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

                    Spacer(
                        modifier = Modifier.size(5.dp)
                    )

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
            Spacer(
                modifier = Modifier.height(8.dp)
            )
        }

        items(
            items = messages,
            key = { it.id }
        ) { message ->
            MessageBubble(message)
        }

        item {
            Spacer(
                modifier = Modifier.height(12.dp)
            )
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
                            .clip(
                                RoundedCornerShape(12.dp)
                            )
                    )

                    if (message.text.isNotBlank()) {
                        Spacer(
                            modifier = Modifier.height(8.dp)
                        )
                    }
                }

                if (message.text.isNotBlank()) {
                    Text(
                        text = message.text,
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

            Spacer(
                modifier = Modifier.size(8.dp)
            )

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
            modifier = Modifier.padding(12.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = message,
                    modifier = Modifier.weight(1f)
                )

                IconButton(
                    onClick = onDismiss
                ) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = "Dismiss"
                    )
                }
            }

            if (canRetry) {
                TextButton(
                    onClick = onRetry
                ) {
                    Text("Try again")
                }
            }
        }
    }
}

/*
 * Full-width BQ Sqwad AI composer.
 *
 * Layout:
 *
 * ┌──────────────────────────────────────────────┐
 * │ 📎  uploaded image                    X      │
 * ├──────────────────────────────────────────────┤
 * │                                              │
 * │  📎   Message BQ Sqwad AI...          🎤 ➤  │
 * │  📷                                          │
 * │                                              │
 * └──────────────────────────────────────────────┘
 *
 * The text area grows vertically as the user types.
 * Upload and microphone stay inside the left side.
 */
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
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(
                horizontal = 8.dp,
                vertical = 6.dp
            ),
        shape = RoundedCornerShape(24.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surface
        ),
        elevation = CardDefaults.cardElevation(
            defaultElevation = 6.dp
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(8.dp)
        ) {

            /*
             * Uploaded image automatically appears
             * at the TOP of the composer.
             */
            selectedImage?.let { image ->

                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 8.dp),
                    shape = RoundedCornerShape(16.dp),
                    colors = CardDefaults.cardColors(
                        containerColor =
                            MaterialTheme.colorScheme.surfaceVariant
                    )
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(8.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {

                        AsyncImage(
                            model = image,
                            contentDescription = "Uploaded image",
                            modifier = Modifier
                                .size(64.dp)
                                .clip(
                                    RoundedCornerShape(12.dp)
                                )
                        )

                        Spacer(
                            modifier = Modifier.width(10.dp)
                        )

                        Column(
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(
                                text = "Image attached",
                                fontWeight = FontWeight.SemiBold
                            )

                            Text(
                                text = "Ready to send",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }

                        IconButton(
                            onClick = onRemoveImage,
                            enabled = !streaming
                        ) {
                            Icon(
                                Icons.Default.Close,
                                contentDescription = "Remove image"
                            )
                        }
                    }
                }
            }

            /*
             * Main input area.
             *
             * Left side:
             * upload + camera + voice-to-text
             *
             * Center:
             * vertically growing text
             *
             * Right:
             * send
             */
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.Bottom
            ) {

                Column(
                    horizontalAlignment = Alignment.CenterHorizontally
                ) {

                    IconButton(
                        onClick = onAttach,
                        enabled = !streaming
                    ) {
                        Icon(
                            Icons.Default.AttachFile,
                            contentDescription = "Upload file"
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

                    IconButton(
                        onClick = onVoice,
                        enabled = !streaming
                    ) {
                        Icon(
                            Icons.Default.Mic,
                            contentDescription = "Voice to text"
                        )
                    }
                }

                Spacer(
                    modifier = Modifier.width(6.dp)
                )

                /*
                 * BasicTextField is used here so the input
                 * can grow naturally vertically without
                 * forcing the composer to become a fixed
                 * horizontal one-line box.
                 */
                BasicTextField(
                    value = text,
                    onValueChange = onTextChange,
                    modifier = Modifier
                        .weight(1f)
                        .padding(
                            vertical = 12.dp,
                            horizontal = 4.dp
                        ),
                    enabled = !streaming,
                    textStyle = TextStyle(
                        color = MaterialTheme.colorScheme.onSurface,
                        fontSize = MaterialTheme.typography.bodyLarge.fontSize
                    ),
                    keyboardOptions = KeyboardOptions(
                        imeAction = ImeAction.Send
                    ),
                    keyboardActions = KeyboardActions(
                        onSend = {
                            onSend()
                        }
                    ),
                    maxLines = 6,
                    decorationBox = { innerTextField ->

                        Box(
                            modifier = Modifier.fillMaxWidth()
                        ) {

                            if (text.isBlank()) {
                                Text(
                                    text = "Message BQ Sqwad AI…",
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }

                            innerTextField()
                        }
                    }
                )

                Spacer(
                    modifier = Modifier.width(4.dp)
                )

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
                } else {
                    IconButton(
                        onClick = onSend,
                        enabled =
                            text.isNotBlank() ||
                            selectedImage != null
                    ) {
                        Icon(
                            Icons.Default.Send,
                            contentDescription = "Send"
                        )
                    }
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
            modifier = Modifier.padding(vertical = 6.dp)
        ) {
            MenuItem(
                title = "New chat",
                onClick = onNewChat
            )

            MenuItem(
                title = "AI Features",
                onClick = onFeatures
            )

            MenuItem(
                title = "Chat history",
                onClick = onHistory
            )

            MenuItem(
                title = "Settings",
                onClick = onSettings
            )

            MenuItem(
                title = "Close",
                onClick = onDismiss
            )
        }
    }
}

@Composable
private fun MenuItem(
    title: String,
    onClick: () -> Unit
) {
    Text(
        text = title,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(
                onClick = onClick
            )
            .padding(
                horizontal = 20.dp,
                vertical = 13.dp
            )
    )
}
