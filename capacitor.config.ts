import type { CapacitorConfig } from "@capacitor/cli";

/**
 * Native Android shell for BQ Sqwad AI.
 *
 * BQ Sqwad AI is a server-rendered application: chat, AI models, credits and
 * payments all run through server functions. A native shell therefore loads the
 * live production site inside the Android WebView instead of bundling a stale
 * static copy — the web app keeps working exactly as it does today, and the
 * native layer only adds real device capabilities on top of it.
 *
 * `native-shell/` is the offline fallback page shown when the device has no
 * connection; it is never the primary experience.
 */
const config: CapacitorConfig = {
  appId: "com.bqsqwad.ai",
  appName: "BQ Sqwad AI",
  webDir: "native-shell",
  android: {
    allowMixedContent: false,
    backgroundColor: "#000000",
  },
  server: {
    // The app opens straight into the chat screen — never the marketing page.
    url: "https://bqsqwadai.com/chat",
    cleartext: false,
    androidScheme: "https",
    hostname: "bqsqwadai.com",
  },
  plugins: {
    SplashScreen: {
      // No branding screen: the app goes straight to chat on launch.
      launchShowDuration: 0,
      launchAutoHide: true,
      backgroundColor: "#000000",
      showSpinner: false,
      androidSplashResourceName: "splash",
    },
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
  },
};

export default config;
