package com.bqsqwad.ai.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Business
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.Groups
import androidx.compose.material.icons.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.MenuBook
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Speed
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.bqsqwad.ai.AiFeature
import com.bqsqwad.ai.AiMode
import com.bqsqwad.ai.AI_FEATURES

private val FeatureBackground = Color(0xFF050B16)
private val FeatureSurface = Color(0xFF0B1424)
private val FeatureSurface2 = Color(0xFF101D30)
private val FeatureBorder = Color(0xFF1C2B40)
private val FeatureText = Color(0xFFF4F7FB)
private val FeatureMuted = Color(0xFF91A0B5)
private val FeatureBlue = Color(0xFF42A5F5)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun FeatureHubSheet(
    activeMode: AiMode,
    onDismiss: () -> Unit,
    onSelect: (AiFeature) -> Unit,
) {
    val sheetState = rememberModalBottomSheetState(
        skipPartiallyExpanded = true
    )

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = FeatureBackground,
        contentColor = FeatureText,
        dragHandle = {
            Box(
                modifier = Modifier
                    .padding(top = 10.dp)
                    .size(
                        width = 42.dp,
                        height = 4.dp
                    )
                    .clip(RoundedCornerShape(4.dp))
                    .background(FeatureBorder)
            )
        }
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp)
        ) {

            FeatureHeader(
                onClose = onDismiss
            )

            ActiveFeatureBanner(
                mode = activeMode
            )

            Spacer(modifier = Modifier.height(14.dp))

            LazyColumn(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                FEATURE_CATEGORIES.forEach { category ->

                    item {
                        Text(
                            text = category,
                            color = FeatureMuted,
                            fontSize = 11.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(
                                start = 4.dp,
                                top = 8.dp,
                                bottom = 4.dp
                            )
                        )
                    }

                    items(
                        count = AI_FEATURES.count {
                            it.category == category
                        }
                    ) { index ->

                        val feature = AI_FEATURES
                            .filter { it.category == category }[index]

                        FeatureRow(
                            feature = feature,
                            active = feature.mode == activeMode,
                            onClick = {
                                onSelect(feature)
                            }
                        )
                    }
                }

                item {
                    Spacer(modifier = Modifier.height(24.dp))
                }
            }
        }
    }
}

@Composable
private fun FeatureHeader(
    onClose: () -> Unit
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(
                top = 8.dp,
                bottom = 12.dp
            ),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Column(
            modifier = Modifier.weight(1f)
        ) {
            Text(
                text = "AI Features",
                color = FeatureText,
                fontSize = 23.sp,
                fontWeight = FontWeight.Bold
            )

            Spacer(modifier = Modifier.height(3.dp))

            Text(
                text = "Explore the BQ Sqwad AI ecosystem",
                color = FeatureMuted,
                fontSize = 12.sp
            )
        }

        IconButton(
            onClick = onClose
        ) {
            Icon(
                imageVector = Icons.Default.Close,
                contentDescription = "Close",
                tint = FeatureText
            )
        }
    }
}

@Composable
private fun ActiveFeatureBanner(
    mode: AiMode
) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp),
        color = FeatureSurface,
        border = androidx.compose.foundation.BorderStroke(
            1.dp,
            FeatureBorder
        )
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = 14.dp,
                vertical = 12.dp
            ),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Box(
                modifier = Modifier
                    .size(10.dp)
                    .clip(CircleShape)
                    .background(FeatureBlue)
            )

            Spacer(modifier = Modifier.size(10.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Text(
                    text = "Current mode",
                    color = FeatureMuted,
                    fontSize = 10.sp
                )

                Text(
                    text = mode.label,
                    color = FeatureText,
                    fontSize = 14.sp,
                    fontWeight = FontWeight.SemiBold
                )
            }

            Text(
                text = "ACTIVE",
                color = FeatureBlue,
                fontSize = 9.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
private fun FeatureRow(
    feature: AiFeature,
    active: Boolean,
    onClick: () -> Unit
) {
    val icon = featureIcon(feature.mode)

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(17.dp))
            .clickable { onClick() },
        color = if (active)
            Color(0xFF102B48)
        else
            FeatureSurface,
        shape = RoundedCornerShape(17.dp),
        border = androidx.compose.foundation.BorderStroke(
            1.dp,
            if (active)
                Color(0xFF245B8D)
            else
                FeatureBorder
        )
    ) {
        Row(
            modifier = Modifier.padding(
                horizontal = 14.dp,
                vertical = 13.dp
            ),
            verticalAlignment = Alignment.CenterVertically
        ) {

            Box(
                modifier = Modifier
                    .size(43.dp)
                    .clip(RoundedCornerShape(13.dp))
                    .background(
                        if (active)
                            Color(0xFF174B78)
                        else
                            FeatureSurface2
                    ),
                contentAlignment = Alignment.Center
            ) {
                Icon(
                    imageVector = icon,
                    contentDescription = null,
                    tint = FeatureBlue,
                    modifier = Modifier.size(21.dp)
                )
            }

            Spacer(modifier = Modifier.size(12.dp))

            Column(
                modifier = Modifier.weight(1f)
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(
                        text = feature.name,
                        color = FeatureText,
                        fontSize = 14.sp,
                        fontWeight = FontWeight.SemiBold
                    )

                    if (active) {
                        Spacer(modifier = Modifier.size(7.dp))

                        Text(
                            text = "ON",
                            color = FeatureBlue,
                            fontSize = 8.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                Spacer(modifier = Modifier.height(3.dp))

                Text(
                    text = feature.description,
                    color = FeatureMuted,
                    fontSize = 11.sp,
                    lineHeight = 15.sp
                )
            }

            Icon(
                imageVector = Icons.Default.KeyboardArrowRight,
                contentDescription = null,
                tint = FeatureMuted,
                modifier = Modifier.size(21.dp)
            )
        }
    }
}

private fun featureIcon(
    mode: AiMode?
): ImageVector {
    return when (mode) {
        AiMode.LIVE_VOICE -> Icons.Default.Mic
        AiMode.LIVE_CAMERA -> Icons.Default.CameraAlt
        AiMode.BUSINESS -> Icons.Default.Business
        AiMode.LIFEMATTERS -> Icons.Default.Favorite
        AiMode.LEARNING -> Icons.Default.MenuBook
        AiMode.COMPANION -> Icons.Default.Groups
        AiMode.TRUTHGUARD -> Icons.Default.Security
        AiMode.FRONTIER -> Icons.Default.Speed
        AiMode.STUDIO -> Icons.Default.Videocam
        AiMode.GENERAL -> Icons.Default.AutoAwesome
        null -> Icons.Default.Star
    }
}
