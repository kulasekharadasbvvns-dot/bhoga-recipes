package com.bhoga.recipes;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;

import androidx.core.content.FileProvider;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/**
 * Downloads and installs app updates from GitHub Releases.
 * Only HTTPS URLs are accepted. The APK is checked (SHA-256, size, package name,
 * version code) before the Android package installer is opened. Android still shows
 * its own install confirmation; this plugin never bypasses it.
 */
@CapacitorPlugin(name = "AppUpdater")
public class AppUpdaterPlugin extends Plugin {

    private static final String UPDATE_DIR = "updates";
    private static final String APK_NAME = "bhoga-update.apk";
    private static final int CONNECT_TIMEOUT_MS = 15000;
    private static final int READ_TIMEOUT_MS = 30000;
    private volatile boolean downloading = false;

    @PluginMethod
    public void getAppInfo(PluginCall call) {
        try {
            PackageInfo info = getPackageInfo(getContext().getPackageName());
            JSObject ret = new JSObject();
            ret.put("packageName", getContext().getPackageName());
            ret.put("versionName", info.versionName);
            ret.put("versionCode", versionCodeOf(info));
            ret.put("canInstall", canInstall());
            call.resolve(ret);
        } catch (Exception e) {
            call.reject("Could not read app info: " + e.getMessage());
        }
    }

