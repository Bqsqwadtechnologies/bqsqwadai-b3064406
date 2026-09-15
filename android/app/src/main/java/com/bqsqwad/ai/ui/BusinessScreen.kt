package com.bqsqwad.ai.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material3.AlertDialog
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
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.bqsqwad.ai.business.BusinessChannelConnection
import com.bqsqwad.ai.business.BusinessChannelType
import com.bqsqwad.ai.business.BusinessConnectionStatus
import com.bqsqwad.ai.business.BusinessConversation
import com.bqsqwad.ai.business.BusinessUiState
import com.bqsqwad.ai.business.BusinessViewModel

/**
 * AI Business — every control on this screen calls the same BQ Sqwad
 * Business backend the website uses. Nothing here is simulated: when a
 * channel is not wired on the server it is shown as unavailable.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BusinessScreen(
    onBack: () -> Unit,
    model: BusinessViewModel = viewModel()
) {
    val state by model.uiState.collectAsStateWithLifecycle()

    LaunchedEffect(Unit) { model.load() }

    var telegramSheet by remember { mutableStateOf(false) }
    var knowledgeSheet by remember { mutableStateOf(false) }
    var assistantSheet by remember { mutableStateOf(false) }
    var testSheet by remember { mutableStateOf(false) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            text = "AI Business",
                            fontWeight = FontWeight.SemiBold
                        )
                        Text(
                            text = "Train once. Respond everywhere.",
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme
                                .onSurfaceVariant
                        )
                    }
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.Outlined.ArrowBack,
                            contentDescription = "Back"
                        )
                    }
                },
                actions = {
                    IconButton(onClick = { model.refresh() }) {
                        Icon(
                            imageVector = Icons.Outlined.Refresh,
                            contentDescription = "Refresh"
                        )
                    }
                }
            )
        }
    ) { padding ->

        if (state.loading && state.workspace == null) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                contentAlignment = Alignment.Center
            ) {
                CircularProgressIndicator()
            }
            return@Scaffold
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {

            state.error?.let { message ->
                item {
                    BusinessNotice(
                        title = "Something went wrong",
                        body = message,
                        actionLabel = "Try again",
                        onAction = { model.refresh() }
                    )
                }
            }

            state.actionMessage?.let { message ->
                item {
                    BusinessNotice(
                        title = "Done",
                        body = message,
                        actionLabel = "Dismiss",
                        onAction = { model.clearMessage() }
                    )
                }
            }

            item { BusinessPlanCard(state) }

            item { BusinessAutomationCard(state, model) }

            item {
                BusinessSection(
                    title = "Assistants",
                    subtitle = if (state.assistants.isEmpty()) {
                        "Create your business assistant to begin."
                    } else {
                        "Trained assistants answering your customers."
                    }
                ) {
                    state.assistants.forEach { assistant ->
                        BusinessRow(
                            title = assistant.name,
                            body = if (assistant.enabled) {
                                "Active · ${assistant.messagesUsed} messages used"
                            } else {
                                "Paused"
                            }
                        )
                    }

                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Button(
                            onClick = { assistantSheet = true }
                        ) { Text("New assistant") }

                        OutlinedButton(
                            enabled = state.primaryAssistant != null,
                            onClick = { testSheet = true }
                        ) { Text("Test reply") }
                    }
                }
            }

            item {
                BusinessSection(
                    title = "Channels",
                    subtitle = "Connect the places your customers message you."
                ) {}
            }

            items(BusinessChannelType.entries.toList()) { type ->
                val connection = state.channels
                    .firstOrNull { it.type == type }

                BusinessChannelCard(
                    type = type,
                    connection = connection,
                    busy = state.busyAction == "connect" ||
                        state.busyAction == "disconnect",
                    onConnect = {
                        if (type == BusinessChannelType.TELEGRAM) {
                            telegramSheet = true
                        }
                    },
                    onDisconnect = { channelId ->
                        model.disconnectChannel(channelId)
                    }
                )
            }

            item {
                BusinessSection(
                    title = "Knowledge Vault",
                    subtitle = "Only approved information is used in replies."
                ) {
                    if (state.knowledgeSources.isEmpty()) {
                        Text(
                            text = "No business knowledge added yet.",
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme
                                .onSurfaceVariant
                        )
                    }

                    state.knowledgeSources.forEach { source ->
                        BusinessRow(
                            title = source.title,
                            body = "${source.type} · ${source.chars} characters",
                            actionLabel = "Remove",
                            onAction = {
                                model.removeKnowledge(source.id)
                            }
                        )
                    }

                    Button(onClick = { knowledgeSheet = true }) {
                        Text("Add knowledge")
                    }
                }
            }

            item {
                BusinessSection(
                    title = "Customer inbox",
                    subtitle = "${state.conversations.size} conversations"
                ) {
                    if (state.conversations.isEmpty()) {
                        Text(
                            text = "No customer conversations yet.",
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme
                                .onSurfaceVariant
                        )
                    }
                }
            }

            items(state.conversations) { conversation ->
                BusinessConversationCard(
                    conversation = conversation,
                    onOpen = { model.openConversation(conversation.id) },
                    onResolve = {
                        model.setConversationResolved(
                            conversation.id,
                            !conversation.resolved
                        )
                    }
                )
            }

            item {
                BusinessSection(
                    title = "Customers & leads",
                    subtitle = "${state.customers.size} captured records"
                ) {
                    if (state.customers.isEmpty()) {
                        Text(
                            text = "No leads captured yet.",
                            fontSize = 13.sp,
                            color = MaterialTheme.colorScheme
                                .onSurfaceVariant
                        )
                    }

                    state.customers.forEach { customer ->
                        BusinessRow(
                            title = customer.name ?: "Customer",
                            body = listOfNotNull(
                                customer.email,
                                customer.phone,
                                customer.note
                            ).joinToString(" · ")
                                .ifBlank { "No contact details" }
                        )
                    }
                }
            }

            item {
                BusinessSection(
                    title = "Intelligence",
                    subtitle = "Live figures from your workspace."
                ) {
                    val workspace = state.workspace

                    BusinessRow(
                        title = "Conversations",
                        body = "${workspace?.totalConversations ?: 0} total"
                    )
                    BusinessRow(
                        title = "Resolution rate",
                        body = "${workspace?.resolutionRate ?: 0}%"
                    )
                    BusinessRow(
                        title = "Messages this period",
                        body = "${workspace?.messagesThisPeriod ?: 0}"
                    )
                    BusinessRow(
                        title = "Bookings",
                        body = "${workspace?.bookings ?: 0}"
                    )
                }
            }
        }
    }

    if (telegramSheet) {
        BusinessInputDialog(
            title = "Connect Telegram",
            body = "Paste the bot token from BotFather. It is stored " +
                "securely on the BQ Sqwad server, never on this phone.",
            label = "Bot token",
            confirmLabel = "Connect",
            onDismiss = { telegramSheet = false },
            onConfirm = { token ->
                telegramSheet = false
                model.connectTelegram(token)
            }
        )
    }

    if (assistantSheet) {
        BusinessInputDialog(
            title = "New assistant",
            body = "Give your assistant a name. You can refine its " +
                "greeting and knowledge afterwards.",
            label = "Assistant name",
            confirmLabel = "Create",
            onDismiss = { assistantSheet = false },
            onConfirm = { name ->
                assistantSheet = false
                model.createAssistant(
                    name,
                    "Hello! How can I help you today?",
                    "Helpful, accurate and professional."
                )
            }
        )
    }

    if (knowledgeSheet) {
        BusinessInputDialog(
            title = "Add business knowledge",
            body = "Paste the text your assistant should rely on.",
            label = "Knowledge text",
            confirmLabel = "Save",
            onDismiss = { knowledgeSheet = false },
            onConfirm = { content ->
                knowledgeSheet = false
                model.addKnowledge(
                    content.take(60).ifBlank { "Business note" },
                    "text",
                    content
                )
            }
        )
    }

    if (testSheet) {
        BusinessInputDialog(
            title = "Test your assistant",
            body = "Send a sample customer question.",
            label = "Message",
            confirmLabel = "Send",
            onDismiss = { testSheet = false },
            onConfirm = { message ->
                testSheet = false
                model.testAssistant(message)
            }
        )
    }

    state.testReply?.let { reply ->
        AlertDialog(
            onDismissRequest = { model.clearTestReply() },
            title = { Text("Assistant reply") },
            text = { Text(reply) },
            confirmButton = {
                TextButton(onClick = { model.clearTestReply() }) {
                    Text("Close")
                }
            }
        )
    }

    state.openConversationId?.let {
        BusinessConversationDialog(state, model)
    }
}

@Composable
private fun BusinessPlanCard(state: BusinessUiState) {
    val workspace = state.workspace

    Card(
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant
        )
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text(
                text = workspace?.businessName ?: "Your business",
                fontWeight = FontWeight.SemiBold,
                fontSize = 18.sp
            )

            Text(
                text = when {
                    workspace == null -> "Business workspace unavailable."
                    workspace.planActive ->
                        "${workspace.planName ?: "Business"} plan active"
                    else -> "No active Business plan"
                },
                fontSize = 13.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            workspace?.planPrice?.let { price ->
                Text(
                    text = "${workspace.currency} " +
                        "${price.toLong()} per month",
                    fontSize = 13.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            if (workspace != null && !workspace.planActive) {
                Text(
                    text = "Subscribe on bqsqwadai.com to unlock " +
                        "automatic customer replies.",
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
private fun BusinessAutomationCard(
    state: BusinessUiState,
    model: BusinessViewModel
) {
    Card(shape = RoundedCornerShape(18.dp)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = "Automatic AI replies",
                    fontWeight = FontWeight.Medium
                )
                Text(
                    text = if (state.automationEnabled) {
                        "Your assistant answers customers automatically."
                    } else {
                        "Replies are paused. Your team answers manually."
                    },
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            Switch(
                checked = state.automationEnabled,
                enabled = state.primaryAssistant != null &&
                    state.busyAction != "automation",
                onCheckedChange = { model.setAutomationEnabled(it) }
            )
        }
    }
}

@Composable
private fun BusinessChannelCard(
    type: BusinessChannelType,
    connection: BusinessChannelConnection?,
    busy: Boolean,
    onConnect: () -> Unit,
    onDisconnect: (String) -> Unit
) {
    val selfServe = type == BusinessChannelType.TELEGRAM

    Card(shape = RoundedCornerShape(16.dp)) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = type.displayName,
                    fontWeight = FontWeight.Medium
                )
                Text(
                    text = when {
                        connection?.status ==
                            BusinessConnectionStatus.CONNECTED ->
                            "Connected"
                        connection?.status ==
                            BusinessConnectionStatus.CONNECTING ->
                            "Finishing setup"
                        connection?.status ==
                            BusinessConnectionStatus.ERROR ->
                            connection.errorMessage
                                ?: "Connection error"
                        selfServe -> "Not connected"
                        else ->
                            "Set this channel up on bqsqwadai.com"
                    },
                    fontSize = 12.sp,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }

            if (connection != null) {
                OutlinedButton(
                    enabled = !busy,
                    onClick = { onDisconnect(connection.id) }
                ) { Text("Disconnect") }
            } else if (selfServe) {
                Button(
                    enabled = !busy,
                    onClick = onConnect
                ) { Text("Connect") }
            }
        }
    }
}

@Composable
private fun BusinessConversationCard(
    conversation: BusinessConversation,
    onOpen: () -> Unit,
    onResolve: () -> Unit
) {
    Card(shape = RoundedCornerShape(16.dp)) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text(
                text = conversation.customerName ?: "Customer",
                fontWeight = FontWeight.Medium
            )
            Text(
                text = conversation.preview
                    .ifBlank { "No messages yet." },
                fontSize = 13.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            Text(
                text = (conversation.channel?.displayName
                    ?: conversation.channelId) +
                    " · ${conversation.messageCount} messages" +
                    if (conversation.resolved) " · resolved" else "",
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )

            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Button(onClick = onOpen) { Text("Open") }
                OutlinedButton(onClick = onResolve) {
                    Text(
                        if (conversation.resolved) {
                            "Reopen"
                        } else {
                            "Resolve"
                        }
                    )
                }
            }
        }
    }
}

@Composable
private fun BusinessConversationDialog(
    state: BusinessUiState,
    model: BusinessViewModel
) {
    var reply by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = { model.closeConversation() },
        title = { Text("Conversation") },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                if (state.busyAction == "inbox") {
                    CircularProgressIndicator()
                }

                state.openMessages.takeLast(12).forEach { message ->
                    Text(
                        text = "${message.role}: ${message.text}",
                        fontSize = 13.sp
                    )
                }

                OutlinedTextField(
                    value = reply,
                    onValueChange = { reply = it },
                    label = { Text("Reply as a human") },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            TextButton(
                enabled = reply.isNotBlank() &&
                    state.busyAction != "reply",
                onClick = {
                    model.replyToConversation(reply)
                    reply = ""
                }
            ) { Text("Send") }
        },
        dismissButton = {
            TextButton(onClick = { model.closeConversation() }) {
                Text("Close")
            }
        }
    )
}

@Composable
private fun BusinessInputDialog(
    title: String,
    body: String,
    label: String,
    confirmLabel: String,
    onDismiss: () -> Unit,
    onConfirm: (String) -> Unit
) {
    var value by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column(
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(text = body, fontSize = 13.sp)

                OutlinedTextField(
                    value = value,
                    onValueChange = { value = it },
                    label = { Text(label) },
                    modifier = Modifier.fillMaxWidth()
                )
            }
        },
        confirmButton = {
            TextButton(
                enabled = value.isNotBlank(),
                onClick = { onConfirm(value.trim()) }
            ) { Text(confirmLabel) }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) { Text("Cancel") }
        }
    )
}

@Composable
private fun BusinessSection(
    title: String,
    subtitle: String,
    content: @Composable ColumnContent
) {
    Card(shape = RoundedCornerShape(18.dp)) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Text(text = title, fontWeight = FontWeight.SemiBold)
            Text(
                text = subtitle,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            content()
        }
    }
}

private typealias ColumnContent = () -> Unit

@Composable
private fun BusinessRow(
    title: String,
    body: String,
    actionLabel: String? = null,
    onAction: (() -> Unit)? = null
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(text = title, fontSize = 14.sp)
            Text(
                text = body,
                fontSize = 12.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }

        if (actionLabel != null && onAction != null) {
            TextButton(onClick = onAction) { Text(actionLabel) }
        }
    }
}

@Composable
private fun BusinessNotice(
    title: String,
    body: String,
    actionLabel: String,
    onAction: () -> Unit
) {
    Card(
        shape = RoundedCornerShape(16.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Text(text = title, fontWeight = FontWeight.Medium)
            Text(
                text = body,
                fontSize = 13.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            TextButton(onClick = onAction) { Text(actionLabel) }
        }
    }
}
