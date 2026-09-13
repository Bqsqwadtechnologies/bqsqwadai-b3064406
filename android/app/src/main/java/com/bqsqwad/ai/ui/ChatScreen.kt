package com.bqsqwad.ai.ui

import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.AddComment
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Menu
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Person
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.R

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatScreen(
    model: ChatViewModel,
    onOpenHistory: () -> Unit,
    onOpenVoice: () -> Unit,
    onOpenCamera: () -> Unit,
    onOpenSettings: () -> Unit,
    onSelectFeature: (com.bqsqwad.ai.AiFeature) -> Unit,
) {
    val context = LocalContext.current

    var draft by remember { mutableStateOf("") }
    var pendingPhoto by remember { mutableStateOf<String?>(null) }
    var hubOpen by remember { mutableStateOf(false) }

    val listState = rememberLazyListState()
    val messages = model.messages

    LaunchedEffect(Unit) {
        model.refreshCredits()
    }

    val pickPhoto = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia(),
    ) { uri: Uri? ->
        if (uri == null) return@rememberLauncherForActivityResult

        runCatching {
            val bytes = context.contentResolver
                .openInputStream(uri)
                ?.use { it.readBytes() }

            val type =
                context.contentResolver.getType(uri) ?: "image/jpeg"

            if (bytes != null && bytes.size < 6_000_000) {
                pendingPhoto =
                    "data:$type;base64," +
                        Base64.encodeToString(bytes, Base64.NO_WRAP)
            }
        }
    }

    LaunchedEffect(
        messages.size,
        messages.lastOrNull()?.text?.length,
    ) {
        if (messages.isNotEmpty()) {
            listState.animateScrollToItem(messages.size - 1)
        }
    }

    if (hubOpen) {
        FeatureHubSheet(
            activeMode = model.mode.value,
            onDismiss = { hubOpen = false },
            onSelect = { feature ->
                hubOpen = false
                onSelectFeature(feature)
            },
        )
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,

        topBar = {
            TopAppBar(
                title = {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Image(
                            painter = painterResource(R.drawable.bq_logo),
                            contentDescription = "BQ Sqwad AI",
                            modifier = Modifier
                                .size(32.dp)
                                .clip(CircleShape),
                        )

                        Spacer(Modifier.width(9.dp))

                        Column {
                            Text(
                                text = "BQ Sqwad AI",
                                fontWeight = FontWeight.Bold,
                                fontSize = 17.sp,
                            )

                            Text(
                                text = model.mode.value.label +
                                    (
                                        model.credits.value?.let {
                                            " · $it credits"
                                        } ?: ""
                                    ),
                                fontSize = 11.sp,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                },

                navigationIcon = {
                    IconButton(
                        onClick = onOpenHistory,
                    ) {
                        Icon(
                            Icons.Filled.Menu,
                            contentDescription = "Conversations",
                        )
                    }
                },

                actions = {
                    IconButton(
                        onClick = {
                            model.startNewChat()
                        },
                    ) {
                        Icon(
                            Icons.Filled.AddComment,
                            contentDescription = "New chat",
                        )
                    }

                    IconButton(
                        onClick = onOpenSettings,
                    ) {
                        Icon(
                            Icons.Filled.Person,
                            contentDescription = "Profile and settings",
                        )
                    }
                },

                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background,
                    titleContentColor = MaterialTheme.colorScheme.onBackground,
                ),
            )
        },

        bottomBar = {
            ChatComposer(
                draft = draft,
                onDraftChange = {
                    draft = it
                },

                pendingPhoto = pendingPhoto,

                onRemovePhoto = {
                    pendingPhoto = null
                },

                onAttachPhoto = {
                    pickPhoto.launch(
                        PickVisualMediaRequest(
                            ActivityResultContracts
                                .PickVisualMedia
                                .ImageOnly,
                        ),
                    )
                },

                onVoice = onOpenVoice,

                onOpenFeatures = {
                    hubOpen = true
                },

                onSend = {
                    val text = draft
                    val photo = pendingPhoto

                    draft = ""
                    pendingPhoto = null

                    model.send(
                        text,
                        photo,
                    )
                },

                sendEnabled =
                    (draft.isNotBlank() || pendingPhoto != null) &&
                        !model.streaming.value,

                error = model.error.value,
                canRetry = model.canRetry.value,
                onRetry = {
                    model.retry()
                },
            )
        },
    ) { padding ->

        if (messages.isEmpty()) {

            EmptyChat(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
            )

        } else {

            LazyColumn(
                state = listState,

                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),

                contentPadding = PaddingValues(
                    start = 12.dp,
                    end = 12.dp,
                    top = 12.dp,
                    bottom = 12.dp,
                ),

                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {

                items(
                    messages,
                    key = { it.id },
                ) { message ->

                    MessageBubble(
                        message = message,
                    )
                }

                if (
                    model.streaming.value &&
                    messages.lastOrNull()?.text.isNullOrBlank()
                ) {
                    item {
                        ThinkingIndicator()
                    }
                }
            }
        }
    }
}


