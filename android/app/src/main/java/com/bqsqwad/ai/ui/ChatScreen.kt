package com.bqsqwad.ai.ui

import android.graphics.BitmapFactory
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.ArrowUpward
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.History
import androidx.compose.material.icons.filled.Image
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.TextFieldValue
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.bqsqwad.ai.ChatMessage
import com.bqsqwad.ai.ChatViewModel
import com.bqsqwad.ai.R
import com.bqsqwad.ai.AiMode
import java.io.ByteArrayOutputStream

private val BqBackground = Color(0xFF050B16)
private val BqSurface = Color(0xFF0B1424)
private val BqSurface2 = Color(0xFF101D30)
private val BqBlue = Color(0xFF1976D2)
private val BqBlueBright = Color(0xFF42A5F5)
private val BqText = Color(0xFFF4F7FB)
private val BqMuted = Color(0xFF91A0B5)
private val BqBorder = Color(0xFF1C2B40)

@Composable
fun ChatScreen(
    model: ChatViewModel = viewModel(),
    onHistory: () -> Unit = {},
    onNewChat: () -> Unit = {},
    onProfile: () -> Unit = {},
    onSettings: () -> Unit = {},
) {
    var text by rememberSaveable(stateSaver = TextFieldValue.Saver) {
        mutableStateOf(TextFieldValue(""))
    }

    var selectedImage by rememberSaveable {
        mutableStateOf<String?>(null)
    }

    var showFeatures by remember {
        mutableStateOf(false)
    }

    var showMenu by remember {
        mutableStateOf(false)
    }

    var showImageError by remember {
        mutableStateOf(false)
    }

    val listState = rememberLazyListState()
    val context = androidx.compose.ui.platform.LocalContext.current

    val imagePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.GetContent()
    ) { uri ->
        if (uri == null) return@rememberLauncherForActivityResult

        try {
            val resolver = context.contentResolver
            val input = resolver.openInputStream(uri)

            if (input == null) {
                showImageError = true
                return@rememberLauncherForActivityResult
            }

            val bytes = input.use { it.readBytes() }

            if (bytes.size > 6 * 1024 * 1024) {
                showImageError = true
                return@rememberLauncherForActivityResult
            }

            val mime = resolver.getType(uri) ?: "image/jpeg"
            val encoded = Base64.encodeToString(bytes, Base64.NO_WRAP)

            selectedImage = "data:$mime;base64,$encoded"
        } catch (_: Exception) {
            showImageError = true
        }
    }

    /*
     * Automatically move the conversation to the newest message.
     */
    LaunchedEffect(model.messages.size, model.streaming.value) {
        if (model.messages.isNotEmpty()) {
            listState.animateScrollToItem(model.messages.lastIndex)
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(BqBackground)
    ) {
        Column(
            modifier = Modifier.fillMaxSize()
        ) {

            ChatTopBar(
                model = model,
                onHistory = onHistory,
                onNewChat = {
                    model.startNewChat()
                    onNewChat()
                },
                onProfile = onProfile,
                onMenu = { showMenu = true }
            )

            if (model.mode.value != AiMode.GENERAL) {
                ActiveModeBanner(
                    mode = model.mode.value,
                    onOpenFeatures = { showFeatures = true }
                )
            }

            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
            ) {

                if (model.messages.isEmpty()) {
                    EmptyChatState(
                        mode = model.mode.value,
                        onFeatures = { showFeatures = true },
                        onSuggestion = { suggestion ->
                            text = TextFieldValue(suggestion)
                        }
                    )
                } else {
                    LazyColumn(
                        state = listState,
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(horizontal = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(12.dp),
                        contentPadding = androidx.compose.foundation.layout.PaddingValues(
                            top = 16.dp,
                            bottom = 12.dp
                        )
                    ) {
                        items(
                            items = model.messages,
                            key = { it.id }
                        ) { message ->
                            MessageBubble(
                                message = message,
                                streaming = model.streaming.value &&
                                    message.role == "assistant" &&
                                    message == model.messages.lastOrNull()
                            )
                        }

                        if (model.streaming.value) {
                            item {
                                ThinkingIndicator()
                            }
                        }
                    }
                }
            }

            AnimatedVisibility(
                visible = model.error.value != null
            ) {
                ErrorBar(
                    message = model.error.value ?: "",
                    retry = {
                        model.retry()
                    },
                    canRetry = model.canRetry.value
                )
            }

            /*
             * AI Features shortcut stays immediately above the composer.
             */
            FeaturesShortcut(
                mode = model.mode.value,
                onClick = { showFeatures = true }
            )

            Composer(
                text = text,
                onTextChange = { text = it },
                selectedImage = selectedImage,
                onRemoveImage = {
                    selectedImage = null
                },
                onAttach = {
                    imagePicker.launch("image/*")
                },
                onMic = {
                    /*
                     * VoiceScreen is the dedicated full voice experience.
                     * The actual navigation can be wired by MainActivity.
                     */
                },
                onSend = {
                    if (
                        !model.streaming.value &&
                        (text.text.isNotBlank() || selectedImage != null)
                    ) {
                        model.send(
                            text = text.text,
                            imageDataUrl = selectedImage
                        )
                        text = TextFieldValue("")
                        selectedImage = null
                    }
                },
                enabled = !model.streaming.value
            )

            Spacer(
                modifier = Modifier
                    .windowInsetsPadding(WindowInsets.navigationBars)
                    .height(4.dp)
            )
        }
    }

    if (showFeatures) {
        FeatureHubSheet(
            activeMode = model.mode.value,
            onDismiss = {
                showFeatures = false
            },
            onSelect = { feature ->
                showFeatures = false

                if (feature.mode != null) {
                    model.setMode(feature.mode)
                }
            }
        )
    }

    if (showMenu) {
        ModalBottomSheet(
            onDismissRequest = {
                showMenu = false
            },
            containerColor = BqSurface
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 28.dp)
            ) {
                Text(
                    text = "BQ Sqwad AI",
                    color = BqText,
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.padding(
                        horizontal = 22.dp,
                        vertical = 12.dp
                    )
                )

                Divider(color = BqBorder)

                MenuRow(
                    icon = Icons.Default.History,
                    title = "Chat history",
                    onClick = {
                        showMenu = false
                        onHistory()
                    }
                )

                MenuRow(
                    icon = Icons.Default.Person,
                    title = "Profile",
                    onClick = {
                        showMenu = false
                        onProfile()
                    }
                )

                MenuRow(
                    icon = Icons.Default.Settings,
                    title = "Settings",
                    onClick = {
                        showMenu = false
                        onSettings()
                    }
                )

                MenuRow(
                    icon = Icons.Default.Add,
                    title = "New chat",
                    onClick = {
                        showMenu = false
                        model.startNewChat()
                        onNewChat()
                    }
                )
            }
        }
    }

    if (showImageError) {
        AlertDialog(
            onDismissRequest = {
                showImageError = false
            },
            title = {
                Text("Image couldn't be added")
            },
            text = {
                Text(
                    "Please choose a supported image smaller than 6 MB."
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showImageError = false
                    }
                ) {
                    Text("OK")
                }
            }
        )
    }
}

