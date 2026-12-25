#!/usr/bin/env python3
"""
Configure Capacitor Android project for FinoMessage:
1. Declares all runtime & hardware permissions in AndroidManifest.xml so they
   appear in Android Settings -> Apps -> FinoMessage -> Permissions.
2. Replaces MainActivity.java with a native permission bridge + automatic startup
   permission request + WebView audio/video permission grant.
3. Generates Android mipmap launcher icons from the official app icon image.
"""

import glob
import os
import re
import sys

ICON_SOURCE_CANDIDATES = [
    "public/assets/aistudio/.trashed-1800746653-image_324342df_c84958b9.jpg",
    "dist/assets/aistudio/.trashed-1800746653-image_324342df_c84958b9.jpg",
]

MANIFEST_PERMISSIONS = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.CHANGE_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.WAKE_LOCK" />',
    '<uses-permission android:name="android.permission.VIBRATE" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-permission android:name="android.permission.RECORD_AUDIO" />',
    '<uses-permission android:name="android.permission.MODIFY_AUDIO_SETTINGS" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.ACCESS_FINE_LOCATION" />',
    '<uses-permission android:name="android.permission.ACCESS_COARSE_LOCATION" />',
    '<uses-permission android:name="android.permission.BLUETOOTH" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADMIN" android:maxSdkVersion="30" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_SCAN" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_CONNECT" />',
    '<uses-permission android:name="android.permission.BLUETOOTH_ADVERTISE" />',
    '<uses-permission android:name="android.permission.NEARBY_WIFI_DEVICES" android:usesPermissionFlags="neverForLocation" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_IMAGES" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_VIDEO" />',
    '<uses-permission android:name="android.permission.READ_MEDIA_AUDIO" />',
    '<uses-permission android:name="android.permission.READ_EXTERNAL_STORAGE" android:maxSdkVersion="32" />',
    '<uses-permission android:name="android.permission.WRITE_EXTERNAL_STORAGE" android:maxSdkVersion="29" />',
]

MANIFEST_FEATURES = [
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.autofocus" android:required="false" />',
    '<uses-feature android:name="android.hardware.camera.front" android:required="false" />',
    '<uses-feature android:name="android.hardware.microphone" android:required="false" />',
    '<uses-feature android:name="android.hardware.bluetooth" android:required="false" />',
    '<uses-feature android:name="android.hardware.bluetooth_le" android:required="false" />',
    '<uses-feature android:name="android.hardware.location.gps" android:required="false" />',
]

