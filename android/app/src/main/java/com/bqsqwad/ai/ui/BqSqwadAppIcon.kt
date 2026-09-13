package com.bqsqwad.ai.ui

import android.content.pm.PackageManager
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.graphics.drawable.toBitmap

@Composable
fun BqSqwadAppIcon(
    modifier: Modifier = Modifier
) {
    val context = LocalContext.current

    val iconBitmap = runCatching {
        val applicationInfo =
            context.packageManager.getApplicationInfo(
                context.packageName,
                PackageManager.GET_META_DATA
            )

        applicationInfo
            .loadIcon(context.packageManager)
            .toBitmap(
                width = 512,
                height = 512
            )
            .asImageBitmap()
    }.getOrNull()

    if (iconBitmap != null) {
        Image(
            bitmap = iconBitmap,
            contentDescription = "BQ Sqwad AI",
            modifier = modifier.size(170.dp)
        )
    }
}
