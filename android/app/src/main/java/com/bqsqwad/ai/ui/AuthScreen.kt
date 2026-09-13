package com.bqsqwad.ai.ui

import android.app.Activity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CheckCircle
import androidx.compose.material.icons.filled.Email
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Visibility
import androidx.compose.material.icons.filled.VisibilityOff
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.text.input.VisualTransformation
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.bqsqwad.ai.BuildConfig
import com.bqsqwad.ai.R
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.GoogleAuthProvider

/**
 * Professional native authentication screen for BQ Sqwad AI.
 *
 * Uses the same Firebase Authentication project as the website.
 *
 * Supported:
 * - Email/password sign in
 * - Email/password account creation
 * - Google sign in
 * - Password reset
 *
 * Public API intentionally remains:
 *     AuthScreen(onSignedIn: () -> Unit)
 */
@Composable
fun AuthScreen(
    onSignedIn: () -> Unit,
) {
    val context = LocalContext.current
    val auth = remember { FirebaseAuth.getInstance() }

    var creating by remember { mutableStateOf(false) }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var passwordVisible by remember { mutableStateOf(false) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    var successMessage by remember { mutableStateOf<String?>(null) }

    /*
     * Google OAuth configuration.
     *
     * This deliberately uses BuildConfig.GOOGLE_WEB_CLIENT_ID.
     * Do not place a private API key or secret in the Android app.
     */
    val googleClient = remember {
        val clientId = BuildConfig.GOOGLE_WEB_CLIENT_ID

        if (clientId.isBlank()) {
            null
        } else {
            GoogleSignIn.getClient(
                context,
                GoogleSignInOptions.Builder(
                    GoogleSignInOptions.DEFAULT_SIGN_IN
                )
                    .requestIdToken(clientId)
                    .requestEmail()
                    .build()
            )
        }
    }

    /*
     * Google sign-in result.
     */
    val googleLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.StartActivityForResult()
    ) { result ->

        if (result.resultCode != Activity.RESULT_OK) {
            busy = false
            return@rememberLauncherForActivityResult
        }

        try {
            val account =
                GoogleSignIn
                    .getSignedInAccountFromIntent(result.data)
                    .getResult(ApiException::class.java)

            val idToken = account.idToken

            if (idToken.isNullOrBlank()) {
                busy = false
                message = "Google sign-in could not get your account token. Please try again."
                return@rememberLauncherForActivityResult
            }

            val credential =
                GoogleAuthProvider.getCredential(idToken, null)

            auth.signInWithCredential(credential)
                .addOnSuccessListener {
                    busy = false
                    message = null
                    successMessage = "Signed in successfully."
                    onSignedIn()
                }
                .addOnFailureListener {
                    busy = false
                    message = friendlyFirebaseMessage(
                        it.message,
                        "Google sign-in failed. Please try again."
                    )
                }

        } catch (e: ApiException) {
            busy = false

            message = when (e.statusCode) {
                12501 -> "Google sign-in was cancelled."
                12500 -> "Google sign-in configuration needs attention."
                else -> "Google sign-in did not complete. Please try again."
            }
        } catch (e: Exception) {
            busy = false
            message = "Google sign-in did not complete. Please try again."
        }
    }

    val backgroundBrush = Brush.verticalGradient(
        colors = listOf(
            Color(0xFF030712),
            Color(0xFF071426),
            Color(0xFF030712),
        )
    )

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = Color(0xFF030712),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(backgroundBrush)
        ) {
            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .navigationBarsPadding()
                    .padding(horizontal = 22.dp, vertical = 28.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {

                Spacer(Modifier.height(14.dp))

                /*
                 * BQ Sqwad logo.
                 */
                Box(
                    modifier = Modifier
                        .size(94.dp)
                        .clip(RoundedCornerShape(26.dp))
                        .background(Color(0xFF071B35)),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(
                        painter = painterResource(R.drawable.bq_logo),
                        contentDescription = "BQ Sqwad AI",
                        modifier = Modifier
                            .size(76.dp)
                            .clip(RoundedCornerShape(20.dp)),
                        contentScale = ContentScale.Fit,
                    )
                }

                Spacer(Modifier.height(20.dp))

                Text(
                    text = "BQ Sqwad AI",
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.Bold,
                    color = Color.White,
                    letterSpacing = (-0.5).sp,
                )

                Spacer(Modifier.height(7.dp))

                Text(
                    text = "The AI That Grows With You",
                    style = MaterialTheme.typography.bodyMedium,
                    color = Color(0xFF9FB3C8),
                    textAlign = TextAlign.Center,
                )

                Spacer(Modifier.height(28.dp))

                /*
                 * Main authentication card.
                 */
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(26.dp),
                    color = Color(0xFF081321),
                    tonalElevation = 4.dp,
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                    ) {

                        Text(
                            text = if (creating) {
                                "Create your account"
                            } else {
                                "Welcome back"
                            },
                            style = MaterialTheme.typography.headlineSmall,
                            fontWeight = FontWeight.Bold,
                            color = Color.White,
                        )

                        Spacer(Modifier.height(7.dp))

                        Text(
                            text = if (creating) {
                                "Create your BQ Sqwad AI account and start exploring."
                            } else {
                                "Sign in to continue to your BQ Sqwad AI experience."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = Color(0xFF91A4B8),
                        )

                        Spacer(Modifier.height(22.dp))

                        /*
                         * Email.
                         */
                        OutlinedTextField(
                            value = email,
                            onValueChange = {
                                email = it
                                message = null
                                successMessage = null
                            },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = !busy,
                            singleLine = true,
                            label = {
                                Text("Email address")
                            },
                            placeholder = {
                                Text("you@example.com")
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Default.Email,
                                    contentDescription = null,
                                )
                            },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Email,
                                imeAction = ImeAction.Next,
                            ),
                            shape = RoundedCornerShape(16.dp),
                        )

                        Spacer(Modifier.height(13.dp))

                        /*
                         * Password.
                         */
                        OutlinedTextField(
                            value = password,
                            onValueChange = {
                                password = it
                                message = null
                                successMessage = null
                            },
                            modifier = Modifier.fillMaxWidth(),
                            enabled = !busy,
                            singleLine = true,
                            label = {
                                Text("Password")
                            },
                            placeholder = {
                                Text("Enter your password")
                            },
                            leadingIcon = {
                                Icon(
                                    imageVector = Icons.Default.Lock,
                                    contentDescription = null,
                                )
                            },
                            trailingIcon = {
                                IconButton(
                                    onClick = {
                                        passwordVisible = !passwordVisible
                                    },
                                    enabled = !busy,
                                ) {
                                    Icon(
                                        imageVector = if (passwordVisible) {
                                            Icons.Default.VisibilityOff
                                        } else {
                                            Icons.Default.Visibility
                                        },
                                        contentDescription = if (passwordVisible) {
                                            "Hide password"
                                        } else {
                                            "Show password"
                                        },
                                    )
                                }
                            },
                            visualTransformation = if (passwordVisible) {
                                VisualTransformation.None
                            } else {
                                PasswordVisualTransformation()
                            },
                            keyboardOptions = KeyboardOptions(
                                keyboardType = KeyboardType.Password,
                                imeAction = ImeAction.Done,
                            ),
                            keyboardActions = KeyboardActions(
                                onDone = {
                                    if (!busy) {
                                        performEmailAuth(
                                            auth = auth,
                                            creating = creating,
                                            email = email,
                                            password = password,
                                            onBusy = { busy = it },
                                            onMessage = {
                                                message = it
                                                successMessage = null
                                            },
                                            onSuccess = {
                                                successMessage = "Signed in successfully."
                                                message = null
                                                onSignedIn()
                                            },
                                        )
                                    }
                                }
                            ),
                            shape = RoundedCornerShape(16.dp),
                        )

                        if (!creating) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End,
                            ) {
                                TextButton(
                                    onClick = {
                                        if (busy) return@TextButton

                                        val cleanEmail = email.trim()

                                        if (cleanEmail.isBlank()) {
                                            message = "Enter your email address first."
                                            successMessage = null
                                            return@TextButton
                                        }

                                        busy = true
                                        message = null
                                        successMessage = null

                                        auth.sendPasswordResetEmail(cleanEmail)
                                            .addOnSuccessListener {
                                                busy = false
                                                message = null
                                                successMessage =
                                                    "Password reset email sent. Check your inbox."
                                            }
                                            .addOnFailureListener {
                                                busy = false
                                                message = friendlyFirebaseMessage(
                                                    it.message,
                                                    "Unable to send the reset email."
                                                )
                                            }
                                    },
                                    enabled = !busy,
                                ) {
                                    Text("Forgot password?")
                                }
                            }
                        }

                        /*
                         * Error / success messages.
                         */
                        message?.let {
                            Spacer(Modifier.height(6.dp))

                            Text(
                                text = it,
                                modifier = Modifier.fillMaxWidth(),
                                color = MaterialTheme.colorScheme.error,
                                style = MaterialTheme.typography.bodySmall,
                            )
                        }

                        successMessage?.let {
                            Spacer(Modifier.height(6.dp))

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Icon(
                                    imageVector = Icons.Default.CheckCircle,
                                    contentDescription = null,
                                    tint = Color(0xFF55D68A),
                                    modifier = Modifier.size(18.dp),
                                )

                                Spacer(Modifier.width(8.dp))

                                Text(
                                    text = it,
                                    color = Color(0xFF55D68A),
                                    style = MaterialTheme.typography.bodySmall,
                                )
                            }
                        }

                        Spacer(Modifier.height(18.dp))

                        /*
                         * Primary email button.
                         */
                        Button(
                            onClick = {
                                performEmailAuth(
                                    auth = auth,
                                    creating = creating,
                                    email = email,
                                    password = password,
                                    onBusy = { busy = it },
                                    onMessage = {
                                        message = it
                                        successMessage = null
                                    },
                                    onSuccess = {
                                        successMessage = if (creating) {
                                            "Account created successfully."
                                        } else {
                                            "Signed in successfully."
                                        }
                                        message = null
                                        onSignedIn()
                                    },
                                )
                            },
                            enabled = !busy,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(54.dp),
                            shape = RoundedCornerShape(16.dp),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = Color(0xFF1565C0),
                                contentColor = Color.White,
                            ),
                        ) {
                            if (busy) {
                                CircularProgressIndicator(
                                    modifier = Modifier.size(21.dp),
                                    strokeWidth = 2.dp,
                                    color = Color.White,
                                )
                            } else {
                                Text(
                                    text = if (creating) {
                                        "Create account"
                                    } else {
                                        "Sign in"
                                    },
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                        }

                        Spacer(Modifier.height(18.dp))

                        /*
                         * Divider.
                         */
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            HorizontalDivider(
                                modifier = Modifier.weight(1f),
                                color = Color(0xFF203044),
                            )

                            Text(
                                text = "  OR  ",
                                color = Color(0xFF71849A),
                                style = MaterialTheme.typography.labelSmall,
                            )

                            HorizontalDivider(
                                modifier = Modifier.weight(1f),
                                color = Color(0xFF203044),
                            )
                        }

                        Spacer(Modifier.height(18.dp))

                        /*
                         * Google sign-in.
                         */
                        OutlinedButton(
                            onClick = {
                                val client = googleClient

                                if (client == null) {
                                    message =
                                        "Google sign-in is not configured for this app yet. You can use email and password."
                                    successMessage = null
                                    return@OutlinedButton
                                }

                                busy = true
                                message = null
                                successMessage = null

                                client.signOut()
                                    .addOnCompleteListener {
                                        googleLauncher.launch(client.signInIntent)
                                    }
                            },
                            enabled = !busy,
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(54.dp),
                            shape = RoundedCornerShape(16.dp),
                        ) {
                            Text(
                                text = "Continue with Google",
                                fontWeight = FontWeight.SemiBold,
                            )
                        }

                        Spacer(Modifier.height(20.dp))

                        /*
                         * Sign in/create account switch.
                         */
                        HorizontalDivider(
                            color = Color(0xFF172638),
                        )

                        Spacer(Modifier.height(14.dp))

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = if (creating) {
                                    "Already have an account?"
                                } else {
                                    "New to BQ Sqwad AI?"
                                },
                                color = Color(0xFF879AAF),
                                style = MaterialTheme.typography.bodyMedium,
                            )

                            TextButton(
                                onClick = {
                                    if (!busy) {
                                        creating = !creating
                                        message = null
                                        successMessage = null
                                        password = ""
                                    }
                                },
                                enabled = !busy,
                            ) {
                                Text(
                                    text = if (creating) {
                                        "Sign in"
                                    } else {
                                        "Create account"
                                    },
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }

                Spacer(Modifier.height(22.dp))

                /*
                 * Trust / privacy statement.
                 */
                Text(
                    text = "Your account is secured with Firebase Authentication.",
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center,
                    color = Color(0xFF60758B),
                    style = MaterialTheme.typography.labelSmall,
                )

                Spacer(Modifier.height(8.dp))

                Text(
                    text = "BQ Sqwad Technologies",
                    modifier = Modifier.fillMaxWidth(),
                    textAlign = TextAlign.Center,
                    color = Color(0xFF43576C),
                    style = MaterialTheme.typography.labelSmall,
                )

                Spacer(Modifier.height(12.dp))
            }
        }
    }
}

