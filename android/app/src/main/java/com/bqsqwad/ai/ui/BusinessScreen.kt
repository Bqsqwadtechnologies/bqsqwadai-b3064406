package com.bqsqwad.ai.ui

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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.Business
import androidx.compose.material.icons.outlined.Chat
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Inbox
import androidx.compose.material.icons.outlined.Knowledge
import androidx.compose.material.icons.outlined.People
import androidx.compose.material.icons.outlined.QueryStats
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.SmartToy
import androidx.compose.material.icons.outlined.SupportAgent
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.bqsqwad.ai.ui.theme.BqSqwadAiTheme

private data class BusinessChannel(
    val id: String,
    val name: String,
    val description: String,
    val available: Boolean
)

private data class BusinessTool(
    val title: String,
    val description: String
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BusinessScreen(
    onBack: () -> Unit,
    onConnectChannel: (String) -> Unit = {},
    onOpenKnowledge: () -> Unit = {},
    onOpenInbox: () -> Unit = {},
    onOpenCustomers: () -> Unit = {},
    onOpenAnalytics: () -> Unit = {},
    onOpenSettings: () -> Unit = {}
) {
    var autoReplyEnabled by remember { mutableStateOf(true) }

    val channels = remember {
        listOf(
            BusinessChannel(
                "whatsapp",
                "WhatsApp Business",
                "Automatically answer customer conversations.",
                true
            ),
            BusinessChannel(
                "facebook",
                "Facebook Messenger",
                "Handle customer messages with trained AI.",
                true
            ),
            BusinessChannel(
                "instagram",
                "Instagram",
                "Respond to supported business messages.",
                true
            ),
            BusinessChannel(
                "telegram",
                "Telegram",
                "Connect a business bot and automate replies.",
                true
            ),
            BusinessChannel(
                "email",
                "Business Email",
                "AI-assisted customer email handling.",
                true
            ),
            BusinessChannel(
                "website",
                "Website Chat",
                "Serve trained answers directly on your website.",
                true
            ),
            BusinessChannel(
                "sms",
                "SMS",
                "Automated customer communication through supported providers.",
                true
            )
        )
    }

    val tools = remember {
        listOf(
            BusinessTool(
                "Knowledge Vault",
                "Teach the AI your products, services, policies, FAQs and approved business information."
            ),
            BusinessTool(
                "Customer Inbox",
                "See conversations, AI responses, escalations and customer activity in one place."
            ),
            BusinessTool(
                "Customers & Leads",
                "Organize customers, leads, tags and important conversation context."
            ),
            BusinessTool(
                "Automation",
                "Let trained AI respond automatically while following your approved business rules."
            ),
            BusinessTool(
                "Intelligence",
                "Understand conversations, response performance, customer demand and business trends."
            )
        )
    }

    BqSqwadAiTheme {
        Scaffold(
            topBar = {
                TopAppBar(
                    title = {
                        Column {
                            Text(
                                text = "AI Business",
                                fontWeight = FontWeight.Bold
                            )
                            Text(
                                text = "Your business communication command center",
                                fontSize = 12.sp
                            )
                        }
                    },
                    navigationIcon = {
                        IconButton(onClick = onBack) {
                            Text(
                                text = "‹",
                                fontSize = 32.sp
                            )
                        }
                    },
                    actions = {
                        IconButton(onClick = onOpenSettings) {
                            Icon(
                                Icons.Outlined.Settings,
                                contentDescription = "Business settings"
                            )
                        }
                    }
                )
            }
        ) { padding ->

            LazyColumn(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(padding),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                contentPadding = androidx.compose.foundation.layout.PaddingValues(
                    start = 16.dp,
                    end = 16.dp,
                    top = 12.dp,
                    bottom = 28.dp
                )
            ) {

                item {
                    BusinessHeroCard()
                }

                item {
                    AutomationCard(
                        enabled = autoReplyEnabled,
                        onEnabledChange = {
                            autoReplyEnabled = it
                        }
                    )
                }

                item {
                    SectionTitle("Business workspace")
                }

                item {
                    WorkspaceGrid(
                        onOpenInbox = onOpenInbox,
                        onOpenKnowledge = onOpenKnowledge,
                        onOpenCustomers = onOpenCustomers,
                        onOpenAnalytics = onOpenAnalytics
                    )
                }

                item {
                    SectionTitle("Connect customer channels")
                }

                items(channels) { channel ->
                    ChannelCard(
                        channel = channel,
                        onClick = {
                            onConnectChannel(channel.id)
                        }
                    )
                }

                item {
                    SectionTitle("AI business tools")
                }

                items(tools) { tool ->
                    ToolCard(tool)
                }

                item {
                    BusinessSafetyCard()
                }
            }
        }
    }
}

@Composable
private fun BusinessHeroCard() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(28.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.primaryContainer
        )
    ) {
        Column(
            modifier = Modifier.padding(22.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Box(
                modifier = Modifier
                    .size(52.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.primary),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    Icons.Outlined.Business,
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.onPrimary
                )
            }

            Text(
                text = "Train once. Respond everywhere.",
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold
            )

            Text(
                text = "Connect your business channels and let BQ Sqwad AI use your approved business knowledge to automatically handle customer conversations.",
                style = MaterialTheme.typography.bodyLarge
            )

            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    Icons.Outlined.AutoAwesome,
                    contentDescription = null,
                    modifier = Modifier.size(18.dp)
                )

                Spacer(Modifier.width(8.dp))

                Text(
                    text = "Powered by your trained business knowledge",
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}

@Composable
private fun AutomationCard(
    enabled: Boolean,
    onEnabledChange: (Boolean) -> Unit
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp)
    ) {
        Column(
            modifier = Modifier.padding(18.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(
                            MaterialTheme.colorScheme.secondaryContainer
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Icon(
                        Icons.Outlined.SmartToy,
                        contentDescription = null
                    )
                }

                Spacer(Modifier.width(12.dp))

                Column(
                    modifier = Modifier.weight(1f)
                ) {
                    Text(
                        "Automatic AI replies",
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        if (enabled)
                            "AI can automatically respond using approved training."
                        else
                            "Automatic responses are paused.",
                        style = MaterialTheme.typography.bodySmall
                    )
                }

                androidx.compose.material3.Switch(
                    checked = enabled,
                    onCheckedChange = onEnabledChange
                )
            }

            if (enabled) {
                LinearProgressIndicator(
                    progress = { 1f },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(RoundedCornerShape(10.dp))
                )
            }
        }
    }
}

