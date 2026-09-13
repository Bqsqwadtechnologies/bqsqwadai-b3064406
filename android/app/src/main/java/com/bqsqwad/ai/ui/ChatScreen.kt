package com.bqsqwad.ai.ui

import android.net.Uri
import android.provider.OpenableColumns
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
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.AttachFile
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SheetState
import androidx.compose.material3.SmallTopAppBar
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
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
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import coil.compose.AsyncImage
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.Features

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    model: ChatViewModel,
    onOpenHistory: () -> Unit = {},
    onOpenVoice: () -> Unit = {},
    onOpenCamera: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    onSelectFeature: (String) -> Unit = {}
) {
    val context = LocalContext.current

    var text by remember { mutableStateOf("") }
    var showFeatures by remember { mutableStateOf(false) }
    var showMenu by remember { mutableStateOf(false) }
    var selectedImage by remember { mutableStateOf<String?>(null) }

    /*
     * IMPORTANT:
     * LocalContext.current is intentionally captured ABOVE this callback.
     * It must not be called from inside the ActivityResult callback.
     */
    val imagePicker = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult

        runCatching {
            val resolver = context.contentResolver

            val mimeType = resolver.getType(uri)
            if (mimeType?.startsWith("image/") != true) {
                return@runCatching
            }

            val bytes = resolver.openInputStream(uri)?.use { it.readBytes() }
                ?: return@runCatching

            if (bytes.isEmpty()) return@runCatching

            val encoded = android.util.Base64.encodeToString(
                bytes,
                android.util.Base64.NO_WRAP
            )

            selectedImage = "data:${mimeType};base64,$encoded"
        }
    }

    LaunchedEffect(Unit) {
        model.refreshCredits()
    }

    Scaffold(
        topBar = {
            SmallTopAppBar(
                title = {
                    Column {
                        Text(
                            text = "BQ Sqwad AI",
                            fontWeight = FontWeight.Bold
                        )

                        Text(
                            text = when (model.mode.value) {
                                com.bqsqwad.ai.AiMode.GENERAL -> "The AI That Grows With You"
                                else -> model.mode.value.id
                                    .replace("-", " ")
                                    .replaceFirstChar { it.uppercase() }
                            },
                            style = MaterialTheme.typography.labelSmall
                        )
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onOpenHistory) {
                        Icon(
                            imageVector = Icons.Default.Menu,
                            contentDescription = "History"
                        )
                    }
                },
                actions = {
                    model.credits.value?.let {
                        Text(
                            text = "₿ $it",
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
                            imageVector = Icons.Default.MoreVert,
                            contentDescription = "More"
                        )
                    }
                }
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
        },
        modifier = Modifier.fillMaxSize()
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
                    messages = model.messages,
                    modifier = Modifier.fillMaxSize()
                )
            }

            if (model.streaming.value) {
                StreamingIndicator(
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .padding(bottom = 82.dp)
                )
            }

            model.error.value?.let { error ->
                ErrorBanner(
                    message = error,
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
            onDismiss = {
                showFeatures = false
            },
            onSelectFeature = { feature ->
                showFeatures = false

                when (feature.id) {
                    "live-voice" -> onOpenVoice()
                    "live-camera" -> onOpenCamera()
                    else -> onSelectFeature(feature.id)
                }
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
        modifier = Modifier.fillMaxSize()
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.Center)
                .padding(24.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .size(92.dp)
                    .clip(CircleShape)
                    .background(
                        Brush.linearGradient(
                            listOf(
                                Color(0xFF0B3D91),
                                Color(0xFF1565C0),
                                Color(0xFF42A5F5)
                            )
                        )
                    ),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = "BQ",
                    color = Color.White,
                    fontWeight = FontWeight.ExtraBold,
                    style = MaterialTheme.typography.headlineMedium
                )
            }

            Spacer(modifier = Modifier.height(20.dp))

            Text(
                text = "BQ Sqwad AI",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )

            Spacer(modifier = Modifier.height(8.dp))

            Text(
                text = "The AI That Grows With You",
                style = MaterialTheme.typography.bodyLarge
            )

            Spacer(modifier = Modifier.height(24.dp))

            Button(
                onClick = onOpenFeatures,
                modifier = Modifier.fillMaxWidth()
            ) {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = null
                )

                Spacer(modifier = Modifier.size(8.dp))

                Text("Explore AI Features")
            }

            Spacer(modifier = Modifier.height(10.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = onVoice,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Default.Mic,
                        contentDescription = null
                    )

                    Spacer(modifier = Modifier.size(5.dp))

                    Text("Live Voice")
                }

                OutlinedButton(
                    onClick = onCamera,
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Default.CameraAlt,
                        contentDescription = null
                    )

                    Spacer(modifier = Modifier.size(5.dp))

                    Text("Live Camera")
                }
            }
        }
    }
}