@Composable
private fun ChatTopBar(
    model: ChatViewModel,
    onHistory: () -> Unit,
    onNewChat: () -> Unit,
    onProfile: () -> Unit,
    onMenu: () -> Unit,
) {
    Surface(
        color = BqBackground,
        modifier = Modifier.fillMaxWidth()
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .height(68.dp)
                .padding(horizontal = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {

            Image(
                painter = androidx.compose.ui.res.painterResource(
                    id = R.drawable.bq_logo
                ),
                contentDescription = "BQ Sqwad",
                modifier = Modifier
                    .size(40.dp)
                    .clip(CircleShape),
                contentScale = ContentScale.Crop
            )

            Spacer(modifier = Modifier.width(10.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = "BQ Sqwad AI",
                    color = BqText,
                    fontSize = 17.sp,
                    fontWeight = FontWeight.Bold
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Box(
                        modifier = Modifier
                            .size(7.dp)
                            .clip(CircleShape)
                            .background(Color(0xFF39D98A))
                    )

                    Spacer(modifier = Modifier.width(5.dp))

                    Text(
                        text = model.mode.value.label,
                        color = BqMuted,
                        fontSize = 11.sp
                    )
                }
            }

            IconButton(onClick = onHistory) {
                Icon(
                    imageVector = Icons.Default.History,
                    contentDescription = "History",
                    tint = BqText
                )
            }

            IconButton(onClick = onNewChat) {
                Icon(
                    imageVector = Icons.Default.Add,
                    contentDescription = "New chat",
                    tint = BqText
                )
            }

            IconButton(onClick = onProfile) {
                Icon(
                    imageVector = Icons.Default.Person,
                    contentDescription = "Profile",
                    tint = BqText
                )
            }

            IconButton(onClick = onMenu) {
                Icon(
                    imageVector = Icons.Default.MoreVert,
                    contentDescription = "More",
                    tint = BqText
                )
            }
        }
    }
}

@Composable
private fun ActiveModeBanner(
    mode: AiMode,
    onOpenFeatures: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 4.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(BqSurface)
            .border(
                1.dp,
                BqBorder,
                RoundedCornerShape(14.dp)
            )
            .clickable { onOpenFeatures() }
            .padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(
            modifier = Modifier
                .size(8.dp)
                .clip(CircleShape)
                .background(BqBlueBright)
        )

        Spacer(modifier = Modifier.width(8.dp))

        Text(
            text = mode.label,
            color = BqText,
            fontWeight = FontWeight.SemiBold,
            fontSize = 13.sp,
            modifier = Modifier.weight(1f)
        )

        Text(
            text = "Change",
            color = BqBlueBright,
            fontSize = 12.sp,
            fontWeight = FontWeight.Bold
        )
    }
}