MAIN_ACTIVITY_TEMPLATE = """package {package_name};

import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import androidx.annotation.NonNull;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {{
    private static final int REQ_CODE_ALL = 4201;
    private static final int REQ_CODE_SINGLE = 4202;
    private static final String PREFS_NAME = "fino_native_perms";

    private static final String PERM_CAMERA = "android.permission.CAMERA";
    private static final String PERM_RECORD_AUDIO = "android.permission.RECORD_AUDIO";
    private static final String PERM_FINE_LOCATION = "android.permission.ACCESS_FINE_LOCATION";
    private static final String PERM_COARSE_LOCATION = "android.permission.ACCESS_COARSE_LOCATION";
    private static final String PERM_POST_NOTIFICATIONS = "android.permission.POST_NOTIFICATIONS";
    private static final String PERM_NEARBY_WIFI = "android.permission.NEARBY_WIFI_DEVICES";
    private static final String PERM_READ_MEDIA_IMAGES = "android.permission.READ_MEDIA_IMAGES";
    private static final String PERM_READ_MEDIA_VIDEO = "android.permission.READ_MEDIA_VIDEO";
    private static final String PERM_READ_MEDIA_AUDIO = "android.permission.READ_MEDIA_AUDIO";
    private static final String PERM_READ_EXTERNAL = "android.permission.READ_EXTERNAL_STORAGE";
    private static final String PERM_WRITE_EXTERNAL = "android.permission.WRITE_EXTERNAL_STORAGE";
    private static final String PERM_BT_SCAN = "android.permission.BLUETOOTH_SCAN";
    private static final String PERM_BT_CONNECT = "android.permission.BLUETOOTH_CONNECT";
    private static final String PERM_BT_ADVERTISE = "android.permission.BLUETOOTH_ADVERTISE";

    private boolean bridgeAttached = false;
    private boolean startupPromptScheduled = false;
    private final Handler mainHandler = new Handler(Looper.getMainLooper());

    @Override
    protected void onCreate(Bundle savedInstanceState) {{
        super.onCreate(savedInstanceState);
        try {{
            attachBridgeOnce();
        }} catch (Throwable ignored) {{
        }}
    }}

    @Override
    public void onResume() {{
        super.onResume();
        try {{
            attachBridgeOnce();
            scheduleStartupPermissionPrompt();
            notifyWebPermissionsUpdated();
        }} catch (Throwable ignored) {{
        }}
    }}

    private void attachBridgeOnce() {{
        if (bridgeAttached || this.bridge == null) return;
        WebView webView = this.bridge.getWebView();
        if (webView == null) return;
        bridgeAttached = true;

        try {{
            WebSettings settings = webView.getSettings();
            if (settings != null) {{
                settings.setMediaPlaybackRequiresUserGesture(false);
                settings.setJavaScriptEnabled(true);
                settings.setDomStorageEnabled(true);
            }}
        }} catch (Throwable ignored) {{
        }}

        try {{
            webView.addJavascriptInterface(new FinoPermissionsBridge(), "FinoNativePermissions");
        }} catch (Throwable ignored) {{
        }}

        try {{
            webView.setWebChromeClient(new BridgeWebChromeClient(this.bridge) {{
                @Override
                public void onPermissionRequest(final PermissionRequest request) {{
                    if (request == null) return;
                    runOnUiThread(() -> {{
                        try {{
                            String[] requested = request.getResources();
                            if (requested == null || requested.length == 0) {{
                                request.deny();
                                return;
                            }}
                            List<String> allowed = new ArrayList<>();
                            for (String res : requested) {{
                                if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(res)
                                    || PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(res)) {{
                                    allowed.add(res);
                                }}
                            }}
                            if (!allowed.isEmpty()) {{
                                request.grant(allowed.toArray(new String[0]));
                            }} else {{
                                request.deny();
                            }}
                        }} catch (Throwable ignored) {{
                        }}
                    }});
                }}
            }});
        }} catch (Throwable ignored) {{
        }}
    }}

    private Set<String> getDeclaredManifestPermissions() {{
        Set<String> declared = new HashSet<>();
        try {{
            PackageManager pm = getPackageManager();
            PackageInfo info = pm.getPackageInfo(getPackageName(), PackageManager.GET_PERMISSIONS);
            if (info != null && info.requestedPermissions != null) {{
                declared.addAll(Arrays.asList(info.requestedPermissions));
            }}
        }} catch (Throwable ignored) {{
        }}
        return declared;
    }}

    private String[] filterDeclared(List<String> candidates) {{
        Set<String> declared = getDeclaredManifestPermissions();
        if (declared.isEmpty()) {{
            return candidates.toArray(new String[0]);
        }}
        List<String> valid = new ArrayList<>();
        for (String p : candidates) {{
            if (declared.contains(p)) {{
                valid.add(p);
            }}
        }}
        return valid.toArray(new String[0]);
    }}

    private String[] getAllRuntimePermissions() {{
        List<String> list = new ArrayList<>();
        list.add(PERM_CAMERA);
        list.add(PERM_RECORD_AUDIO);
        list.add(PERM_FINE_LOCATION);
        list.add(PERM_COARSE_LOCATION);

        if (Build.VERSION.SDK_INT >= 33) {{
            list.add(PERM_POST_NOTIFICATIONS);
            list.add(PERM_NEARBY_WIFI);
            list.add(PERM_READ_MEDIA_IMAGES);
            list.add(PERM_READ_MEDIA_VIDEO);
            list.add(PERM_READ_MEDIA_AUDIO);
        }} else {{
            list.add(PERM_READ_EXTERNAL);
            if (Build.VERSION.SDK_INT <= 29) {{
                list.add(PERM_WRITE_EXTERNAL);
            }}
        }}

        if (Build.VERSION.SDK_INT >= 31) {{
            list.add(PERM_BT_SCAN);
            list.add(PERM_BT_CONNECT);
            list.add(PERM_BT_ADVERTISE);
        }}
        return filterDeclared(list);
    }}

    private String[] getPermissionsForKey(String key) {{
        List<String> list = new ArrayList<>();
        if ("notifications".equals(key)) {{
            if (Build.VERSION.SDK_INT >= 33) {{
                list.add(PERM_POST_NOTIFICATIONS);
            }}
        }} else if ("microphone".equals(key)) {{
            list.add(PERM_RECORD_AUDIO);
        }} else if ("camera".equals(key)) {{
            list.add(PERM_CAMERA);
        }} else if ("nearby".equals(key)) {{
            list.add(PERM_FINE_LOCATION);
            list.add(PERM_COARSE_LOCATION);
            if (Build.VERSION.SDK_INT >= 31) {{
                list.add(PERM_BT_SCAN);
                list.add(PERM_BT_CONNECT);
                list.add(PERM_BT_ADVERTISE);
            }}
            if (Build.VERSION.SDK_INT >= 33) {{
                list.add(PERM_NEARBY_WIFI);
            }}
        }}
        return filterDeclared(list);
    }}

    private void markAsked(String[] perms) {{
        try {{
            SharedPreferences.Editor ed = getSharedPreferences(PREFS_NAME, MODE_PRIVATE).edit();
            for (String p : perms) {{
                ed.putBoolean("asked_" + p, true);
            }}
            ed.apply();
        }} catch (Throwable ignored) {{
        }}
    }}

    private boolean wasAsked(String perm) {{
        try {{
            return getSharedPreferences(PREFS_NAME, MODE_PRIVATE).getBoolean("asked_" + perm, false);
        }} catch (Throwable ignored) {{
            return false;
        }}
    }}

    private boolean canSafelyRequestPermissions() {{
        if (isFinishing()) return false;
        if (Build.VERSION.SDK_INT >= 17 && isDestroyed()) return false;
        return Build.VERSION.SDK_INT >= 23;
    }}

    private void scheduleStartupPermissionPrompt() {{
        if (startupPromptScheduled || !canSafelyRequestPermissions()) return;
        startupPromptScheduled = true;
        mainHandler.postDelayed(() -> {{
            try {{
                if (!canSafelyRequestPermissions()) return;
                List<String> missing = new ArrayList<>();
                for (String perm : getAllRuntimePermissions()) {{
                    if (ContextCompat.checkSelfPermission(MainActivity.this, perm) != PackageManager.PERMISSION_GRANTED
                        && !wasAsked(perm)) {{
                        missing.add(perm);
                    }}
                }}
                if (!missing.isEmpty()) {{
                    String[] arr = missing.toArray(new String[0]);
                    markAsked(arr);
                    ActivityCompat.requestPermissions(MainActivity.this, arr, REQ_CODE_ALL);
                }}
            }} catch (Throwable ignored) {{
            }}
        }}, 850L);
    }}

    private String statusForGroup(String[] perms) {{
        if (perms.length == 0) return "granted";
        boolean anyDenied = false;
        boolean anyDefault = false;
        for (String perm : perms) {{
            try {{
                int res = ContextCompat.checkSelfPermission(this, perm);
                if (res == PackageManager.PERMISSION_GRANTED) continue;
                if (wasAsked(perm)) anyDenied = true;
                else anyDefault = true;
            }} catch (Throwable ignored) {{
            }}
        }}
        if (anyDefault) return "default";
        if (anyDenied) return "denied";
        return "granted";
    }}

    private String buildStatusJson() {{
        try {{
            JSONObject obj = new JSONObject();
            obj.put("notifications", statusForGroup(getPermissionsForKey("notifications")));
            obj.put("microphone", statusForGroup(getPermissionsForKey("microphone")));
            obj.put("camera", statusForGroup(getPermissionsForKey("camera")));
            obj.put("nearby", statusForGroup(getPermissionsForKey("nearby")));
            return obj.toString();
        }} catch (Throwable e) {{
            return "{{\\"notifications\\":\\"default\\",\\"microphone\\":\\"default\\",\\"camera\\":\\"default\\",\\"nearby\\":\\"default\\"}}";
        }}
    }}

    private void notifyWebPermissionsUpdated() {{
        try {{
            if (this.bridge == null) return;
            WebView webView = this.bridge.getWebView();
            if (webView == null) return;
            webView.post(() -> {{
                try {{
                    webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('fino:native-perms-updated'));",
                        null
                    );
                }} catch (Throwable ignored) {{
                }}
            }});
        }} catch (Throwable ignored) {{
        }}
    }}

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] grantResults) {{
        try {{
            super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        }} catch (Throwable ignored) {{
        }}
        notifyWebPermissionsUpdated();
    }}

    private class FinoPermissionsBridge {{
        @JavascriptInterface
        public boolean isAndroidNative() {{
            return true;
        }}

        @JavascriptInterface
        public String getStatus() {{
            return buildStatusJson();
        }}

        @JavascriptInterface
        public void requestAll() {{
            runOnUiThread(() -> {{
                try {{
                    if (!canSafelyRequestPermissions()) {{
                        notifyWebPermissionsUpdated();
                        return;
                    }}
                    String[] all = getAllRuntimePermissions();
                    if (all.length == 0) {{
                        notifyWebPermissionsUpdated();
                        return;
                    }}
                    markAsked(all);
                    ActivityCompat.requestPermissions(MainActivity.this, all, REQ_CODE_ALL);
                }} catch (Throwable ignored) {{
                    notifyWebPermissionsUpdated();
                }}
            }});
        }}

        @JavascriptInterface
        public void request(final String key) {{
            runOnUiThread(() -> {{
                try {{
                    if (!canSafelyRequestPermissions()) {{
                        notifyWebPermissionsUpdated();
                        return;
                    }}
                    String[] target = getPermissionsForKey(key);
                    if (target.length == 0) {{
                        notifyWebPermissionsUpdated();
                        return;
                    }}
                    markAsked(target);
                    ActivityCompat.requestPermissions(MainActivity.this, target, REQ_CODE_SINGLE);
                }} catch (Throwable ignored) {{
                    notifyWebPermissionsUpdated();
                }}
            }});
        }}

        @JavascriptInterface
        public void openAppSettings() {{
            runOnUiThread(() -> {{
                try {{
                    Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    Uri uri = Uri.fromParts("package", getPackageName(), null);
                    intent.setData(uri);
                    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(intent);
                }} catch (Throwable ignored) {{
                }}
            }});
        }}
    }}
}}
"""