/**
 * Performs Firebase email authentication without introducing another
 * authentication/backend system.
 */
private fun performEmailAuth(
    auth: FirebaseAuth,
    creating: Boolean,
    email: String,
    password: String,
    onBusy: (Boolean) -> Unit,
    onMessage: (String) -> Unit,
    onSuccess: () -> Unit,
) {
    val cleanEmail = email.trim()

    if (cleanEmail.isBlank()) {
        onMessage("Enter your email address.")
        return
    }

    if (!android.util.Patterns.EMAIL_ADDRESS.matcher(cleanEmail).matches()) {
        onMessage("Enter a valid email address.")
        return
    }

    if (password.length < 6) {
        onMessage("Your password must be at least 6 characters.")
        return
    }

    onBusy(true)
    onMessage("")

    val task = if (creating) {
        auth.createUserWithEmailAndPassword(
            cleanEmail,
            password,
        )
    } else {
        auth.signInWithEmailAndPassword(
            cleanEmail,
            password,
        )
    }

    task
        .addOnSuccessListener {
            onBusy(false)
            onSuccess()
        }
        .addOnFailureListener {
            onBusy(false)
            onMessage(
                friendlyFirebaseMessage(
                    it.message,
                    if (creating) {
                        "Account creation failed. Please try again."
                    } else {
                        "Sign in failed. Please check your details and try again."
                    }
                )
            )
        }
}

/**
 * Converts common Firebase authentication errors into messages that are
 * useful to a normal user instead of exposing raw technical errors.
 */
private fun friendlyFirebaseMessage(
    raw: String?,
    fallback: String,
): String {
    val text = raw.orEmpty().lowercase()

    return when {
        "email address is already in use" in text ||
            "email-already-in-use" in text ->
            "An account already exists with this email. Try signing in instead."

        "password is invalid" in text ||
            "invalid-credential" in text ||
            "wrong-password" in text ->
            "The email or password is incorrect."

        "no user record" in text ||
            "user-not-found" in text ->
            "No account was found with this email."

        "badly formatted" in text ||
            "invalid-email" in text ->
            "Please enter a valid email address."

        "network" in text ->
            "Network connection problem. Check your internet and try again."

        "too many requests" in text ||
            "too-many-requests" in text ->
            "Too many attempts. Please wait a little and try again."

        "weak password" in text ||
            "password should be at least" in text ->
            "Choose a stronger password with at least 6 characters."

        "account disabled" in text ||
            "user-disabled" in text ->
            "This account has been disabled. Please contact support."

        else -> fallback
    }
}
