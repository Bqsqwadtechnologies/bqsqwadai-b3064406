package com.bqsqwad.ai

import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Security
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Divider
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.launch
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun PaymentScreen(
    repository: PaymentRepository,
    onBack: () -> Unit = {}
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    var pricing by remember {
        mutableStateOf<PaymentPricing?>(null)
    }

    var selectedPlan by remember {
        mutableStateOf<PaymentPlan?>(null)
    }

    var preview by remember {
        mutableStateOf<PaymentPreview?>(null)
    }

    var loading by remember {
        mutableStateOf(true)
    }

    var previewLoading by remember {
        mutableStateOf(false)
    }

    var checkoutLoading by remember {
        mutableStateOf(false)
    }

    var errorMessage by remember {
        mutableStateOf<String?>(null)
    }

    var successMessage by remember {
        mutableStateOf<String?>(null)
    }

    /*
     * Load the server's current pricing.
     *
     * Prices remain completely server-authoritative.
     */
    LaunchedEffect(Unit) {
        loading = true
        errorMessage = null

        runCatching {
            repository.getPricing()
        }.onSuccess { result ->
            pricing = result

            if (selectedPlan == null) {
                selectedPlan = result.plans.firstOrNull { it.active }
            }
        }.onFailure {
            errorMessage =
                it.message ?: "Unable to load payment plans."
        }

        loading = false
    }

    /*
     * Whenever the selected plan changes, request the authoritative
     * payment preview from the server.
     */
    LaunchedEffect(selectedPlan?.id) {
        val plan = selectedPlan ?: return@LaunchedEffect

        previewLoading = true
        errorMessage = null

        runCatching {
            repository.previewPayment(plan.id)
        }.onSuccess {
            preview = it
        }.onFailure {
            preview = null
            errorMessage =
                it.message ?: "Unable to calculate the payment."
        }

        previewLoading = false
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background
    ) {
        Column(
            modifier = Modifier.fillMaxSize()
        ) {

            TopAppBar(
                title = {
                    Text(
                        text = "Secure Payment",
                        fontWeight = FontWeight.Bold
                    )
                },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(
                            imageVector = Icons.Default.ArrowBack,
                            contentDescription = "Back"
                        )
                    }
                },
                colors = TopAppBarDefaults.topAppBarColors(
                    containerColor = MaterialTheme.colorScheme.background
                )
            )

            if (loading) {
                Box(
                    modifier = Modifier.fillMaxSize(),
                    contentAlignment = Alignment.Center
                ) {
                    CircularProgressIndicator()
                }

                return@Surface
            }

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(
                        horizontal = 18.dp,
                        vertical = 8.dp
                    )
            ) {

                SecurePaymentHeader()

                Spacer(modifier = Modifier.height(20.dp))

                errorMessage?.let { message ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor =
                                MaterialTheme.colorScheme.errorContainer
                        )
                    ) {
                        Text(
                            text = message,
                            modifier = Modifier.padding(16.dp),
                            color =
                                MaterialTheme.colorScheme.onErrorContainer
                        )
                    }

                    Spacer(modifier = Modifier.height(16.dp))
                }

                successMessage?.let { message ->
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor =
                                MaterialTheme.colorScheme.primaryContainer
                        )
                    ) {
                        Row(
                            modifier = Modifier.padding(16.dp),
                            verticalAlignment =
                                Alignment.CenterVertically
                        ) {
                            Icon(
                                imageVector =
                                    Icons.Default.CheckCircle,
                                contentDescription = null
                            )

                            Spacer(modifier = Modifier.width(10.dp))

                            Text(text = message)
                        }
                    }

                    Spacer(modifier = Modifier.height(16.dp))
                }

                Text(
                    text = "Choose your plan",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(10.dp))

                pricing?.plans
                    ?.filter { it.active }
                    ?.forEach { plan ->

                        PaymentPlanCard(
                            plan = plan,
                            selected = selectedPlan?.id == plan.id,
                            onClick = {
                                if (!checkoutLoading) {
                                    selectedPlan = plan
                                    preview = null
                                    successMessage = null
                                    errorMessage = null
                                }
                            }
                        )

                        Spacer(modifier = Modifier.height(10.dp))
                    }

                Spacer(modifier = Modifier.height(10.dp))

                selectedPlan?.let { plan ->

                    Text(
                        text = "Payment summary",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold
                    )

                    Spacer(modifier = Modifier.height(10.dp))

                    PaymentSummaryCard(
                        plan = plan,
                        preview = preview,
                        loading = previewLoading
                    )
                }

                Spacer(modifier = Modifier.height(20.dp))

                Text(
                    text = "Supported payment methods",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = "Available payment methods are confirmed by the secure checkout.",
                    style = MaterialTheme.typography.bodyMedium,
                    color =
                        MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(12.dp))

                PaymentMethodsRow()

                Spacer(modifier = Modifier.height(20.dp))

                CurrencyConversionNotice()

                Spacer(modifier = Modifier.height(20.dp))

                Button(
                    onClick = {
                        val plan = selectedPlan ?: return@Button

                        if (checkoutLoading) {
                            return@Button
                        }

                        checkoutLoading = true
                        errorMessage = null
                        successMessage = null

                        /*
                         * Hosted checkout is initialized by the BQ Sqwad
                         * server. Android never talks directly to Paystack.
                         */
                        scope.launch {
                            runCatching {
                                repository.startCheckout(
                                    planId = plan.id,
                                    promoCode = null,
                                    autoRenew = false
                                )
                            }.onSuccess { session ->

                                val uri =
                                    PaystackService.checkoutUri(
                                        session.authorizationUrl
                                    )

                                if (uri == null) {
                                    errorMessage =
                                        "The secure checkout address is invalid."
                                } else {
                                    try {
                                        context.startActivity(
                                            Intent(
                                                Intent.ACTION_VIEW,
                                                uri
                                            )
                                        )
                                    } catch (e: Exception) {
                                        errorMessage =
                                            "Unable to open secure checkout."
                                    }
                                }

                            }.onFailure {
                                errorMessage =
                                    it.message
                                        ?: "Unable to start secure checkout."
                            }

                            checkoutLoading = false
                        }
                    },
                    enabled =
                        selectedPlan != null &&
                            !previewLoading &&
                            !checkoutLoading,
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(54.dp),
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors()
                ) {
                    if (checkoutLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(22.dp),
                            strokeWidth = 2.dp
                        )
                    } else {
                        Icon(
                            imageVector = Icons.Default.Lock,
                            contentDescription = null
                        )

                        Spacer(modifier = Modifier.width(8.dp))

                        Text(
                            text = "Continue to Secure Checkout",
                            fontWeight = FontWeight.Bold
                        )
                    }
                }

                Spacer(modifier = Modifier.height(14.dp))

                Text(
                    text = "You will complete payment on the secure payment provider checkout.",
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center,
                    style = MaterialTheme.typography.bodySmall,
                    color =
                        MaterialTheme.colorScheme.onSurfaceVariant
                )

                Spacer(modifier = Modifier.height(24.dp))

                SecurityInformation()

                Spacer(modifier = Modifier.height(30.dp))
            }
        }
    }
}