@Composable
private fun EmptyChatState(
    mode: AiMode,
    onFeatures: () -> Unit,
    onSuggestion: (String) -> Unit
) {
    Column(
        modifier = Modifier
            .fillMaxSize()
            .padding(horizontal = 24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {

        Image(
            painter = androidx.compose.ui.res.painterResource(
                id = R.drawable.bq_logo
            ),
            contentDescription = "BQ Sqwad AI",
            modifier = Modifier
                .size(82.dp)
                .clip(CircleShape),
            contentScale = ContentScale.Crop
        )

        Spacer(modifier = Modifier.height(18.dp))

        Text(
            text = when (mode) {
                AiMode.GENERAL -> "How can I help you?"
                else -> mode.label
            },
            color = BqText,
            fontSize = 26.sp,
            fontWeight = FontWeight.Bold
        )

        Spacer(modifier = Modifier.height(8.dp))

        Text(
            text = "The AI That Grows With You",
            color = BqMuted,
            fontSize = 14.sp
        )

        Spacer(modifier = Modifier.height(26.dp))

        Row(
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            SuggestionChip(
                text = "Explain something",
                onClick = {
                    onSuggestion("Explain something to me")
                }
            )

            SuggestionChip(
                text = "Help me create",
                onClick = {
                    onSuggestion("Help me create something")
                }
            )
        }

        Spacer(modifier = Modifier.height(10.dp))

        SuggestionChip(
            text = "Explore AI features",
            onClick = onFeatures
        )
    }
}

@Composable
private fun SuggestionChip(
    text: String,
    onClick: () -> Unit
) {
    Surface(
        modifier = Modifier.clickable { onClick() },
        shape = RoundedCornerShape(18.dp),
        color = BqSurface,
        border = androidx.compose.foundation.BorderStroke(
            1.dp,
            BqBorder
        )
    ) {
        Text(
            text = text,
            color = BqText,
            fontSize = 12.sp,
            modifier = Modifier.padding(
                horizontal = 13.dp,
                vertical = 9.dp
            )
        )
    }
}

@Composable
private fun FeaturesShortcut(
    mode: AiMode,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 14.dp, vertical = 5.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Surface(
            modifier = Modifier
                .clip(RoundedCornerShape(14.dp))
                .clickable { onClick() },
            color = BqSurface,
            shape = RoundedCornerShape(14.dp),
            border = androidx.compose.foundation.BorderStroke(
                1.dp,
                BqBorder
            )
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.padding(
                    horizontal = 13.dp,
                    vertical = 8.dp
                )
            ) {
                Icon(
                    imageVector = Icons.Default.MoreVert,
                    contentDescription = null,
                    tint = BqBlueBright,
                    modifier = Modifier.size(17.dp)
                )

                Spacer(modifier = Modifier.width(7.dp))

                Text(
                    text = if (mode == AiMode.GENERAL)
                        "AI Features"
                    else
                        "Features · ${mode.label}",
                    color = BqText,
                    fontSize = 12.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}

@Composable
private fun Composer(
    text: TextFieldValue,
    onTextChange: (TextFieldValue) -> Unit,
    selectedImage: String?,
    onRemoveImage: () -> Unit,
    onAttach: () -> Unit,
    onMic: () -> Unit,
    onSend: () -> Unit,
    enabled: Boolean
) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp)
    ) {

        if (selectedImage != null) {
            Box(
                modifier = Modifier
                    .padding(horizontal = 6.dp, vertical = 5.dp)
                    .size(88.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .border(
                        1.dp,
                        BqBorder,
                        RoundedCornerShape(14.dp)
                    )
            ) {
                AsyncImage(
                    model = selectedImage,
                    contentDescription = "Selected image",
                    modifier = Modifier.fillMaxSize(),
                    contentScale = ContentScale.Crop
                )

                IconButton(
                    onClick = onRemoveImage,
                    modifier = Modifier
                        .align(Alignment.TopEnd)
                        .size(28.dp)
                        .background(
                            Color.Black.copy(alpha = 0.65f),
                            CircleShape
                        )
                ) {
                    Icon(
                        imageVector = Icons.Default.Close,
                        contentDescription = "Remove image",
                        tint = Color.White,
                        modifier = Modifier.size(16.dp)
                    )
                }
            }
        }

        Surface(
            modifier = Modifier
                .fillMaxWidth()
                .border(
                    1.dp,
                    BqBorder,
                    RoundedCornerShape(24.dp)
                ),
            shape = RoundedCornerShape(24.dp),
            color = BqSurface
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(
                        start = 5.dp,
                        end = 6.dp,
                        top = 5.dp,
                        bottom = 5.dp
                    ),
                verticalAlignment = Alignment.Bottom
            ) {

                IconButton(
                    onClick = onAttach,
                    enabled = enabled
                ) {
                    Icon(
                        imageVector = Icons.Default.Add,
                        contentDescription = "Attach",
                        tint = BqText
                    )
                }

                BasicTextField(
                    value = text,
                    onValueChange = onTextChange,
                    modifier = Modifier
                        .weight(1f)
                        .padding(
                            horizontal = 7.dp,
                            vertical = 12.dp
                        ),
                    enabled = enabled,
                    maxLines = 6,
                    textStyle = TextStyle(
                        color = BqText,
                        fontSize = 15.sp
                    ),
                    decorationBox = { innerTextField ->
                        if (text.text.isEmpty()) {
                            Text(
                                text = "Message BQ Sqwad AI...",
                                color = BqMuted,
                                fontSize = 15.sp
                            )
                        }

                        innerTextField()
                    }
                )

                IconButton(
                    onClick = onMic,
                    enabled = enabled
                ) {
                    Icon(
                        imageVector = Icons.Default.Mic,
                        contentDescription = "Voice input",
                        tint = BqText
                    )
                }

                val canSend =
                    enabled &&
                    (text.text.isNotBlank() || selectedImage != null)

                Box(
                    modifier = Modifier
                        .size(43.dp)
                        .clip(CircleShape)
                        .background(
                            if (canSend) BqBlue else BqSurface2
                        )
                        .clickable(
                            enabled = canSend,
                            onClick = onSend
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        imageVector = if (canSend)
                            Icons.Default.ArrowUpward
                        else
                            Icons.Default.Stop,
                        contentDescription = "Send",
                        tint = if (canSend)
                            Color.White
                        else
                            BqMuted
                    )
                }
            }
        }

        Text(
            text = "BQ Sqwad AI can make mistakes. Check important information.",
            color = BqMuted,
            fontSize = 9.sp,
            modifier = Modifier
                .fillMaxWidth()
                .padding(
                    top = 5.dp,
                    bottom = 2.dp
                ),
            textAlign = androidx.compose.ui.text.style.TextAlign.Center
        )
    }
}

@Composable
private fun MessageBubble(
    message: ChatMessage,
    streaming: Boolean
) {
    val isUser = message.role == "user"

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = if (isUser)
            Alignment.End
        else
            Alignment.Start
    ) {

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = if (isUser)
                Arrangement.End
            else
                Arrangement.Start,
            verticalAlignment = Alignment.Top
        ) {

            if (!isUser) {
                Image(
                    painter = androidx.compose.ui.res.painterResource(
                        id = R.drawable.bq_logo
                    ),
                    contentDescription = "BQ Sqwad AI",
                    modifier = Modifier
                        .size(28.dp)
                        .clip(CircleShape),
                    contentScale = ContentScale.Crop
                )

                Spacer(modifier = Modifier.width(8.dp))
            }

            Surface(
                modifier = Modifier.fillMaxWidth(
                    fraction = if (isUser) 0.84f else 0.90f
                ),
                color = if (isUser)
                    BqBlue
                else
                    BqSurface,
                shape = RoundedCornerShape(
                    topStart = 18.dp,
                    topEnd = 18.dp,
                    bottomStart = if (isUser) 18.dp else 5.dp,
                    bottomEnd = if (isUser) 5.dp else 18.dp
                ),
                border = if (isUser) null else
                    androidx.compose.foundation.BorderStroke(
                        1.dp,
                        BqBorder
                    )
            ) {
                Column(
                    modifier = Modifier.padding(13.dp)
                ) {

                    if (message.imageDataUrl != null) {
                        AsyncImage(
                            model = message.imageDataUrl,
                            contentDescription = "Attached image",
                            modifier = Modifier
                                .fillMaxWidth()
                                .clip(RoundedCornerShape(12.dp)),
                            contentScale = ContentScale.FillWidth
                        )

                        if (message.text.isNotBlank()) {
                            Spacer(modifier = Modifier.height(9.dp))
                        }
                    }

                    if (message.text.isNotBlank()) {
                        Text(
                            text = message.text,
                            color = Color.White,
                            fontSize = 15.sp,
                            lineHeight = 22.sp
                        )
                    }

                    if (streaming) {
                        Spacer(modifier = Modifier.height(5.dp))

                        Box(
                            modifier = Modifier
                                .size(7.dp)
                                .clip(CircleShape)
                                .background(BqBlueBright)
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ThinkingIndicator() {
    val transition = rememberInfiniteTransition(
        label = "thinking"
    )

    val alpha by transition.animateFloat(
        initialValue = 0.25f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(650),
            repeatMode = RepeatMode.Reverse
        ),
        label = "thinkingAlpha"
    )

    Row(
        modifier = Modifier.padding(
            start = 38.dp,
            top = 2.dp
        ),
        verticalAlignment = Alignment.CenterVertically
    ) {
        repeat(3) {
            Box(
                modifier = Modifier
                    .padding(horizontal = 2.dp)
                    .size(6.dp)
                    .alpha(alpha)
                    .clip(CircleShape)
                    .background(BqBlueBright)
            )
        }

        Spacer(modifier = Modifier.width(7.dp))

        Text(
            text = "BQ Sqwad AI is thinking...",
            color = BqMuted,
            fontSize = 11.sp
        )
    }
}

@Composable
private fun ErrorBar(
    message: String,
    retry: () -> Unit,
    canRetry: Boolean
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                horizontal = 12.dp,
                vertical = 4.dp
            ),
        color = Color(0xFF24151A),
        shape = RoundedCornerShape(14.dp)
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = 12.dp,
                vertical = 9.dp
            ),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                text = message,
                color = Color(0xFFFFB4AB),
                fontSize = 11.sp,
                modifier = Modifier.weight(1f)
            )

            if (canRetry) {
                IconButton(
                    onClick = retry,
                    modifier = Modifier.size(34.dp)
                ) {
                    Icon(
                        imageVector = Icons.Default.Refresh,
                        contentDescription = "Retry",
                        tint = Color(0xFFFFB4AB)
                    )
                }
            }
        }
    }
}

@Composable
private fun MenuRow(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    onClick: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { onClick() }
            .padding(
                horizontal = 22.dp,
                vertical = 15.dp
            ),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Icon(
            imageVector = icon,
            contentDescription = null,
            tint = BqText,
            modifier = Modifier.size(22.dp)
        )

        Spacer(modifier = Modifier.width(16.dp))

        Text(
            text = title,
            color = BqText,
            fontSize = 15.sp
        )
    }
}