@Composable
private fun MessageList(
    messages: List<ChatMessage>,
    modifier: Modifier = Modifier
) {
    LazyColumn(
        modifier = modifier.padding(horizontal = 12.dp),
        reverseLayout = false,
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            Spacer(modifier = Modifier.height(8.dp))
        }

        items(
            items = messages,
            key = { it.id }
        ) { message ->
            MessageBubble(message)
        }

        item {
            Spacer(modifier = Modifier.height(12.dp))
        }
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
        Card(
            modifier = Modifier.fillMaxWidth(
                if (isUser) 0.88f else 0.94f
            ),
            shape = RoundedCornerShape(18.dp),
            colors = CardDefaults.cardColors(
                containerColor = if (isUser) {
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
                        Spacer(modifier = Modifier.height(8.dp))
                    }
                }

                if (message.text.isNotBlank()) {
                    Text(
                        text = message.text,
                        color = if (isUser) {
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
    modifier: Modifier = Modifier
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

            Spacer(modifier = Modifier.size(8.dp))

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
    modifier: Modifier = Modifier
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

                IconButton(onClick = onDismiss) {
                    Icon(
                        imageVector = Icons.Default.Close,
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
                start = 10.dp,
                end = 10.dp,
                top = 6.dp,
                bottom = 8.dp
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
                    modifier = Modifier.padding(8.dp),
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
                        text = "Image attached",
                        modifier = Modifier
                            .weight(1f)
                            .padding(horizontal = 10.dp)
                    )

                    IconButton(onClick = onRemoveImage) {
                        Icon(
                            imageVector = Icons.Default.Close,
                            contentDescription = "Remove image"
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
                    imageVector = Icons.Default.AttachFile,
                    contentDescription = "Attach image"
                )
            }

            IconButton(
                onClick = onCamera,
                enabled = !streaming
            ) {
                Icon(
                    imageVector = Icons.Default.CameraAlt,
                    contentDescription = "Live Camera"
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

            Spacer(modifier = Modifier.size(4.dp))

            if (streaming) {
                IconButton(
                    onClick = {},
                    enabled = false
                ) {
                    Icon(
                        imageVector = Icons.Default.Stop,
                        contentDescription = "Generating"
                    )
                }
            } else if (text.isBlank() && selectedImage == null) {
                IconButton(onClick = onVoice) {
                    Icon(
                        imageVector = Icons.Default.Mic,
                        contentDescription = "Live Voice"
                    )
                }
            } else {
                IconButton(onClick = onSend) {
                    Icon(
                        imageVector = Icons.Default.Send,
                        contentDescription = "Send"
                    )
                }
            }
        }
    }
}

@Composable
private fun ChatMenu(
    onDismiss: () -> Unit,
    onHistory: () -> Unit,
    onFeatures: () -> Unit,
    onSettings: () -> Unit,
    onNewChat: () -> Unit
) {
    Card(
        modifier = Modifier
            .padding(top = 8.dp, end = 8.dp)
            .alignTopEnd(),
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            modifier = Modifier.padding(vertical = 6.dp)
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
        text = title,
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(
                horizontal = 20.dp,
                vertical = 13.dp
            )
    )
}

@Composable
private fun FeatureHubSheet(
    onDismiss: () -> Unit,
    onSelectFeature: (com.bqsqwad.ai.AiFeature) -> Unit
) {
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    start = 18.dp,
                    end = 18.dp,
                    bottom = 30.dp
                )
        ) {
            Text(
                text = "BQ Sqwad AI",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )

            Text(
                text = "Explore your AI features",
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(top = 4.dp, bottom = 16.dp)
            )

            Features.all.forEach { feature ->
                FeatureRow(
                    feature = feature,
                    onClick = {
                        onSelectFeature(feature)
                    }
                )
            }
        }
    }
}

@Composable
private fun FeatureRow(
    feature: com.bqsqwad.ai.AiFeature,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(15.dp)
    ) {
        Row(
            modifier = Modifier.padding(15.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .background(
                        MaterialTheme.colorScheme.primaryContainer
                    ),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = feature.icon,
                    style = MaterialTheme.typography.titleLarge
                )
            }

            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(start = 12.dp)
            ) {
                Text(
                    text = feature.name,
                    fontWeight = FontWeight.Bold
                )

                Text(
                    text = feature.description,
                    style = MaterialTheme.typography.bodySmall
                )
            }
        }
    }
}

One important correction: this file assumes your existing "Features.kt" contains "Features.all" and "AiFeature" exactly as we set them up. It also deliberately captures "LocalContext.current" before the picker callback, fixing the compiler error you hit.

If your workflow is already running, don't restart it just because you're reading this. If you haven't committed this replacement yet, replace the file, commit/push, and then run the workflow again.
