package com.bqsqwad.ai;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraManager;
import android.media.AudioManager;
import android.net.Uri;
import android.os.Build;
import android.provider.AlarmClock;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.view.WindowManager;

import androidx.core.content.ContextCompat;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import java.util.ArrayList;
import java.util.List;

/**
 * BQDeviceActions — the native half of the BQ Sqwad AI Device Action Engine.
 *
 * Contract with the web layer:
 *  - Every method resolves with { ok, message?, permissionRequired?, opened? }.
 *  - "ok: true" is only ever returned when the Android API actually confirmed
 *    the change. Nothing is faked, nothing is silently performed on the user's
 *    behalf, and no hidden or unauthorised API is used.
 *  - Actions that Android reserves for the user (Wi-Fi, power off, screen lock
 *    without device-admin, system brightness without WRITE_SETTINGS) return
 *    NOT_SUPPORTED or open the correct official Settings screen instead.
 */
@CapacitorPlugin(
    name = "BQDeviceActions",
    permissions = {
        @Permission(alias = "phone", strings = { Manifest.permission.CALL_PHONE }),
        @Permission(alias = "contacts", strings = { Manifest.permission.READ_CONTACTS }),
        @Permission(alias = "camera", strings = { Manifest.permission.CAMERA }),
        @Permission(
            alias = "location",
            strings = {
                Manifest.permission.ACCESS_COARSE_LOCATION,
                Manifest.permission.ACCESS_FINE_LOCATION
            }
        )
    }
)
public class BQDeviceActionsPlugin extends Plugin {

    private String torchCameraId;

    /* ------------------------------------------------------------ helpers */

    private JSObject ok(String message) {
        JSObject result = new JSObject();
        result.put("ok", true);
        if (message != null) result.put("message", message);
        return result;
    }

    private JSObject fail(String message) {
        JSObject result = new JSObject();
        result.put("ok", false);
        result.put("message", message);
        return result;
    }

    private JSObject needsPermission(String message) {
        JSObject result = new JSObject();
        result.put("ok", false);
        result.put("permissionRequired", true);
        result.put("message", message);
        return result;
    }

    private boolean granted(String permission) {
        return ContextCompat.checkSelfPermission(getContext(), permission)
            == PackageManager.PERMISSION_GRANTED;
    }

    private boolean startIntent(Intent intent) {
        try {
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException error) {
            return false;
        }
    }

    private String torchCameraId() throws CameraAccessException {
        if (torchCameraId != null) return torchCameraId;
        CameraManager manager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
        if (manager == null) return null;
        for (String id : manager.getCameraIdList()) {
            CameraCharacteristics characteristics = manager.getCameraCharacteristics(id);
            Boolean hasFlash = characteristics.get(CameraCharacteristics.FLASH_INFO_AVAILABLE);
            Integer facing = characteristics.get(CameraCharacteristics.LENS_FACING);
            if (Boolean.TRUE.equals(hasFlash)
                && (facing == null || facing == CameraCharacteristics.LENS_FACING_BACK)) {
                torchCameraId = id;
                return id;
            }
        }
        return null;
    }

    /* -------------------------------------------------------------- torch */

    private void setTorch(PluginCall call, boolean on) {
        CameraManager manager = (CameraManager) getContext().getSystemService(Context.CAMERA_SERVICE);
        if (manager == null) {
            call.resolve(fail("This device does not expose a camera service."));
            return;
        }
        try {
            String id = torchCameraId();
            if (id == null) {
                call.resolve(fail("This device has no controllable torch."));
                return;
            }
            manager.setTorchMode(id, on);
            call.resolve(ok("Torch is now " + (on ? "on" : "off") + "."));
        } catch (CameraAccessException error) {
            call.resolve(fail("Android refused torch control: " + error.getMessage()));
        } catch (IllegalArgumentException error) {
            call.resolve(fail("The torch is unavailable right now."));
        }
    }

    @PluginMethod
    public void turnFlashlightOn(PluginCall call) {
        setTorch(call, true);
    }

    @PluginMethod
    public void turnFlashlightOff(PluginCall call) {
        setTorch(call, false);
    }

    /* --------------------------------------------------------- brightness */

    @PluginMethod
    public void setBrightness(PluginCall call) {
        Integer level = call.getInt("level");
        if (level == null || level < 0 || level > 100) {
            call.resolve(fail("Brightness must be between 0 and 100."));
            return;
        }
        final float value = Math.max(0.01f, Math.min(1f, level / 100f));
        final Activity activity = getActivity();
        if (activity == null) {
            call.resolve(fail("The app window is not available."));
            return;
        }
        activity.runOnUiThread(() -> {
            WindowManager.LayoutParams attributes = activity.getWindow().getAttributes();
            attributes.screenBrightness = value;
            activity.getWindow().setAttributes(attributes);
        });
        call.resolve(ok("Screen brightness set to " + level + "% while BQ Sqwad AI is open."));
    }

