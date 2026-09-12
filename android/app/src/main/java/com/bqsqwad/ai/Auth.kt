package com.bqsqwad.ai

import android.content.Context
import android.content.Intent
import com.google.android.gms.auth.api.signin.GoogleSignIn
import com.google.android.gms.auth.api.signin.GoogleSignInClient
import com.google.android.gms.auth.api.signin.GoogleSignInOptions
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthInvalidCredentialsException
import com.google.firebase.auth.FirebaseAuthInvalidUserException
import com.google.firebase.auth.FirebaseAuthRecentLoginRequiredException
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import com.google.firebase.auth.FirebaseAuthWeakPasswordException
import com.google.firebase.auth.FirebaseUser
import com.google.firebase.auth.GoogleAuthProvider
import com.google.firebase.auth.EmailAuthProvider
import kotlinx.coroutines.tasks.await

/**
 * The single BQ Sqwad AI authentication surface for the native app.
 *
 * It uses the same Firebase project (and therefore the same accounts, credits
 * and history) as bqsqwadai.com. Firebase persists the session on disk itself,
 * so a signed-in user stays signed in across app restarts; the app never stores
 * a password or token of its own.
 */
object Auth {

    /** Thrown when the user backs out of the Google account chooser. */
    class Cancelled : Exception("cancelled")

    val auth: FirebaseAuth get() = FirebaseAuth.getInstance()

    val user: FirebaseUser? get() = auth.currentUser

    /**
     * True when this build knows the project's OAuth *web* client id, which is
     * what Firebase requires to exchange a Google ID token. It comes from
     * google-services.json (client_type 3) or BQ_GOOGLE_WEB_CLIENT_ID.
     */
    val googleConfigured: Boolean get() = BuildConfig.GOOGLE_WEB_CLIENT_ID.isNotBlank()

    fun googleClient(context: Context): GoogleSignInClient? {
        if (!googleConfigured) return null
        val options = GoogleSignInOptions.Builder(GoogleSignInOptions.DEFAULT_SIGN_IN)
            .requestIdToken(BuildConfig.GOOGLE_WEB_CLIENT_ID)
            .requestEmail()
            .build()
        return GoogleSignIn.getClient(context, options)
    }

    /**
     * Completes Google sign-in from the chooser result. Signing in with an
     * existing Google identity returns the existing BQ Sqwad AI account; a first
     * sign-in creates it. Either way the caller gets a live Firebase user.
     */
    suspend fun completeGoogle(data: Intent?): FirebaseUser {
        val account = try {
            GoogleSignIn.getSignedInAccountFromIntent(data).await()
        } catch (e: ApiException) {
            throw mapGoogleFailure(e)
        }
        val idToken = account.idToken
            ?: throw Exception("Google did not return a sign-in token. Check that this app's SHA-1 fingerprint is registered in BQ Sqwad AI's Firebase project.")
        val credential = GoogleAuthProvider.getCredential(idToken, null)
        val result = auth.signInWithCredential(credential).await()
        return result.user ?: throw Exception("Sign-in did not complete. Please try again.")
    }

    suspend fun signInWithEmail(email: String, password: String): FirebaseUser {
        val result = auth.signInWithEmailAndPassword(email.trim(), password).await()
        return result.user ?: throw Exception("Sign-in did not complete. Please try again.")
    }

    suspend fun createWithEmail(email: String, password: String): FirebaseUser {
        val result = auth.createUserWithEmailAndPassword(email.trim(), password).await()
        return result.user ?: throw Exception("Account creation did not complete. Please try again.")
    }

    suspend fun sendPasswordReset(email: String) {
        auth.sendPasswordResetEmail(email.trim()).await()
    }

    /**
     * Signs out of Firebase and of Google Play services, so the next sign-in
     * shows the account chooser again instead of silently reusing the last one.
     */
    suspend fun signOut(context: Context) {
        runCatching { googleClient(context)?.signOut()?.await() }
        auth.signOut()
    }

    /**
     * Deletes the account. Firebase requires a recent sign-in for this, so the
     * caller may be asked to confirm with Google or a password first.
     */
    suspend fun deleteAccount(context: Context, password: String?) {
        val current = user ?: throw Exception("You are not signed in.")
        try {
            current.delete().await()
        } catch (e: FirebaseAuthRecentLoginRequiredException) {
            val email = current.email
            if (!password.isNullOrBlank() && !email.isNullOrBlank()) {
                current.reauthenticate(EmailAuthProvider.getCredential(email, password)).await()
                current.delete().await()
            } else {
                throw NeedsReauth()
            }
        }
        runCatching { googleClient(context)?.signOut()?.await() }
        auth.signOut()
    }

    /** Signals that the user must confirm who they are before deletion. */
    class NeedsReauth : Exception("reauth")

    private fun mapGoogleFailure(e: ApiException): Exception = when (e.statusCode) {
        CommonStatusCodes.CANCELED, GoogleSignInStatus.CANCELLED -> Cancelled()
        CommonStatusCodes.NETWORK_ERROR -> Exception("No connection. Check your internet and try again.")
        GoogleSignInStatus.DEVELOPER_ERROR -> Exception(
            "Google sign-in is not configured for this app build yet. Its SHA-1 fingerprint and OAuth client id must be registered in BQ Sqwad AI's Firebase project.",
        )
        else -> Exception("Google sign-in failed (code ${e.statusCode}). Please try again.")
    }

    private object GoogleSignInStatus {
        const val CANCELLED = 12501
        const val DEVELOPER_ERROR = 10
    }

    /** Turns a Firebase failure into something a person can act on. */
    fun message(error: Throwable): String = when (error) {
        is Cancelled -> "Sign-in cancelled."
        is FirebaseAuthWeakPasswordException -> "Use a longer password — at least 6 characters."
        is FirebaseAuthUserCollisionException -> "An account already exists with that email. Sign in instead."
        is FirebaseAuthInvalidUserException -> "No account found with that email."
        is FirebaseAuthInvalidCredentialsException -> "That email or password is not correct."
        else -> error.localizedMessage ?: "Something went wrong. Please try again."
    }
}
