package com.bqsqwad.ai.ui

import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.R

/**
 * The main chat screen: real streamed answers from the BQ Sqwad AI backend,
 * generated images and videos, attachments, credits and the feature hub — saved
 * to the same conversation history the website shows.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    model: ChatViewModel,
    onOpenHistory: () -> Unit,
    onOpenVoice: () -> Unit,
    onOpenCamera: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val context = LocalContext.current
    var draft by remember { mutableStateOf("") }
    var pendingPhoto by remember { mutableStateOf<String?>(null) }
    var hubOpen by remember { mutableStateOf(false) }
    val listState = rememberLazyListState()
    val messages = model.messages

    LaunchedEffect(Unit) { model.refreshCredits() }

    val pickPhoto = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
            val type = context.contentResolver.getType(uri) ?: "image/jpeg"
            if (bytes != null && bytes.size < 6_000_000) {
                pendingPhoto = "data:$type;base64," + Base64.encodeToString(bytes, Base64.NO_WRAP)
            }
        }
    }

    LaunchedEffect(messages.size, messages.lastOrNull()?.text?.length) {
        if (messages.isNotEmpty()) listState.animateScrollToItem(messages.size - 1)
    }

    if (hubOpen) {
        FeatureHubSheet(
            activeMode = model.mode.value,
            onDismiss = { hubOpen = false },
            onSelect = { feature ->
                hubOpen = false
                when (feature.mode) {
                    AiMode.LIVE_VOICE -> onOpenVoice()
                    AiMode.LIVE_CAMERA -> onOpenCamera()
                    else -> model.setMode(feature.mode)
                }
            },
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Image(
                            painter = painterResource(R.drawable.bq_logo),
                            contentDescription = "BQ Sqwad AI",
                            modifier = Modifier.size(28.dp),
                        )
                        Spacer(Modifier.width(8.dp))
                        Column {
                            Text("BQ Sqwad AI", fontWeight = FontWeight.Bold, fontSize = 16.sp)
                            Text(
                                model.mode.value.label +
                                    (model.credits.value?.let { " · $it credits" } ?: ""),
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onOpenHistory) {
                        Icon(Icons.Filled.Menu, contentDescription = "Conversations")
                    }
                },
                actions = {
                    IconButton(onClick = { model.startNewChat() }) {
                        Icon(Icons.Filled.AddComment, contentDescription = "New chat")
                    }
                    IconButton(onClick = onOpenSettings) {
                        Icon(Icons.Filled.Person, contentDescription = "Profile and settings")
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
        },
        bottomBar = {
            Surface(color = MaterialTheme.colorScheme.background, tonalElevation = 0.dp) {
                Column(Modifier.navigationBarsPadding().imePadding()) {
                    model.error.value?.let {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(it, color = MaterialTheme.colorScheme.error, modifier = Modifier.weight(1f))
                            if (model.canRetry.value) {
                                TextButton(onClick = { model.retry() }) { Text("Retry") }
                            }
                        }
                    }
                    pendingPhoto?.let { photo ->
                        Row(
                            Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            AsyncImage(
                                model = photo,
                                contentDescription = "Attached photo",
                                modifier = Modifier.size(56.dp),
                            )
                            TextButton(onClick = { pendingPhoto = null }) { Text("Remove") }
                        }
                    }
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 8.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.Bottom,
                    ) {
                        IconButton(onClick = { hubOpen = true }) {
                            Icon(Icons.Filled.Add, contentDescription = "AI features")
                        }
                        IconButton(
                            onClick = {
                                pickPhoto.launch(
                                    PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                                )
                            },
                        ) {
                            Icon(Icons.Filled.Image, contentDescription = "Attach a photo")
                        }
                        IconButton(onClick = onOpenVoice) {
                            Icon(Icons.Filled.Mic, contentDescription = "Voice")
                        }
                        OutlinedTextField(
                            value = draft,
                            onValueChange = { draft = it },
                            placeholder = { Text("Message BQ Sqwad AI") },
                            maxLines = 6,
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(24.dp),
                        )
                        Spacer(Modifier.width(6.dp))
                        FilledIconButton(
                            onClick = {
                                val text = draft
                                val photo = pendingPhoto
                                draft = ""
                                pendingPhoto = null
                                model.send(text, photo)
                            },
                            enabled = (draft.isNotBlank() || pendingPhoto != null) && !model.streaming.value,
                        ) {
                            Icon(Icons.Filled.ArrowUpward, contentDescription = "Send")
                        }
                    }
                }
            }
        },
    ) { padding ->
        if (messages.isEmpty()) {
            Box(Modifier.fillMaxSize().padding(padding), contentAlignment = Alignment.Center) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(24.dp),
                ) {
                    Image(
                        painter = painterResource(R.drawable.bq_logo),
                        contentDescription = "BQ Sqwad AI",
                        modifier = Modifier.size(96.dp),
                    )
                    Spacer(Modifier.height(16.dp))
                    Text("How can I help?", style = MaterialTheme.typography.headlineSmall)
                    Spacer(Modifier.height(8.dp))
                    Text(
                        "Ask anything, attach a photo, search the web, or make an image or video. " +
                            "Tap + to switch feature.",
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier.fillMaxSize().padding(padding),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                items(messages, key = { it.id }) { message -> MessageBubble(message) }
                if (model.streaming.value && messages.lastOrNull()?.text.isNullOrBlank()) {
                    item { Text("Thinking…", color = MaterialTheme.colorScheme.onSurfaceVariant) }
                }
            }
        }
    }
}

@Composable
private fun MessageBubble(message: ChatMessage) {
    val isUser = message.role == "user"
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start,
    ) {
        Column(
            modifier = Modifier
                .widthIn(max = 320.dp)
                .then(
                    if (isUser) {
                        Modifier
                            .background(MaterialTheme.colorScheme.primary, RoundedCornerShape(18.dp))
                            .padding(12.dp)
                    } else {
                        Modifier.padding(vertical = 2.dp)
                    },
                ),
        ) {
            message.imageDataUrl?.let { url ->
                AsyncImage(
                    model = url,
                    contentDescription = "Image",
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(max = 260.dp)
                        .padding(bottom = 8.dp),
                )
            }
            message.videoUrl?.let { url ->
                VideoPlayer(url)
                Spacer(Modifier.height(8.dp))
            }
            if (message.text.isNotBlank()) {
                Text(
                    message.text,
                    color = if (isUser) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onBackground,
                )
            }
        }
    }
}