/* -------------------------------------------------------------------------- */
/* SECURITY HEADER                                                            */
/* -------------------------------------------------------------------------- */

@Composable
private fun SecurePaymentHeader() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp)
    ) {
        Column(
            modifier = Modifier.padding(20.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = Icons.Default.Security,
                    contentDescription = null,
                    modifier = Modifier.size(30.dp)
                )

                Spacer(modifier = Modifier.width(12.dp))

                Column {
                    Text(
                        text = "Secure checkout",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold
                    )

                    Text(
                        text = "Protected payment processing",
                        style = MaterialTheme.typography.bodyMedium,
                        color =
                            MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }

            Spacer(modifier = Modifier.height(14.dp))

            Text(
                text = "Your payment is processed through the secure payment provider. BQ Sqwad AI does not store your card details.",
                style = MaterialTheme.typography.bodyMedium
            )
        }
    }
}


/* -------------------------------------------------------------------------- */
/* PLAN CARD                                                                  */
/* -------------------------------------------------------------------------- */

@Composable
private fun PaymentPlanCard(
    plan: PaymentPlan,
    selected: Boolean,
    onClick: () -> Unit
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .then(
                if (selected) {
                    Modifier.border(
                        width = 2.dp,
                        color = MaterialTheme.colorScheme.primary,
                        shape = RoundedCornerShape(18.dp)
                    )
                } else {
                    Modifier
                }
            ),
        shape = RoundedCornerShape(18.dp),
        colors = CardDefaults.cardColors(
            containerColor =
                if (selected) {
                    MaterialTheme.colorScheme.primaryContainer
                } else {
                    MaterialTheme.colorScheme.surface
                }
        )
    ) {
        Column(
            modifier = Modifier.padding(18.dp)
        ) {

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement =
                    Arrangement.SpaceBetween,
                verticalAlignment =
                    Alignment.CenterVertically
            ) {
                Text(
                    text = plan.name,
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )

                if (plan.popular) {
                    Text(
                        text = "POPULAR",
                        modifier = Modifier
                            .clip(RoundedCornerShape(50))
                            .background(
                                MaterialTheme.colorScheme.primary
                            )
                            .padding(
                                horizontal = 10.dp,
                                vertical = 5.dp
                            ),
                        color =
                            MaterialTheme.colorScheme.onPrimary,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Bold
                    )
                }
            }

            if (plan.description.isNotBlank()) {
                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = plan.description,
                    style = MaterialTheme.typography.bodyMedium
                )
            }

            Spacer(modifier = Modifier.height(8.dp))

            plan.monthlyPriceUsd?.let { price ->
                Text(
                    text = "$${formatUsd(price)} / month",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold
                )
            }

            plan.yearlyPriceUsd?.let { price ->
                Text(
                    text = "$${formatUsd(price)} / year",
                    style = MaterialTheme.typography.bodyMedium
                )
            }

            plan.credits?.let { credits ->
                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = "$credits BQ credits",
                    style = MaterialTheme.typography.bodyMedium
                )
            }

            if (selected) {
                Spacer(modifier = Modifier.height(10.dp))

                Row(
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Icon(
                        imageVector = Icons.Default.CheckCircle,
                        contentDescription = null,
                        modifier = Modifier.size(20.dp)
                    )

                    Spacer(modifier = Modifier.width(7.dp))

                    Text(
                        text = "Selected",
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
    }
}


/* -------------------------------------------------------------------------- */
/* PAYMENT SUMMARY                                                            */
/* -------------------------------------------------------------------------- */

@Composable
private fun PaymentSummaryCard(
    plan: PaymentPlan,
    preview: PaymentPreview?,
    loading: Boolean
) {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp)
    ) {
        Column(
            modifier = Modifier.padding(18.dp)
        ) {

            Text(
                text = plan.name,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold
            )

            Spacer(modifier = Modifier.height(12.dp))

            Divider()

            Spacer(modifier = Modifier.height(12.dp))

            if (loading) {
                Row(
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    CircularProgressIndicator(
                        modifier = Modifier.size(20.dp),
                        strokeWidth = 2.dp
                    )

                    Spacer(modifier = Modifier.width(10.dp))

                    Text("Calculating secure payment amount…")
                }
            } else if (preview != null) {

                SummaryRow(
                    label = "Plan",
                    value = preview.planName ?: plan.name
                )

                preview.listedAmount?.let { amount ->
                    SummaryRow(
                        label = "Listed price",
                        value = buildAmountText(
                            currency = preview.listedCurrency,
                            amount = amount
                        )
                    )
                }

                preview.settlementAmount?.let { amount ->
                    SummaryRow(
                        label = "Payment currency",
                        value = buildAmountText(
                            currency = preview.settlementCurrency,
                            amount = amount
                        )
                    )
                }

                Spacer(modifier = Modifier.height(10.dp))

                Text(
                    text = "The final settlement amount is calculated securely by BQ Sqwad AI's payment server using the current configured conversion rules.",
                    style = MaterialTheme.typography.bodySmall,
                    color =
                        MaterialTheme.colorScheme.onSurfaceVariant
                )
            } else {
                Text(
                    text = "Select a plan to calculate your payment amount."
                )
            }
        }
    }
}


