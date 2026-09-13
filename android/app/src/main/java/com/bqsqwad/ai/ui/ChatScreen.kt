package com.bqsqwad.ai.ui

import android.graphics.Bitmap
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Send
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.unit.dp
import coil.compose.AsyncImage
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.Features
import com.bqsqwad.ai.R

@Composable
fun ChatScreen(
    model: ChatViewModel,
    onOpenHistory: () -> Unit = {},
    onOpenVoice: () -> Unit = {},
    onOpenCamera: () -> Unit = {},
    onOpenSettings: () -> Unit = {},
    onSelectFeature: (com.bqsqwad.ai.AiFeature) -> Unit = {}
) {
    var text by remember { mutableStateOf("") }
    var showFeatures by remember { mutableStateOf(false) }

    val picker =
        rememberLauncherForActivityResult(
            ActivityResultContracts.GetContent()
        ) { uri ->

            if (uri != null) {
                val resolver =
                    androidx.compose.ui.platform.LocalContext
                        .current
                        .contentResolver

                try {
                    val bytes =
                        resolver.openInputStream(uri)
                            ?.use { it.readBytes() }

                    if (bytes != null && bytes.size <= 6_000_000) {
                        val encoded =
                            Base64.encodeToString(
                                bytes,
                                Base64.NO_WRAP
                            )

                        model.send(
                            text = text,
                            imageDataUrl =
                                "data:image/jpeg;base64,$encoded"
                        )

                        text = ""
                    }
                } catch (_: Exception) {
                }
            }
        }

    val messages = model.messages

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF05070B))
    ) {

        if (messages.isEmpty()) {
            Image(
                painter =
                    androidx.compose.ui.res
                        .painterResource(
                            R.drawable.bq_sqwad_logo
                        ),
                contentDescription = "BQ Sqwad",
                modifier = Modifier
                    .size(230.dp)
                    .align(Alignment.Center)
                    .alpha(0.16f),
                contentScale = ContentScale.Fit
            )
        }

        Column(
            modifier = Modifier.fillMaxSize()
        ) {

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        top = 28.dp,
                        start = 8.dp,
                        end = 8.dp,
                        bottom = 8.dp
                    ),
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                IconButton(
                    onClick = onOpenHistory
                ) {
                    Icon(
                        Icons.Default.Menu,
                        contentDescription = "History",
                        tint = Color.White
                    )
                }

                Text(
                    "BQ Sqwad AI",
                    modifier = Modifier.weight(1f),
                    color = Color.White,
                    style =
                        MaterialTheme.typography.titleLarge
                )

                IconButton(
                    onClick = {
                        model.startNewChat()
                    }
                ) {
                    Icon(
                        Icons.Default.Add,
                        contentDescription = "New chat",
                        tint = Color.White
                    )
                }

                IconButton(
                    onClick = onOpenSettings
                ) {
                    Icon(
                        Icons.Default.Settings,
                        contentDescription = "Settings",
                        tint = Color.White
                    )
                }

                IconButton(
                    onClick = {
                        showFeatures = true
                    }
                ) {
                    Icon(
                        Icons.Default.MoreVert,
                        contentDescription = "Features",
                        tint = Color.White
                    )
                }
            }

            if (model.mode.value.id != "general") {
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            horizontal = 16.dp,
                            vertical = 4.dp
                        ),
                    color = Color(0xFF101A2A),
                    shape =
                        RoundedCornerShape(16.dp)
                ) {
                    Text(
                        text =
                            model.mode.value.label,
                        color = Color.White,
                        modifier =
                            Modifier.padding(12.dp)
                    )
                }
            }

            LazyColumn(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp),
                reverseLayout = false
            ) {

                items(
                    messages,
                    key = { it.id }
                ) { message ->

                    MessageBubble(
                        message = message
                    )

                    Spacer(
                        modifier = Modifier.height(8.dp)
                    )
                }

                if (model.streaming.value) {
                    item {
                        Text(
                            "BQ Sqwad AI is thinking…",
                            color = Color.Gray,
                            modifier = Modifier.padding(16.dp)
                        )
                    }
                }

                if (model.error.value != null) {
                    item {
                        Column(
                            modifier = Modifier.padding(12.dp)
                        ) {
                            Text(
                                model.error.value
                                    ?: "Something went wrong.",
                                color = Color(0xFFFF8A80)
                            )

                            TextButton(
                                onClick = {
                                    model.retry()
                                }
                            ) {
                                Text("Retry")
                            }
                        }
                    }
                }
            }

            TextButton(
                onClick = {
                    showFeatures = true
                },
                modifier = Modifier
                    .align(Alignment.CenterHorizontally)
            ) {
                Text("AI Features")
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        horizontal = 10.dp,
                        vertical = 8.dp
                    ),
                verticalAlignment =
                    Alignment.CenterVertically
            ) {

                IconButton(
                    onClick = {
                        picker.launch("image/*")
                    }
                ) {
                    Icon(
                        Icons.Default.Image,
                        contentDescription = "Image",
                        tint = Color.White
                    )
                }

                OutlinedTextField(
                    value = text,
                    onValueChange = {
                        text = it
                    },
                    modifier = Modifier.weight(1f),
                    placeholder = {
                        Text("Message BQ Sqwad AI")
                    },
                    maxLines = 5
                )

                IconButton(
                    onClick = onOpenVoice
                ) {
                    Icon(
                        Icons.Default.Mic,
                        contentDescription = "Voice",
                        tint = Color.White
                    )
                }

                IconButton(
                    onClick = {
                        if (text.isNotBlank()) {
                            model.send(text)
                            text = ""
                        }
                    },
                    enabled =
                        text.isNotBlank() &&
                                !model.streaming.value
                ) {
                    Icon(
                        Icons.Default.Send,
                        contentDescription = "Send",
                        tint = Color.White
                    )
                }
            }
        }
    }

    if (showFeatures) {
        ModalBottomSheet(
            onDismissRequest = {
                showFeatures = false
            }
        ) {
            FeatureHub(
                activeMode = model.mode.value,
                onFeatureSelected = {
                    showFeatures = false

                    when (it.mode) {
                        com.bqsqwad.ai.AiMode.LIVE_VOICE ->
                            onOpenVoice()

                        com.bqsqwad.ai.AiMode.LIVE_CAMERA ->
                            onOpenCamera()

                        else ->
                            onSelectFeature(it)
                    }
                },
                onDismiss = {
                    showFeatures = false
                }
            )
        }
    }
}

@Composable
private fun MessageBubble(
    message: com.bqsqwad.ai.ChatMessage
) {
    val isUser =
        message.role == "user"

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment =
            if (isUser)
                Alignment.End
            else
                Alignment.Start
    ) {

        Surface(
            color =
                if (isUser)
                    Color(0xFF173A63)
                else
                    Color(0xFF11151D),
            shape =
                RoundedCornerShape(18.dp)
        ) {

            Column(
                modifier = Modifier
                    .padding(14.dp)
                    .fillMaxWidth(0.88f)
            ) {

                if (
                    !message.imageDataUrl.isNullOrBlank()
                ) {
                    AsyncImage(
                        model =
                            message.imageDataUrl,
                        contentDescription =
                            "Attached image",
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp),
                        contentScale =
                            ContentScale.Crop
                    )

                    Spacer(
                        modifier = Modifier.height(8.dp)
                    )
                }

                if (message.text.isNotBlank()) {
                    Text(
                        message.text,
                        color = Color.White
                    )
                }
            }
        }
    }
}
