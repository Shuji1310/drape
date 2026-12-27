package io.github.shuji1310.closet;

import android.Manifest;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.DocumentsContract;
import android.provider.MediaStore;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import androidx.activity.ComponentActivity;
import androidx.activity.OnBackPressedCallback;
import androidx.core.content.FileProvider;
import androidx.core.content.IntentCompat;
import androidx.core.view.WindowCompat;
import androidx.webkit.WebViewAssetLoader;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.IOException;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

/**
 * Shows the packed web app and gives it what a web page inside an app cannot do itself: the camera, choosing and
 * receiving photos, and saving a backup file. Counterpart in the web code: js/native.js
 */
public class MainActivity extends ComponentActivity {
    private static final String TAG = "Closet", HOST = WebViewAssetLoader.DEFAULT_DOMAIN;
    private static final String START = "https://" + HOST + "/assets/www/index.html";
    private static final int ASK_CAMERA_LIVE = 1, ASK_CAMERA_APP = 2, PICK_FILE = 3, TAKE_PHOTO = 4, SAVE_FILE = 5;

    private WebView web;
    private ValueCallback<Uri[]> filePicker;
    private PermissionRequest liveCamera;
    private boolean asking;
    private Uri photo;
    /** Photos another app shared: first waiting, then handed to the page by number under /shared/. */
    private final List<Uri> waiting = new ArrayList<>(), handed = new ArrayList<>();
    private OutputStream saving;
    private Uri savingTo;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.paper));
        FrameLayout root = new FrameLayout(this);
        root.addView(web);
        setContentView(root);
        root.setOnApplyWindowInsetsListener((v, insets) -> { fit(v, insets); return insets; });
        var bars = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        bars.setAppearanceLightStatusBars(true);
        bars.setAppearanceLightNavigationBars(true);

        boolean debug = (getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        WebView.setWebContentsDebuggingEnabled(debug);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false); // the camera preview starts by itself
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);

        WebViewAssetLoader assets = new WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", new WebViewAssetLoader.AssetsPathHandler(this))
            .addPathHandler("/shared/", this::sharedPhoto)
            .build();
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                WebResourceResponse a = assets.shouldInterceptRequest(r.getUrl());
                // a page that shuts itself off from other sites may use several processor cores, where the web view allows it
                if (a != null) a.setResponseHeaders(Map.of("Cross-Origin-Opener-Policy", "same-origin", "Cross-Origin-Embedder-Policy", "require-corp", "Cross-Origin-Resource-Policy", "same-origin"));
                return a;
            }
            // Only our own pages open here, so nothing foreign can ever reach the bridge below.
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
                if (HOST.equals(r.getUrl().getHost())) return false;
                openOutside(r.getUrl());
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) {
                if (filePicker != null) filePicker.onReceiveValue(null);
                filePicker = cb;
                if (p.isCaptureEnabled()) {
                    // an app that lists the camera permission must hold it before it may open the camera app
                    if (has(Manifest.permission.CAMERA)) takePhoto(); else requestPermissions(new String[] { Manifest.permission.CAMERA }, ASK_CAMERA_APP);
                    return true;
                }
                boolean images = p.getAcceptTypes().length > 0 && p.getAcceptTypes()[0].startsWith("image/");
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(images ? "image/*" : "*/*")
                    .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, p.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE);
                return launch(pick, PICK_FILE);
            }
            @Override public void onPermissionRequest(PermissionRequest r) {
                boolean ours = HOST.equals(r.getOrigin().getHost()) && r.getResources().length == 1 && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0]);
                if (!ours) { r.deny(); return; }
                if (has(Manifest.permission.CAMERA)) { r.grant(r.getResources()); return; }
                if (liveCamera != null) liveCamera.deny();
                liveCamera = r; // the answer goes to the latest request: Android drops a second question while the first is open
                if (!asking) { asking = true; requestPermissions(new String[] { Manifest.permission.CAMERA }, ASK_CAMERA_LIVE); }
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest r) { if (r == liveCamera) liveCamera = null; }
            // while the camera starts there is nothing to show; the web view's own picture is a grey play button
            @Override public Bitmap getDefaultVideoPoster() { return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888); }
        });
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() { if (web.canGoBack()) web.goBack(); else moveTaskToBack(true); }
        });
        web.addJavascriptInterface(new Bridge(), "DrapeAndroid");
        if (saved == null) receive(getIntent());
        if (saved == null || web.restoreState(saved) == null) web.loadUrl(START);
    }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); if (receive(i)) send("shared", null); }
    @Override protected void onSaveInstanceState(Bundle out) { super.onSaveInstanceState(out); web.saveState(out); }
    @Override protected void onPause() { super.onPause(); web.onPause(); }
    @Override protected void onResume() { super.onResume(); web.onResume(); }
    @Override protected void onDestroy() { closeSave(false); web.destroy(); super.onDestroy(); }

    /** Keep the page clear of the status bar, the gesture bar, the camera hole and the keyboard. */
    @SuppressWarnings("deprecation") private static void fit(View v, WindowInsets in) {
        if (Build.VERSION.SDK_INT >= 30) {
            Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
        } else {
            v.setPadding(in.getSystemWindowInsetLeft(), in.getSystemWindowInsetTop(), in.getSystemWindowInsetRight(), in.getSystemWindowInsetBottom());
        }
    }

    private void openOutside(Uri uri) {
        if (!"https".equals(uri.getScheme()) && !"mailto".equals(uri.getScheme())) return;
        try { startActivity(new Intent(Intent.ACTION_VIEW, uri)); } catch (ActivityNotFoundException ignored) { /* no browser */ }
    }

    private void send(String type, Object value) {
        JSONObject o = new JSONObject();
        try { o.put("type", type).put("value", value == null ? JSONObject.NULL : value); } catch (JSONException e) { return; }
        runOnUiThread(() -> web.evaluateJavascript("window.dispatchEvent(new CustomEvent('drape-android',{detail:" + o + "}))", null));
    }

    private boolean has(String permission) { return checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED; }

    // ---------- photos shared from another app ----------
    private boolean receive(Intent i) {
        if (i == null || i.getType() == null || !i.getType().startsWith("image/")) return false;
        List<Uri> got = new ArrayList<>();
        if (Intent.ACTION_SEND.equals(i.getAction())) { Uri u = IntentCompat.getParcelableExtra(i, Intent.EXTRA_STREAM, Uri.class); if (u != null) got.add(u); }
        if (Intent.ACTION_SEND_MULTIPLE.equals(i.getAction())) { List<Uri> l = IntentCompat.getParcelableArrayListExtra(i, Intent.EXTRA_STREAM, Uri.class); if (l != null) got.addAll(l); }
        // only what the other app offers: never a path into our own files
        got.removeIf((u) -> u == null || !"content".equals(u.getScheme()) || (getPackageName() + ".files").equals(u.getAuthority()));
        synchronized (waiting) { waiting.addAll(got); }
        return !got.isEmpty();
    }
    private WebResourceResponse sharedPhoto(String n) {
        try {
            Uri u; synchronized (waiting) { u = handed.get(Integer.parseInt(n)); }
            return new WebResourceResponse(getContentResolver().getType(u), null, getContentResolver().openInputStream(u));
        } catch (IOException | RuntimeException e) { Log.w(TAG, "shared photo not readable", e); return new WebResourceResponse("text/plain", null, 404, "Gone", null, null); }
    }

    // ---------- choosing and taking photos ----------
    private boolean launch(Intent i, int code) {
        try { startActivityForResult(i, code); return true; } catch (ActivityNotFoundException | SecurityException e) { Log.w(TAG, "no app for " + i.getAction(), e); picked(null); return true; }
    }
    private void picked(Uri[] uris) { if (filePicker != null) filePicker.onReceiveValue(uris); filePicker = null; }
    private void takePhoto() {
        File dir = new File(getCacheDir(), "camera");
        File[] old = dir.listFiles(); if (old != null) for (File f : old) if (!f.delete()) Log.w(TAG, "old photo kept");
        if (!dir.isDirectory() && !dir.mkdirs()) { picked(null); return; }
        photo = FileProvider.getUriForFile(this, getPackageName() + ".files", new File(dir, System.currentTimeMillis() + ".jpg"));
        launch(new Intent(MediaStore.ACTION_IMAGE_CAPTURE).putExtra(MediaStore.EXTRA_OUTPUT, photo).addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION), TAKE_PHOTO);
    }

    @Override public void onRequestPermissionsResult(int code, String[] names, int[] results) {
        super.onRequestPermissionsResult(code, names, results);
        boolean ok = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == ASK_CAMERA_LIVE) asking = false;
        if (code == ASK_CAMERA_LIVE && liveCamera != null) { if (ok) liveCamera.grant(liveCamera.getResources()); else liveCamera.deny(); liveCamera = null; }
        if (code == ASK_CAMERA_APP) { if (ok) takePhoto(); else picked(null); }
    }

    @SuppressWarnings("deprecation") @Override protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        boolean ok = result == RESULT_OK;
        if (code == TAKE_PHOTO) picked(ok && photo != null ? new Uri[] { photo } : null);
        if (code == PICK_FILE) {
            List<Uri> all = new ArrayList<>();
            ClipData many = ok && data != null ? data.getClipData() : null;
            if (many != null) for (int i = 0; i < many.getItemCount(); i++) all.add(many.getItemAt(i).getUri());
            else if (ok && data != null && data.getData() != null) all.add(data.getData());
            picked(all.isEmpty() ? null : all.toArray(new Uri[0]));
        }
        if (code == SAVE_FILE) {
            savingTo = ok && data != null ? data.getData() : null;
            try { saving = savingTo == null ? null : getContentResolver().openOutputStream(savingTo, "wt"); } catch (IOException | RuntimeException e) { Log.w(TAG, "cannot write there", e); saving = null; }
            send("save-ready", saving != null);
        }
    }

    // ---------- saving a file in parts ----------
    private synchronized boolean closeSave(boolean keep) {
        if (saving == null) return false;
        boolean ok = keep;
        try { saving.close(); } catch (IOException e) { ok = false; }
        saving = null;
        // half a backup is worse than none
        if (!ok) try { DocumentsContract.deleteDocument(getContentResolver(), savingTo); } catch (IOException | RuntimeException e) { Log.w(TAG, "unfinished file left behind", e); }
        return ok;
    }

    /** Called from js/native.js, on a background thread. */
    private class Bridge {
        @JavascriptInterface public boolean hasShared() { synchronized (waiting) { return !waiting.isEmpty(); } }
        /** The addresses of the photos that were shared, once. */
        @JavascriptInterface public String takeShared() {
            JSONArray out = new JSONArray();
            synchronized (waiting) {
                for (Uri u : waiting) { out.put("https://" + HOST + "/shared/" + handed.size()); handed.add(u); }
                waiting.clear();
            }
            return out.toString();
        }
        @JavascriptInterface public void startSave(String name, String type) {
            runOnUiThread(() -> {
                try { startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(type).putExtra(Intent.EXTRA_TITLE, name), SAVE_FILE); }
                catch (ActivityNotFoundException e) { send("save-ready", false); }
            });
        }
        @JavascriptInterface public boolean savePart(String base64) {
            synchronized (MainActivity.this) {
                if (saving == null) return false;
                try { saving.write(Base64.decode(base64, Base64.DEFAULT)); return true; } catch (IOException | IllegalArgumentException e) { Log.w(TAG, "saving failed", e); return false; }
            }
        }
        @JavascriptInterface public boolean endSave(boolean ok) { return closeSave(ok); }
    }
}