@Composable
private fun SummaryRow(
    label: String,
    value: String
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 5.dp),
        horizontalArrangement =
            Arrangement.SpaceBetween
    ) {
        Text(
            text = label,
            color =
                MaterialTheme.colorScheme.onSurfaceVariant
        )

        Text(
            text = value,
            fontWeight = FontWeight.SemiBold
        )
    }
}


/* -------------------------------------------------------------------------- */
/* PAYMENT METHODS                                                            */
/* -------------------------------------------------------------------------- */

@Composable
private fun PaymentMethodsRow() {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState()),
        horizontalArrangement =
            Arrangement.spacedBy(10.dp)
    ) {
        BqPaymentMethods.supportedPreview.forEach { method ->
            PaymentMethodLogo(
                id = method.id,
                name = method.name
            )
        }
    }
}


@Composable
private fun PaymentMethodLogo(
    id: String,
    name: String
) {
    val label = when (id.lowercase()) {
        "visa" -> "VISA"
        "mastercard" -> "MC"
        "verve" -> "VERVE"
        "amex" -> "AMEX"
        else -> name
    }

    Card(
        modifier = Modifier.width(105.dp),
        shape = RoundedCornerShape(14.dp)
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(12.dp),
            horizontalAlignment =
                Alignment.CenterHorizontally
        ) {
            Box(
                modifier = Modifier
                    .size(
                        width = 72.dp,
                        height = 42.dp
                    )
                    .clip(RoundedCornerShape(8.dp))
                    .background(
                        MaterialTheme.colorScheme.surfaceVariant
                    ),
                contentAlignment = Alignment.Center
            ) {
                Text(
                    text = label,
                    fontWeight = FontWeight.ExtraBold,
                    fontSize = 12.sp
                )
            }

            Spacer(modifier = Modifier.height(7.dp))

            Text(
                text = name,
                fontSize = 11.sp,
                textAlign = TextAlign.Center
            )
        }
    }
}


