package com.bqsqwad.ai.ui

import android.Manifest
import android.content.pm.PackageManager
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
import androidx.compose.runtime.rememberCoroutineScope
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
import androidx.core.content.ContextCompat
import coil.compose.AsyncImage
import com.bqsqwad.ai.AiFeature
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.DictationRecorder
import com.bqsqwad.ai.NativeTranscriptionClient
import kotlinx.coroutines.launch
import java.io.File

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
    val scope = rememberCoroutineScope()

    var text by remember { mutableStateOf("") }
    var showFeatures by remember { mutableStateOf(false) }
    var showMenu by remember { mutableStateOf(false) }
    var selectedImage by remember { mutableStateOf<String?>(null) }
    var recording by remember { mutableStateOf(false) }
    var transcribing by remember { mutableStateOf(false) }
    var dictationError by remember { mutableStateOf<String?>(null) }

    val recorder = remember {
        DictationRecorder(File(context.cacheDir, "bq_dictation.wav"))
    }

    fun beginDictation() {
        dictationError = null
        recording = recorder.start()
        if (!recording) dictationError = "Microphone could not be started."
    }

    fun finishDictation() {
        if (!recording) return
        recording = false
        val file = recorder.stop() ?: run {
            dictationError = "That recording was empty. Please try again."
            return
        }
        transcribing = true
        scope.launch {
            try {
                text = NativeTranscriptionClient.transcribe(file)
            } catch (t: Throwable) {
                dictationError = t.message ?: "Transcription failed. Please try again."
            } finally {
                transcribing = false
                file.delete()
            }
        }
    }

    val microphonePermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) beginDictation()
        else dictationError = "Microphone permission is required for voice-to-text."
    }

    fun toggleDictation() {
        if (recording) {
            finishDictation()
            return
        }
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            beginDictation()
        } else {
            microphonePermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
        }
    }

    val imagePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult
        runCatching {
            val resolver = context.contentResolver
            val mime = resolver.getType(uri)
            if (mime == null || !mime.startsWith("image/")) return@runCatching
            val bytes = resolver.openInputStream(uri)?.use { it.readBytes() } ?: return@runCatching
            if (bytes.isEmpty()) return@runCatching
            val encoded = Base64.encodeToString(bytes, Base64.NO_WRAP)
            selectedImage = "data:$mime;base64,$encoded"
        }
    }

    fun sendMessage() {
        val message = text.trim()
        if (message.isNotBlank() || selectedImage != null) {
            model.send(text = message, imageDataUrl = selectedImage)
            text = ""
            selectedImage = null
        }
    }

    LaunchedEffect(Unit) { model.refreshCredits() }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text("BQ Sqwad AI", fontWeight = FontWeight.Bold)
                        Text(model.mode.value.label, style = MaterialTheme.typography.labelSmall)
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onOpenHistory) {
                        Icon(Icons.Default.Menu, contentDescription = "Chat history")
                    }
                },
                actions = {
                    model.credits.value?.let { credits ->
                        Text("₿ $credits", style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 6.dp))
                    }
                    IconButton(onClick = { showMenu = !showMenu }) {
                        Icon(Icons.Default.MoreVert, contentDescription = "More")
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
                streaming = model.streaming.value || transcribing,
                recording = recording,
                onRemoveImage = { selectedImage = null },
                onAttach = { imagePicker.launch("image/*") },
                onVoice = ::toggleDictation,
                onCamera = onOpenCamera,
                onSend = ::sendMessage
            )
        }
    ) { padding ->
        Box(Modifier.fillMaxSize().padding(padding)) {
            if (model.messages.isEmpty()) {
                EmptyChat(onOpenFeatures = { showFeatures = true }, onVoice = ::toggleDictation, onCamera = onOpenCamera)
            } else {
                MessageList(messages = model.messages)
            }

            if (model.streaming.value || transcribing) {
                StreamingIndicator(
                    modifier = Modifier.align(Alignment.BottomCenter).padding(bottom = 110.dp),
                    text = if (transcribing) "Transcribing your voice…" else "BQ Sqwad AI is thinking…"
                )
            }

            model.error.value?.let { message ->
                ErrorBanner(
                    message = message,
                    canRetry = model.canRetry.value,
                    onRetry = model::retry,
                    onDismiss = { model.error.value = null },
                    modifier = Modifier.align(Alignment.TopCenter).padding(12.dp)
                )
            }

            dictationError?.let { message ->
                Card(Modifier.align(Alignment.BottomCenter).padding(bottom = 112.dp).fillMaxWidth().padding(horizontal = 12.dp)) {
                    Row(Modifier.padding(12.dp), verticalAlignment = Alignment.CenterVertically) {
                        Text(message, Modifier.weight(1f), color = MaterialTheme.colorScheme.error)
                        IconButton(onClick = { dictationError = null }) { Icon(Icons.Default.Close, contentDescription = "Dismiss") }
                    }
                }
            }

            if (showMenu) {
                ChatMenu(
                    modifier = Modifier.align(Alignment.TopEnd).padding(8.dp),
                    onDismiss = { showMenu = false },
                    onHistory = { showMenu = false; onOpenHistory() },
                    onFeatures = { showMenu = false; showFeatures = true },
                    onSettings = { showMenu = false; onOpenSettings() },
                    onNewChat = { showMenu = false; model.startNewChat() }
                )
            }
        }
    }

    if (showFeatures) {
        FeatureHubSheet(
            activeMode = model.mode.value,
            onDismiss = { showFeatures = false },
            onSelectFeature = { feature -> showFeatures = false; onSelectFeature(feature) }
        )
    }
}