    /** Fetches a small text document (for example GitHub's release JSON) over HTTPS. */
    @PluginMethod
    public void fetchText(PluginCall call) {
        String url = call.getString("url", "");
        if (!url.startsWith("https://")) {
            call.reject("Only HTTPS addresses are allowed.");
            return;
        }
        new Thread(() -> {
            try {
                HttpURLConnection conn = open(url);
                int code = conn.getResponseCode();
                if (code != 200) {
                    call.reject("Server returned HTTP " + code + ".");
                    return;
                }
                ByteArrayOutputStream out = new ByteArrayOutputStream();
                try (InputStream in = conn.getInputStream()) {
                    byte[] buf = new byte[8192];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        if (out.size() > 2_000_000) {
                            call.reject("Response too large.");
                            return;
                        }
                    }
                }
                JSObject ret = new JSObject();
                ret.put("text", out.toString("UTF-8"));
                call.resolve(ret);
            } catch (Exception e) {
                call.reject("Network problem: " + e.getMessage());
            }
        }).start();
    }

    /**
     * Downloads the APK to app cache, reports progress, verifies it and resolves
     * with the file path. Rejects (and deletes the partial file) on any problem.
     */
    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "");
        String expectedSha = call.getString("sha256", "").toLowerCase();
        long expectedSize = call.getLong("size", 0L);
        long expectedCode = call.getLong("versionCode", 0L);

        if (!url.startsWith("https://")) {
            call.reject("Only HTTPS downloads are allowed.");
            return;
        }
        if (!expectedSha.matches("[0-9a-f]{64}")) {
            call.reject("Update information is missing a valid checksum.");
            return;
        }
        if (downloading) {
            call.reject("A download is already running.");
            return;
        }
        downloading = true;

        new Thread(() -> {
            File dir = new File(getContext().getCacheDir(), UPDATE_DIR);
            File file = new File(dir, APK_NAME);
            try {
                if (!dir.exists() && !dir.mkdirs()) throw new Exception("Cannot create update folder.");
                if (file.exists() && !file.delete()) throw new Exception("Cannot replace old update file.");

                HttpURLConnection conn = open(url);
                int code = conn.getResponseCode();
                if (code != 200) throw new Exception("Server returned HTTP " + code + ".");
                long total = conn.getContentLengthLong();
                if (expectedSize > 0 && total > 0 && total != expectedSize) {
                    throw new Exception("File size does not match the release information.");
                }

                MessageDigest digest = MessageDigest.getInstance("SHA-256");
                long received = 0;
                int lastPercent = -1;
                try (InputStream in = conn.getInputStream();
                     FileOutputStream out = new FileOutputStream(file)) {
                    byte[] buf = new byte[16384];
                    int n;
                    while ((n = in.read(buf)) != -1) {
                        out.write(buf, 0, n);
                        digest.update(buf, 0, n);
                        received += n;
                        long denom = expectedSize > 0 ? expectedSize : total;
                        int percent = denom > 0 ? (int) Math.min(100, received * 100 / denom) : -1;
                        if (percent != lastPercent) {
                            lastPercent = percent;
                            JSObject p = new JSObject();
                            p.put("percent", percent);
                            p.put("received", received);
                            p.put("total", denom);
                            notifyListeners("progress", p);
                        }
                    }
                }

                if (expectedSize > 0 && received != expectedSize) {
                    throw new Exception("Download was incomplete. Please retry.");
                }
                StringBuilder hex = new StringBuilder();
                for (byte b : digest.digest()) hex.append(String.format("%02x", b));
                if (!hex.toString().equals(expectedSha)) {
                    throw new Exception("Checksum mismatch: the file is corrupted or was tampered with.");
                }

                // Check the APK itself before the system installer sees it.
                PackageInfo archive = getContext().getPackageManager()
                        .getPackageArchiveInfo(file.getAbsolutePath(), 0);
                if (archive == null) throw new Exception("The downloaded file is not a valid APK.");
                if (!getContext().getPackageName().equals(archive.packageName)) {
                    throw new Exception("The APK is for a different app.");
                }
                long current = versionCodeOf(getPackageInfo(getContext().getPackageName()));
                long newCode = versionCodeOf(archive);
                if (newCode <= current) throw new Exception("This update is not newer than the installed version.");
                if (expectedCode > 0 && newCode != expectedCode) {
                    throw new Exception("APK version does not match the release information.");
                }

                JSObject ret = new JSObject();
                ret.put("path", file.getAbsolutePath());
                ret.put("versionCode", newCode);
                ret.put("versionName", archive.versionName);
                ret.put("size", received);
                call.resolve(ret);
            } catch (Exception e) {
                if (file.exists()) file.delete();
                call.reject(e.getMessage() != null ? e.getMessage() : "Download failed.");
            } finally {
                downloading = false;
            }
        }).start();
    }

    /** Opens Android's package installer for the verified APK. Android asks the user to confirm. */
    @PluginMethod
    public void install(PluginCall call) {
        File file = new File(new File(getContext().getCacheDir(), UPDATE_DIR), APK_NAME);
        if (!file.exists()) {
            call.reject("Update file not found. Please download again.");
            return;
        }
        if (!canInstall()) {
            call.reject("Permission needed: allow installs from this app.");
            return;
        }
        try {
            Uri uri = FileProvider.getUriForFile(getContext(),
                    getContext().getPackageName() + ".fileprovider", file);
            Intent intent = new Intent(Intent.ACTION_VIEW);
            intent.setDataAndType(uri, "application/vnd.android.package-archive");
            intent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open the installer: " + e.getMessage());
        }
    }

    /** Opens the settings page where the user allows installs from this app. */
    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        try {
            Intent intent = new Intent(android.provider.Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + getContext().getPackageName()));
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (Exception e) {
            call.reject("Could not open settings: " + e.getMessage());
        }
    }

    private boolean canInstall() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return getContext().getPackageManager().canRequestPackageInstalls();
        }
        return true;
    }

    private PackageInfo getPackageInfo(String pkg) throws PackageManager.NameNotFoundException {
        return getContext().getPackageManager().getPackageInfo(pkg, 0);
    }

    @SuppressWarnings("deprecation")
    private static long versionCodeOf(PackageInfo info) {
        return Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? info.getLongVersionCode() : info.versionCode;
    }

    private static HttpURLConnection open(String url) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        conn.setConnectTimeout(CONNECT_TIMEOUT_MS);
        conn.setReadTimeout(READ_TIMEOUT_MS);
        conn.setInstanceFollowRedirects(true);
        conn.setRequestProperty("Accept", "application/octet-stream, application/json, text/plain");
        conn.setRequestProperty("User-Agent", "BhogaRecipesApp");
        return conn;
    }
}