@Composable
private fun WorkspaceGrid(
    onOpenInbox: () -> Unit,
    onOpenKnowledge: () -> Unit,
    onOpenCustomers: () -> Unit,
    onOpenAnalytics: () -> Unit
) {
    Column(
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        WorkspaceCard(
            icon = Icons.Outlined.Inbox,
            title = "Inbox",
            description = "Conversations & AI replies",
            onClick = onOpenInbox
        )

        WorkspaceCard(
            icon = Icons.Outlined.Knowledge,
            title = "Knowledge Vault",
            description = "Train the business AI",
            onClick = onOpenKnowledge
        )

        WorkspaceCard(
            icon = Icons.Outlined.People,
            title = "Customers & Leads",
            description = "Customers, leads & context",
            onClick = onOpenCustomers
        )

        WorkspaceCard(
            icon = Icons.Outlined.QueryStats,
            title = "Intelligence",
            description = "Business analytics & insights",
            onClick = onOpenAnalytics
        )
    }
}

@Composable
private fun WorkspaceCard(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    title: String,
    description: String,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick),
        shape = RoundedCornerShape(20.dp)
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                icon,
                contentDescription = null,
                modifier = Modifier.size(28.dp)
            )

            Spacer(Modifier.width(14.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    title,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    description,
                    style = MaterialTheme.typography.bodySmall
                )
            }

            Text(
                "›",
                fontSize = 28.sp
            )
        }
    }
}

@Composable
private fun ChannelCard(
    channel: BusinessChannel,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(enabled = channel.available, onClick = onClick),
        shape = RoundedCornerShape(20.dp)
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(46.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.surfaceVariant),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    when (channel.id) {
                        "email" -> Icons.Outlined.Email
                        "website" -> Icons.Outlined.Chat
                        "whatsapp" -> Icons.Outlined.Chat
                        "facebook" -> Icons.Outlined.Groups
                        "instagram" -> Icons.Outlined.AutoAwesome
                        "telegram" -> Icons.Outlined.Chat
                        else -> Icons.Outlined.Chat
                    },
                    contentDescription = null
                )
            }

            Spacer(Modifier.width(14.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    channel.name,
                    fontWeight = FontWeight.Bold
                )
                Text(
                    channel.description,
                    style = MaterialTheme.typography.bodySmall
                )
            }

            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.primaryContainer
            ) {
                Text(
                    "Connect",
                    modifier = Modifier.padding(
                        horizontal = 12.dp,
                        vertical = 7.dp
                    ),
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Bold
                )
            }
        }
    }
}

@Composable
private fun ToolCard(
    tool: BusinessTool
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp)
    ) {
        Row(
            modifier = Modifier.padding(17.dp),
            verticalAlignment = Alignment.Top
        ) {
            Icon(
                Icons.Outlined.Tune,
                contentDescription = null,
                modifier = Modifier.size(24.dp)
            )

            Spacer(Modifier.width(14.dp))

            Column {
                Text(
                    tool.title,
                    fontWeight = FontWeight.Bold
                )

                Spacer(Modifier.height(4.dp))

                Text(
                    tool.description,
                    style = MaterialTheme.typography.bodyMedium
                )
            }
        }
    }
}

@Composable
private fun BusinessSafetyCard() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant
        )
    ) {
        Row(
            modifier = Modifier.padding(17.dp),
            verticalAlignment = Alignment.Top
        ) {
            Icon(
                Icons.Outlined.SupportAgent,
                contentDescription = null
            )

            Spacer(Modifier.width(12.dp))

            Column {
                Text(
                    "Human escalation",
                    fontWeight = FontWeight.Bold
                )

                Spacer(Modifier.height(4.dp))

                Text(
                    "Businesses can define when conversations should be handed to a human instead of being handled automatically."
                )
            }
        }
    }
}

@Composable
private fun SectionTitle(
    text: String
) {
    Text(
        text = text,
        style = MaterialTheme.typography.titleMedium,
        fontWeight = FontWeight.Bold,
        modifier = Modifier.padding(
            top = 6.dp,
            bottom = 2.dp
        )
    )
}