@Composable
private fun EmptyChat(onOpenFeatures: () -> Unit, onVoice: () -> Unit, onCamera: () -> Unit) {
    Box(
        modifier = Modifier.fillMaxSize().background(Brush.verticalGradient(colors = listOf(MaterialTheme.colorScheme.background, MaterialTheme.colorScheme.surface, MaterialTheme.colorScheme.background))),
        contentAlignment = Alignment.Center
    ) {
        Column(Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 28.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            BqSqwadAppIcon(Modifier.size(118.dp))
            Spacer(Modifier.height(22.dp))
            Text("BQ Sqwad AI", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.ExtraBold)
            Spacer(Modifier.height(7.dp))
            Text("The AI That Grows With You", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.height(28.dp))
            Card(Modifier.fillMaxWidth(), shape = RoundedCornerShape(24.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), elevation = CardDefaults.cardElevation(defaultElevation = 3.dp)) {
                Column(Modifier.padding(18.dp)) {
                    Text("Your AI. Your World.", style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                    Spacer(Modifier.height(5.dp))
                    Text("Chat, create, learn, solve problems and explore the BQ Sqwad AI experience.", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Spacer(Modifier.height(16.dp))
                    Button(onClick = onOpenFeatures, modifier = Modifier.fillMaxWidth(), shape = RoundedCornerShape(16.dp)) {
                        Icon(Icons.Default.Add, contentDescription = null); Spacer(Modifier.size(8.dp)); Text("Explore AI Features", fontWeight = FontWeight.SemiBold)
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                OutlinedButton(onClick = onVoice, modifier = Modifier.weight(1f), shape = RoundedCornerShape(16.dp)) { Icon(Icons.Default.Mic, contentDescription = null); Spacer(Modifier.size(5.dp)); Text("Voice to text") }
                OutlinedButton(onClick = onCamera, modifier = Modifier.weight(1f), shape = RoundedCornerShape(16.dp)) { Icon(Icons.Default.CameraAlt, contentDescription = null); Spacer(Modifier.size(5.dp)); Text("Live Camera") }
            }
        }
    }
}

@Composable
private fun MessageList(messages: List<ChatMessage>) {
    LazyColumn(Modifier.fillMaxSize().padding(horizontal = 12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        item { Spacer(Modifier.height(8.dp)) }
        items(messages, key = { it.id }) { message -> MessageBubble(message) }
        item { Spacer(Modifier.height(12.dp)) }
    }
}

@Composable
private fun MessageBubble(message: ChatMessage) {
    val user = message.role == "user"
    Row(Modifier.fillMaxWidth(), horizontalArrangement = if (user) Arrangement.End else Arrangement.Start) {
        Card(Modifier.fillMaxWidth(if (user) 0.88f else 0.94f), shape = RoundedCornerShape(18.dp), colors = CardDefaults.cardColors(containerColor = if (user) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceVariant)) {
            Column(Modifier.padding(14.dp)) {
                message.imageDataUrl?.let { image ->
                    AsyncImage(model = image, contentDescription = "Attached image", modifier = Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp)))
                    if (message.text.isNotBlank()) Spacer(Modifier.height(8.dp))
                }
                if (message.text.isNotBlank()) Text(message.text, color = if (user) Color.White else MaterialTheme.colorScheme.onSurfaceVariant)
                if (message.failed) {
                    Spacer(Modifier.height(6.dp))
                    Text(
                        "Not sent — tap Try again",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (user) Color.White else MaterialTheme.colorScheme.error,
                    )
                }
            }
        }
    }
}

@Composable
private fun StreamingIndicator(modifier: Modifier, text: String) {
    Card(modifier = modifier, shape = RoundedCornerShape(18.dp)) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
            Spacer(Modifier.size(8.dp))
            Text(text)
        }
    }
}

@Composable
private fun ErrorBanner(message: String, canRetry: Boolean, onRetry: () -> Unit, onDismiss: () -> Unit, modifier: Modifier) {
    Card(modifier = modifier.fillMaxWidth(), shape = RoundedCornerShape(14.dp)) {
        Column(Modifier.padding(12.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(message, Modifier.weight(1f))
                IconButton(onClick = onDismiss) { Icon(Icons.Default.Close, contentDescription = "Dismiss") }
            }
            if (canRetry) TextButton(onClick = onRetry) { Text("Try again") }
        }
    }
}

@Composable
private fun ChatComposer(
    text: String,
    onTextChange: (String) -> Unit,
    selectedImage: String?,
    streaming: Boolean,
    recording: Boolean,
    onRemoveImage: () -> Unit,
    onAttach: () -> Unit,
    onVoice: () -> Unit,
    onCamera: () -> Unit,
    onSend: () -> Unit
) {
    Card(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 8.dp, vertical = 6.dp), shape = RoundedCornerShape(24.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface), elevation = CardDefaults.cardElevation(defaultElevation = 6.dp)) {
        Column(Modifier.fillMaxWidth().padding(8.dp)) {
            selectedImage?.let { image ->
                Card(Modifier.fillMaxWidth().padding(bottom = 8.dp), shape = RoundedCornerShape(16.dp), colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surfaceVariant)) {
                    Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        AsyncImage(model = image, contentDescription = "Uploaded image", modifier = Modifier.size(64.dp).clip(RoundedCornerShape(12.dp)))
                        Spacer(Modifier.width(10.dp))
                        Column(Modifier.weight(1f)) { Text("Image attached", fontWeight = FontWeight.SemiBold); Text("Ready to send", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                        IconButton(onClick = onRemoveImage, enabled = !streaming) { Icon(Icons.Default.Close, contentDescription = "Remove image") }
                    }
                }
            }
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.Bottom) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    IconButton(onClick = onAttach, enabled = !streaming) { Icon(Icons.Default.AttachFile, contentDescription = "Upload file") }
                    IconButton(onClick = onCamera, enabled = !streaming) { Icon(Icons.Default.CameraAlt, contentDescription = "Camera") }
                    IconButton(onClick = onVoice, enabled = !streaming) { Icon(if (recording) Icons.Default.Stop else Icons.Default.Mic, contentDescription = if (recording) "Stop recording" else "Voice to text") }
                }
                Spacer(Modifier.width(6.dp))
                BasicTextField(
                    value = text,
                    onValueChange = onTextChange,
                    modifier = Modifier.weight(1f).padding(vertical = 12.dp, horizontal = 4.dp),
                    enabled = !streaming,
                    textStyle = TextStyle(color = MaterialTheme.colorScheme.onSurface, fontSize = MaterialTheme.typography.bodyLarge.fontSize),
                    keyboardOptions = KeyboardOptions(imeAction = ImeAction.Send),
                    keyboardActions = KeyboardActions(onSend = { onSend() }),
                    maxLines = 6,
                    decorationBox = { innerTextField -> Box(Modifier.fillMaxWidth()) { if (text.isBlank()) Text("Message BQ Sqwad AI…", color = MaterialTheme.colorScheme.onSurfaceVariant); innerTextField() } }
                )
                Spacer(Modifier.width(4.dp))
                if (streaming) {
                    IconButton(onClick = {}, enabled = false) { Icon(Icons.Default.Stop, contentDescription = "Generating") }
                } else {
                    IconButton(onClick = onSend, enabled = text.isNotBlank() || selectedImage != null) { Icon(Icons.Default.Send, contentDescription = "Send") }
                }
            }
        }
    }
}

@Composable
private fun ChatMenu(modifier: Modifier, onDismiss: () -> Unit, onHistory: () -> Unit, onFeatures: () -> Unit, onSettings: () -> Unit, onNewChat: () -> Unit) {
    Card(modifier = modifier, shape = RoundedCornerShape(16.dp)) {
        Column(Modifier.padding(vertical = 6.dp)) {
            MenuItem("New chat", onNewChat)
            MenuItem("AI Features", onFeatures)
            MenuItem("Chat history", onHistory)
            MenuItem("Settings", onSettings)
            MenuItem("Close", onDismiss)
        }
    }
}

@Composable
private fun MenuItem(title: String, onClick: () -> Unit) {
    Text(title, modifier = Modifier.fillMaxWidth().clickable(onClick = onClick).padding(horizontal = 20.dp, vertical = 13.dp))
}