@Composable
private fun ChatComposer(
    draft: String,
    onDraftChange: (String) -> Unit,
    pendingPhoto: String?,
    onRemovePhoto: () -> Unit,
    onAttachPhoto: () -> Unit,
    onVoice: () -> Unit,
    onOpenFeatures: () -> Unit,
    onSend: () -> Unit,
    sendEnabled: Boolean,
    error: String?,
    canRetry: Boolean,
    onRetry: () -> Unit,
) {

    Surface(
        modifier = Modifier.fillMaxWidth(),
        color = MaterialTheme.colorScheme.background,
        tonalElevation = 0.dp,
    ) {

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .imePadding()
                .padding(
                    start = 8.dp,
                    end = 8.dp,
                    top = 4.dp,
                    bottom = 8.dp,
                ),
        ) {

            /*
             * AI FEATURES
             *
             * This is deliberately ABOVE the composer.
             */
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = 4.dp,
                        end = 4.dp,
                        bottom = 5.dp,
                    ),

                horizontalArrangement = Arrangement.End,
            ) {

                Surface(
                    onClick = onOpenFeatures,
                    shape = RoundedCornerShape(18.dp),
                    color = MaterialTheme.colorScheme.surfaceVariant.copy(
                        alpha = 0.65f,
                    ),
                ) {

                    Row(
                        modifier = Modifier.padding(
                            horizontal = 12.dp,
                            vertical = 7.dp,
                        ),

                        verticalAlignment = Alignment.CenterVertically,

                        horizontalArrangement =
                            Arrangement.spacedBy(6.dp),
                    ) {

                        Icon(
                            Icons.Filled.AutoAwesome,
                            contentDescription = "AI Features",
                            modifier = Modifier.size(17.dp),
                        )

                        Text(
                            text = "AI Features",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }


            /*
             * ERROR
             */
            error?.let {

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            horizontal = 8.dp,
                            vertical = 3.dp,
                        ),

                    verticalAlignment =
                        Alignment.CenterVertically,
                ) {

                    Text(
                        text = it,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.weight(1f),
                        fontSize = 12.sp,
                    )

                    if (canRetry) {

                        TextButton(
                            onClick = onRetry,
                        ) {
                            Text("Retry")
                        }
                    }
                }
            }


            /*
             * IMAGE PREVIEW
             */
            pendingPhoto?.let { photo ->

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            horizontal = 8.dp,
                            vertical = 5.dp,
                        ),

                    verticalAlignment =
                        Alignment.CenterVertically,
                ) {

                    Box(
                        modifier = Modifier
                            .size(72.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .border(
                                1.dp,
                                MaterialTheme.colorScheme.outlineVariant,
                                RoundedCornerShape(14.dp),
                            ),
                    ) {

                        AsyncImage(
                            model = photo,
                            contentDescription = "Attached photo",

                            modifier = Modifier
                                .fillMaxSize()
                                .clip(
                                    RoundedCornerShape(14.dp)
                                ),

                            contentScale =
                                ContentScale.Crop,
                        )

                        Surface(
                            onClick = onRemovePhoto,
                            modifier = Modifier
                                .align(Alignment.TopEnd)
                                .padding(3.dp)
                                .size(23.dp),

                            shape = CircleShape,

                            color = Color.Black.copy(
                                alpha = 0.65f,
                            ),
                        ) {

                            Icon(
                                Icons.Filled.Close,
                                contentDescription = "Remove photo",
                                tint = Color.White,
                                modifier = Modifier
                                    .padding(4.dp),
                            )
                        }
                    }
                }
            }


            /*
             * FULL-WIDTH CHAT BOX
             */
            Surface(
                modifier = Modifier
                    .fillMaxWidth(),

                shape = RoundedCornerShape(28.dp),

                color = MaterialTheme.colorScheme.surface,

                tonalElevation = 3.dp,

                shadowElevation = 2.dp,
            ) {

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(
                            start = 5.dp,
                            end = 6.dp,
                            top = 5.dp,
                            bottom = 5.dp,
                        ),

                    verticalAlignment =
                        Alignment.Bottom,
                ) {

                    /*
                     * ATTACHMENT +
                     *
                     * Inside the chat box.
                     */
                    IconButton(
                        onClick = onAttachPhoto,
                        modifier = Modifier.size(44.dp),
                    ) {

                        Icon(
                            Icons.Filled.Add,
                            contentDescription = "Attach",
                            modifier = Modifier.size(25.dp),
                        )
                    }


                    /*
                     * TEXT AREA
                     */
                    OutlinedTextField(
                        value = draft,

                        onValueChange = onDraftChange,

                        placeholder = {
                            Text(
                                "Message BQ Sqwad AI",
                                color =
                                    MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        },

                        modifier = Modifier
                            .weight(1f)
                            .heightIn(
                                min = 50.dp,
                                max = 130.dp,
                            ),

                        maxLines = 5,

                        shape = RoundedCornerShape(24.dp),

                        colors =
                            OutlinedTextFieldDefaults.colors(
                                focusedBorderColor =
                                    Color.Transparent,

                                unfocusedBorderColor =
                                    Color.Transparent,

                                focusedContainerColor =
                                    Color.Transparent,

                                unfocusedContainerColor =
                                    Color.Transparent,
                            ),
                    )


                    /*
                     * MICROPHONE
                     *
                     * Inside the chat box.
                     */
                    IconButton(
                        onClick = onVoice,
                        modifier = Modifier.size(44.dp),
                    ) {

                        Icon(
                            Icons.Filled.Mic,
                            contentDescription = "Voice",
                            modifier = Modifier.size(23.dp),
                        )
                    }


                    /*
                     * SEND BUTTON
                     *
                     * Inside the chat box.
                     */
                    FilledIconButton(
                        onClick = onSend,

                        enabled = sendEnabled,

                        modifier = Modifier.size(46.dp),

                        shape = CircleShape,
                    ) {

                        Icon(
                            Icons.Filled.ArrowUpward,
                            contentDescription = "Send",
                            modifier = Modifier.size(24.dp),
                        )
                    }
                }
            }
        }
    }
}