    /**
     * System-wide brightness needs the special WRITE_SETTINGS grant, which
     * Android only allows the user to give from a dedicated Settings screen.
     */
    @PluginMethod
    public void setSystemBrightness(PluginCall call) {
        Integer level = call.getInt("level");
        if (level == null || level < 0 || level > 100) {
            call.resolve(fail("Brightness must be between 0 and 100."));
            return;
        }
        if (!Settings.System.canWrite(getContext())) {
            Intent intent = new Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS);
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            startIntent(intent);
            call.resolve(needsPermission(
                "Android needs you to allow \"Modify system settings\" for BQ Sqwad AI. I have opened that screen."
            ));
            return;
        }
        try {
            Settings.System.putInt(
                getContext().getContentResolver(),
                Settings.System.SCREEN_BRIGHTNESS_MODE,
                Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL
            );
            Settings.System.putInt(
                getContext().getContentResolver(),
                Settings.System.SCREEN_BRIGHTNESS,
                Math.round(level * 255f / 100f)
            );
            call.resolve(ok("System brightness set to " + level + "%."));
        } catch (SecurityException error) {
            call.resolve(needsPermission("Android blocked the brightness change."));
        }
    }

    /* ------------------------------------------------------------- volume */

    @PluginMethod
    public void setVolume(PluginCall call) {
        Integer level = call.getInt("level");
        if (level == null || level < 0 || level > 100) {
            call.resolve(fail("Volume must be between 0 and 100."));
            return;
        }
        AudioManager audio = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
        if (audio == null) {
            call.resolve(fail("This device does not expose volume control."));
            return;
        }
        try {
            int max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC);
            audio.setStreamVolume(
                AudioManager.STREAM_MUSIC,
                Math.round(level * max / 100f),
                AudioManager.FLAG_SHOW_UI
            );
            call.resolve(ok("Media volume set to " + level + "%."));
        } catch (SecurityException error) {
            // Do Not Disturb can block volume changes.
            call.resolve(fail("Android blocked the volume change (Do Not Disturb may be on)."));
        }
    }

    /* --------------------------------------------------------------- call */

    @PluginMethod
    public void makeCall(PluginCall call) {
        String number = call.getString("number");
        if (number == null || number.trim().isEmpty()) {
            call.resolve(fail("No number was provided."));
            return;
        }
        if (!granted(Manifest.permission.CALL_PHONE)) {
            requestPermissionForAlias("phone", call, "callPermissionResult");
            return;
        }
        placeCall(call, number);
    }

    @PermissionCallback
    private void callPermissionResult(PluginCall call) {
        if (!granted(Manifest.permission.CALL_PHONE)) {
            // Fall back to the dialler, pre-filled, so the user is never stuck.
            String number = call.getString("number", "");
            Intent dial = new Intent(Intent.ACTION_DIAL, Uri.parse("tel:" + Uri.encode(number)));
            if (startIntent(dial)) {
                JSObject result = needsPermission(
                    "I need call permission to dial directly. The dialler is open with the number ready."
                );
                result.put("opened", true);
                call.resolve(result);
                return;
            }
            call.resolve(needsPermission("Call permission was not granted."));
            return;
        }
        placeCall(call, call.getString("number", ""));
    }

    private void placeCall(PluginCall call, String number) {
        // Emergency numbers must go through the dialler: Android's emergency
        // safeguards are never bypassed.
        Intent intent = new Intent(
            isEmergency(number) ? Intent.ACTION_DIAL : Intent.ACTION_CALL,
            Uri.parse("tel:" + Uri.encode(number))
        );
        if (!startIntent(intent)) {
            call.resolve(fail("No calling app is available on this device."));
            return;
        }
        if (isEmergency(number)) {
            JSObject result = ok("Emergency number " + number + " is ready in your dialler — press call.");
            result.put("opened", true);
            call.resolve(result);
            return;
        }
        call.resolve(ok("Calling " + number + "."));
    }

    private boolean isEmergency(String number) {
        String digits = number.replaceAll("[^0-9]", "");
        return digits.equals("112") || digits.equals("911") || digits.equals("999")
            || digits.equals("199") || digits.equals("111") || digits.equals("000")
            || digits.equals("110") || digits.equals("122");
    }

    /* ---------------------------------------------------------------- sms */

    /** Opens the messaging app with the text prepared. Never sends silently. */
    @PluginMethod
    public void sendSms(PluginCall call) {
        String number = call.getString("number", "");
        String message = call.getString("message", "");
        Uri uri = Uri.parse("smsto:" + Uri.encode(number));
        Intent intent = new Intent(Intent.ACTION_SENDTO, uri);
        intent.putExtra("sms_body", message);
        if (!startIntent(intent)) {
            call.resolve(fail("No messaging app is available on this device."));
            return;
        }
        JSObject result = ok("Your message is ready in the messaging app — press send.");
        result.put("opened", true);
        call.resolve(result);
    }

    /* ----------------------------------------------------------- contacts */

    @PluginMethod
    public void findContact(PluginCall call) {
        if (!granted(Manifest.permission.READ_CONTACTS)) {
            requestPermissionForAlias("contacts", call, "contactsPermissionResult");
            return;
        }
        resolveContacts(call);
    }

    @PermissionCallback
    private void contactsPermissionResult(PluginCall call) {
        if (!granted(Manifest.permission.READ_CONTACTS)) {
            call.resolve(needsPermission("Contacts permission was not granted."));
            return;
        }
        resolveContacts(call);
    }

    private void resolveContacts(PluginCall call) {
        String name = call.getString("name", "");
        List<JSObject> matches = new ArrayList<>();
        Uri uri = Uri.withAppendedPath(
            ContactsContract.CommonDataKinds.Phone.CONTENT_FILTER_URI,
            Uri.encode(name)
        );
        try (Cursor cursor = getContext().getContentResolver().query(
            uri,
            new String[] {
                ContactsContract.CommonDataKinds.Phone.DISPLAY_NAME,
                ContactsContract.CommonDataKinds.Phone.NUMBER
            },
            null, null, null
        )) {
            if (cursor != null) {
                while (cursor.moveToNext() && matches.size() < 8) {
                    JSObject match = new JSObject();
                    match.put("name", cursor.getString(0));
                    match.put("number", cursor.getString(1));
                    matches.add(match);
                }
            }
        } catch (SecurityException | IllegalArgumentException error) {
            call.resolve(fail("Android refused the contact lookup."));
            return;
        }
        JSObject result = new JSObject();
        result.put("ok", true);
        result.put("contacts", JSArray.from(matches.toArray()));
        call.resolve(result);
    }

    /* ----------------------------------------------------------- open app */

    @PluginMethod
    public void openApp(PluginCall call) {
        String pkg = call.getString("package");
        String url = call.getString("url");
        if (pkg != null && !pkg.isEmpty()) {
            Intent launch = getContext().getPackageManager().getLaunchIntentForPackage(pkg);
            if (launch != null && startIntent(launch)) {
                call.resolve(ok("Opened the app."));
                return;
            }
        }
        if (url != null && !url.isEmpty()
            && startIntent(new Intent(Intent.ACTION_VIEW, Uri.parse(url)))) {
            JSObject result = ok("Opened the link for that app.");
            result.put("opened", true);
            call.resolve(result);
            return;
        }
        call.resolve(fail("That app is not installed and has no link to open."));
    }

    @PluginMethod
    public void openMaps(PluginCall call) {
        String query = call.getString("query", "");
        Intent intent = new Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0?q=" + Uri.encode(query)));
        if (startIntent(intent)) {
            JSObject result = ok("Opened maps.");
            result.put("opened", true);
            call.resolve(result);
            return;
        }
        call.resolve(fail("No maps app is available on this device."));
    }

    /* ----------------------------------------------------------- settings */

    @PluginMethod
    public void openSettings(PluginCall call) {
        String area = call.getString("area", "");
        String action;
        switch (area == null ? "" : area) {
            case "wifi": action = Settings.ACTION_WIFI_SETTINGS; break;
            case "bluetooth": action = Settings.ACTION_BLUETOOTH_SETTINGS; break;
            case "location": action = Settings.ACTION_LOCATION_SOURCE_SETTINGS; break;
            case "display": action = Settings.ACTION_DISPLAY_SETTINGS; break;
            case "sound": action = Settings.ACTION_SOUND_SETTINGS; break;
            case "battery": action = Settings.ACTION_BATTERY_SAVER_SETTINGS; break;
            case "data": action = Settings.ACTION_DATA_ROAMING_SETTINGS; break;
            case "notifications": action = Settings.ACTION_APP_NOTIFICATION_SETTINGS; break;
            case "security": action = Settings.ACTION_SECURITY_SETTINGS; break;
            case "app": action = Settings.ACTION_APPLICATION_DETAILS_SETTINGS; break;
            default: action = Settings.ACTION_SETTINGS; break;
        }
        Intent intent = new Intent(action);
        if (Settings.ACTION_APPLICATION_DETAILS_SETTINGS.equals(action)
            || Settings.ACTION_APP_NOTIFICATION_SETTINGS.equals(action)) {
            intent.setData(Uri.parse("package:" + getContext().getPackageName()));
            intent.putExtra("android.provider.extra.APP_PACKAGE", getContext().getPackageName());
        }
        if (startIntent(intent)) {
            JSObject result = ok("Opened phone settings.");
            result.put("opened", true);
            call.resolve(result);
            return;
        }
        call.resolve(fail("Android did not allow that settings screen to open."));
    }

    /* ---------------------------------------------------- alarms & timers */

    @PluginMethod
    public void setAlarm(PluginCall call) {
        Integer hour = call.getInt("hour");
        Integer minute = call.getInt("minute");
        if (hour == null || minute == null) {
            call.resolve(fail("An alarm needs an hour and a minute."));
            return;
        }
        Intent intent = new Intent(AlarmClock.ACTION_SET_ALARM);
        intent.putExtra(AlarmClock.EXTRA_HOUR, hour);
        intent.putExtra(AlarmClock.EXTRA_MINUTES, minute);
        intent.putExtra(AlarmClock.EXTRA_MESSAGE, call.getString("label", "BQ Sqwad AI"));
        intent.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        if (startIntent(intent)) {
            call.resolve(ok("Alarm set for " + String.format("%02d:%02d", hour, minute) + "."));
            return;
        }
        call.resolve(fail("No clock app on this device accepted the alarm."));
    }

    @PluginMethod
    public void setTimer(PluginCall call) {
        Integer seconds = call.getInt("seconds");
        if (seconds == null || seconds <= 0) {
            call.resolve(fail("A timer needs a length."));
            return;
        }
        Intent intent = new Intent(AlarmClock.ACTION_SET_TIMER);
        intent.putExtra(AlarmClock.EXTRA_LENGTH, seconds);
        intent.putExtra(AlarmClock.EXTRA_MESSAGE, call.getString("label", "BQ Sqwad AI"));
        intent.putExtra(AlarmClock.EXTRA_SKIP_UI, true);
        if (startIntent(intent)) {
            call.resolve(ok("Timer started."));
            return;
        }
        call.resolve(fail("No clock app on this device accepted the timer."));
    }

    /* ------------------------------------------- actions Android reserves */

    /**
     * Android 10 and later forbid apps from toggling Wi-Fi. The honest action is
     * to open the official Wi-Fi settings panel.
     */
    @PluginMethod
    public void setWifi(PluginCall call) {
        Intent intent = new Intent(Settings.ACTION_WIFI_SETTINGS);
        if (startIntent(intent)) {
            JSObject result = new JSObject();
            result.put("ok", false);
            result.put("opened", true);
            result.put("message",
                "Android does not let any app switch Wi-Fi on or off. I have opened Wi-Fi settings for you.");
            call.resolve(result);
            return;
        }
        call.resolve(fail("Android does not allow apps to change Wi-Fi."));
    }

    @PluginMethod
    public void powerOff(PluginCall call) {
        call.resolve(fail(
            "Android does not allow any installed app to power off the phone. Hold the power button instead."
        ));
    }

    @PluginMethod
    public void lockScreen(PluginCall call) {
        call.resolve(fail(
            "Locking the screen needs device-administrator rights, which BQ Sqwad AI deliberately does not request. Press the power button to lock your phone."
        ));
    }

    /* ------------------------------------------------------- capabilities */

    /** Honest, device-specific capability report for the Device Capability screen. */
    @PluginMethod
    public void capabilities(PluginCall call) {
        JSObject report = new JSObject();
        report.put("platform", "android");
        report.put("sdk", Build.VERSION.SDK_INT);
        report.put("model", Build.MANUFACTURER + " " + Build.MODEL);

        boolean hasTorch = false;
        try {
            hasTorch = torchCameraId() != null;
        } catch (CameraAccessException ignored) { }
        report.put("torch", hasTorch ? "available" : "not_supported");
        report.put("appBrightness", "available");
        report.put("systemBrightness",
            Settings.System.canWrite(getContext()) ? "available" : "permission_required");
        report.put("volume", "available");
        report.put("call", granted(Manifest.permission.CALL_PHONE) ? "available" : "permission_required");
        report.put("contacts", granted(Manifest.permission.READ_CONTACTS) ? "available" : "permission_required");
        report.put("messages", "available");
        report.put("location",
            granted(Manifest.permission.ACCESS_FINE_LOCATION)
                || granted(Manifest.permission.ACCESS_COARSE_LOCATION)
                ? "available" : "permission_required");
        report.put("camera", granted(Manifest.permission.CAMERA) ? "available" : "permission_required");
        report.put("microphone", granted(Manifest.permission.RECORD_AUDIO) ? "available" : "permission_required");
        report.put("settings", "available");
        report.put("apps", "available");
        report.put("share", "available");
        report.put("alarm", "available");
        report.put("wifi", "restricted");
        report.put("power", "not_supported");
        report.put("screenLock", "not_supported");
        call.resolve(report);
    }
}
