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
    // The shell loads the real, published application.
    url: "https://bqsqwadai.com",
    cleartext: false,
    androidScheme: "https",
    hostname: "bqsqwadai.com",
  },
  plugins: {
    SplashScreen: {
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