/* -------------------------------------------------------------------------- */
/* CURRENCY NOTICE                                                            */
/* -------------------------------------------------------------------------- */

@Composable
private fun CurrencyConversionNotice() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp)
    ) {
        Row(
            modifier = Modifier.padding(16.dp),
            verticalAlignment = Alignment.Top
        ) {
            Icon(
                imageVector = Icons.Default.Shield,
                contentDescription = null,
                modifier = Modifier.size(25.dp)
            )

            Spacer(modifier = Modifier.width(12.dp))

            Column {
                Text(
                    text = "USD to local settlement currency",
                    fontWeight = FontWeight.Bold
                )

                Spacer(modifier = Modifier.height(5.dp))

                Text(
                    text = "Your BQ Sqwad AI price is displayed in USD. Before checkout, the server calculates the applicable settlement amount in the supported Paystack settlement currency using the configured payment conversion.",
                    style = MaterialTheme.typography.bodySmall
                )

                Spacer(modifier = Modifier.height(6.dp))

                Text(
                    text = "You pay using the payment options made available by the secure checkout.",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.SemiBold
                )
            }
        }
    }
}


/* -------------------------------------------------------------------------- */
/* SECURITY INFORMATION                                                       */
/* -------------------------------------------------------------------------- */

@Composable
private fun SecurityInformation() {
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(18.dp)
    ) {
        Column(
            modifier = Modifier.padding(18.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    imageVector = Icons.Default.Lock,
                    contentDescription = null
                )

                Spacer(modifier = Modifier.width(10.dp))

                Text(
                    text = "Your payment is protected",
                    fontWeight = FontWeight.Bold
                )
            }

            Spacer(modifier = Modifier.height(12.dp))

            SecurityPoint(
                "Payment verification happens on the server."
            )

            SecurityPoint(
                "BQ Sqwad AI does not expose payment credentials to the app."
            )

            SecurityPoint(
                "Your account is credited only after successful server-side verification."
            )
        }
    }
}


@Composable
private fun SecurityPoint(
    text: String
) {
    Row(
        modifier = Modifier.padding(vertical = 5.dp),
        verticalAlignment = Alignment.Top
    ) {
        Icon(
            imageVector = Icons.Default.CheckCircle,
            contentDescription = null,
            modifier = Modifier.size(18.dp)
        )

        Spacer(modifier = Modifier.width(8.dp))

        Text(
            text = text,
            style = MaterialTheme.typography.bodySmall
        )
    }
}


/* -------------------------------------------------------------------------- */
/* HELPERS                                                                    */
/* -------------------------------------------------------------------------- */

private fun formatUsd(value: Double): String {
    return String.format(
        Locale.US,
        "%.2f",
        value
    )
}

private fun formatAmount(value: Double): String {
    return String.format(
        Locale.US,
        "%.2f",
        value
    )
}

private fun buildAmountText(
    currency: String?,
    amount: Double
): String {
    val safeCurrency =
        currency?.takeIf { it.isNotBlank() } ?: ""

    return if (safeCurrency.isBlank()) {
        formatAmount(amount)
    } else {
        "$safeCurrency ${formatAmount(amount)}"
    }
}