@Composable
private fun EmptyChat(
    modifier: Modifier = Modifier,
) {

    Box(
        modifier = modifier,
        contentAlignment = Alignment.Center,
    ) {

        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 28.dp),

            horizontalAlignment =
                Alignment.CenterHorizontally,
        ) {

            Image(
                painter = painterResource(
                    R.drawable.bq_logo
                ),

                contentDescription =
                    "BQ Sqwad AI",

                modifier = Modifier
                    .size(105.dp)
                    .clip(CircleShape),
            )

            Spacer(
                Modifier.height(20.dp)
            )

            Text(
                text = "How can I help?",

                style =
                    MaterialTheme.typography.headlineSmall,

                fontWeight =
                    FontWeight.Bold,
            )

            Spacer(
                Modifier.height(8.dp)
            )

            Text(
                text =
                    "Ask anything, attach an image, use your voice, " +
                    "or explore the AI Features.",

                color =
                    MaterialTheme.colorScheme.onSurfaceVariant,

                fontSize = 14.sp,
            )
        }
    }
}


@Composable
private fun ThinkingIndicator() {

    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                horizontal = 8.dp,
                vertical = 5.dp,
            ),

        horizontalArrangement =
            Arrangement.Start,
    ) {

        Surface(
            shape = RoundedCornerShape(18.dp),
            color =
                MaterialTheme.colorScheme.surfaceVariant.copy(
                    alpha = 0.65f,
                ),
        ) {

            Text(
                text = "BQ Sqwad AI is thinking…",
                modifier = Modifier.padding(
                    horizontal = 14.dp,
                    vertical = 9.dp,
                ),

                color =
                    MaterialTheme.colorScheme.onSurfaceVariant,

                fontSize = 13.sp,
            )
        }
    }
}


@Composable
private fun MessageBubble(
    message: ChatMessage,
) {

    val isUser =
        message.role == "user"

    Row(
        modifier = Modifier.fillMaxWidth(),

        horizontalArrangement =
            if (isUser) {
                Arrangement.End
            } else {
                Arrangement.Start
            },
    ) {

        Column(
            modifier = Modifier
                .widthIn(
                    min = 1.dp,
                    max = 390.dp,
                )
                .then(
                    if (isUser) {

                        Modifier
                            .background(
                                MaterialTheme.colorScheme.primary,
                                RoundedCornerShape(20.dp),
                            )
                            .padding(13.dp)

                    } else {

                        Modifier.padding(
                            vertical = 3.dp,
                            horizontal = 4.dp,
                        )
                    }
                ),
        ) {

            /*
             * IMAGE
             */
            message.imageDataUrl?.let { url ->

                AsyncImage(
                    model = url,

                    contentDescription = "Image",

                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(
                            min = 80.dp,
                            max = 310.dp,
                        )
                        .clip(
                            RoundedCornerShape(16.dp)
                        ),

                    contentScale =
                        ContentScale.Fit,
                )

                Spacer(
                    Modifier.height(8.dp)
                )
            }


            /*
             * VIDEO
             */
            message.videoUrl?.let { url ->

                VideoPlayer(url)

                Spacer(
                    Modifier.height(8.dp)
                )
            }


            /*
             * MESSAGE TEXT
             */
            if (message.text.isNotBlank()) {

                Text(
                    text = message.text,

                    color =
                        if (isUser) {
                            MaterialTheme.colorScheme.onPrimary
                        } else {
                            MaterialTheme.colorScheme.onBackground
                        },

                    fontSize = 15.sp,
                )
            }
        }
    }
}