def update_manifest(manifest_path: str) -> None:
    if not os.path.exists(manifest_path):
        print(f"WARN: AndroidManifest.xml not found at {manifest_path}")
        return
    with open(manifest_path, "r", encoding="utf-8") as f:
        xml = f.read()

    insert_lines = []
    for line in MANIFEST_PERMISSIONS + MANIFEST_FEATURES:
        m = re.search(r'android:name="([^"]+)"', line)
        if m and f'android:name="{m.group(1)}"' not in xml:
            insert_lines.append("    " + line)

    if insert_lines:
        block = "\n".join(insert_lines) + "\n\n"
        if re.search(r"([ \t]*)<application\b", xml):
            xml = re.sub(
                r"([ \t]*)<application\b",
                lambda m: block + m.group(0),
                xml,
                count=1,
            )
        elif "</manifest>" in xml:
            xml = xml.replace("</manifest>", block + "</manifest>", 1)

    with open(manifest_path, "w", encoding="utf-8") as f:
        f.write(xml)
    print(f"Updated {manifest_path} (+{len(insert_lines)} entries)")


def update_main_activity(android_dir: str) -> None:
    pattern = os.path.join(android_dir, "app", "src", "main", "java", "**", "MainActivity.java")
    matches = glob.glob(pattern, recursive=True)
    if not matches:
        print("WARN: MainActivity.java not found")
        return
    path = matches[0]
    with open(path, "r", encoding="utf-8") as f:
        content = f.read()
    m = re.search(r"package\s+([a-zA-Z0-9_.]+)\s*;", content)
    if not m:
        print(f"WARN: Could not detect package name in {path}")
        return
    pkg = m.group(1)
    with open(path, "w", encoding="utf-8") as f:
        f.write(MAIN_ACTIVITY_TEMPLATE.format(package_name=pkg))
    print(f"Updated {path} (package {pkg})")


def generate_launcher_icons(android_dir: str) -> None:
    src = next((p for p in ICON_SOURCE_CANDIDATES if os.path.exists(p)), None)
    if not src:
        print("WARN: App icon source image not found")
        return

    try:
        from PIL import Image, ImageDraw
    except ImportError:
        print("WARN: Pillow not installed — skipping mipmap icon generation")
        return

    res_dir = os.path.join(android_dir, "app", "src", "main", "res")
    os.makedirs(res_dir, exist_ok=True)

    img = Image.open(src).convert("RGBA")
    w, h = img.size
    side = min(w, h)
    left = (w - side) // 2
    top = (h - side) // 2
    sq = img.crop((left, top, left + side, top + side))

    densities = {
        "mipmap-mdpi": (48, 108),
        "mipmap-hdpi": (72, 162),
        "mipmap-xhdpi": (96, 216),
        "mipmap-xxhdpi": (144, 324),
        "mipmap-xxxhdpi": (192, 432),
    }

    for folder, (legacy_px, fg_px) in densities.items():
        dpath = os.path.join(res_dir, folder)
        os.makedirs(dpath, exist_ok=True)

        legacy = sq.resize((legacy_px, legacy_px), Image.Resampling.LANCZOS)
        legacy.save(os.path.join(dpath, "ic_launcher.png"), "PNG")

        # Round icon with circular alpha mask
        mask = Image.new("L", (legacy_px, legacy_px), 0)
        draw = ImageDraw.Draw(mask)
        draw.ellipse((0, 0, legacy_px - 1, legacy_px - 1), fill=255)
        round_img = Image.new("RGBA", (legacy_px, legacy_px), (0, 0, 0, 0))
        round_img.paste(legacy, (0, 0), mask)
        round_img.save(os.path.join(dpath, "ic_launcher_round.png"), "PNG")

        # Adaptive icon foreground (centered with safe zone)
        fg_canvas = Image.new("RGBA", (fg_px, fg_px), (10, 10, 12, 255))
        inner_px = int(fg_px * 0.72)
        inner = sq.resize((inner_px, inner_px), Image.Resampling.LANCZOS)
        offset = (fg_px - inner_px) // 2
        fg_canvas.paste(inner, (offset, offset), inner)
        fg_canvas.save(os.path.join(dpath, "ic_launcher_foreground.png"), "PNG")

    # Set dark adaptive icon background color
    values_dir = os.path.join(res_dir, "values")
    os.makedirs(values_dir, exist_ok=True)
    bg_xml = os.path.join(values_dir, "ic_launcher_background.xml")
    with open(bg_xml, "w", encoding="utf-8") as f:
        f.write(
            '<?xml version="1.0" encoding="utf-8"?>\n'
            "<resources>\n"
            '    <color name="ic_launcher_background">#0A0A0C</color>\n'
            "</resources>\n"
        )
    print(f"Generated launcher icons from {src} into {res_dir}")


def main() -> int:
    android_dir = sys.argv[1] if len(sys.argv) > 1 else "android"
    if not os.path.isdir(android_dir):
        print(f"ERROR: Android directory not found: {android_dir}")
        return 1
    update_manifest(os.path.join(android_dir, "app", "src", "main", "AndroidManifest.xml"))
    update_main_activity(android_dir)
    generate_launcher_icons(android_dir)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
