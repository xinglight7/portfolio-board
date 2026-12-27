package com.dsh.portfolio;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.ContentValues;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;

import org.json.JSONObject;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {

    private WebView web;
    private final ExecutorService pool = Executors.newCachedThreadPool();

    private static final String HOST = "portfolio.local";
    private static final String URL_INDEX = "https://" + HOST + "/index.html";
    private static final int BG_DARK = 0xFF0D1216;
    private static final int BG_LIGHT = 0xFFF2F5F7;

    private ValueCallback<Uri[]> fileCallback;
    private static final int REQ_PICK = 1001;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        Window w = getWindow();
        w.setStatusBarColor(BG_DARK);
        w.setNavigationBarColor(BG_DARK);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(BG_DARK);
        root.setLayoutParams(new ViewGroup.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        web = new WebView(this);
        web.setBackgroundColor(BG_DARK);
        web.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= 19) WebView.setWebContentsDebuggingEnabled(false);

        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                return serve(req.getUrl().toString());
            }
            @Override
            @SuppressWarnings("deprecation")
            public WebResourceResponse shouldInterceptRequest(WebView view, String url) {
                return serve(url);
            }
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest req) {
                return handleNav(req.getUrl().toString());
            }
            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleNav(url);
            }
        });

        // 导入备份时选择 JSON 文件
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = cb;
                android.content.Intent i = new android.content.Intent(android.content.Intent.ACTION_GET_CONTENT);
                i.addCategory(android.content.Intent.CATEGORY_OPENABLE);
                i.setType("*/*");
                i.putExtra(android.content.Intent.EXTRA_MIME_TYPES,
                        new String[]{"application/json", "text/plain", "application/octet-stream"});
                try {
                    startActivityForResult(android.content.Intent.createChooser(i, "选择备份文件"), REQ_PICK);
                } catch (Exception e) {
                    fileCallback = null;
                    return false;
                }
                return true;
            }
        });

        web.addJavascriptInterface(new Bridge(), "Native");
        web.addJavascriptInterface(new ThemeBridge(this), "AndroidBridge");
        root.addView(web);
        setContentView(root);
        web.loadUrl(URL_INDEX);
    }

    @Override
    protected void onActivityResult(int req, int res, android.content.Intent data) {
        if (req == REQ_PICK) {
            Uri[] result = null;
            if (res == Activity.RESULT_OK && data != null && data.getData() != null) {
                result = new Uri[]{ data.getData() };
            }
            if (fileCallback != null) {
                fileCallback.onReceiveValue(result);
                fileCallback = null;
            }
            return;
        }
        super.onActivityResult(req, res, data);
    }

    @Override
    protected void onResume() {
        super.onResume();
        toastJs(null); // 唤醒页面做一次静默刷新
    }

    /* ---------------- 原生 HTTP 中转（行情接口没有 CORS 头，WebView 直接 fetch 会被拦） ---------------- */
    private class Bridge {

        @JavascriptInterface
        public void httpRequest(final String reqId, final String method, final String url,
                                final String headersJson, final String body, final int timeoutMs) {
            pool.execute(new Runnable() {
                public void run() {
                    HttpURLConnection conn = null;
                    try {
                        URL u = new URL(url);
                        String scheme = u.getProtocol();
                        if (!"https".equalsIgnoreCase(scheme) && !"http".equalsIgnoreCase(scheme)) {
                            replyError(reqId, "只支持 http/https");
                            return;
                        }
                        conn = (HttpURLConnection) u.openConnection();
                        conn.setRequestMethod(method == null ? "GET" : method);
                        int tmo = timeoutMs <= 0 ? 15000 : Math.min(timeoutMs, 60000);
                        conn.setConnectTimeout(Math.min(tmo, 15000));
                        conn.setReadTimeout(Math.min(Math.max(tmo, 5000), 30000));
                        conn.setInstanceFollowRedirects(true);
                        conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) Mobile");

                        if (headersJson != null && !headersJson.isEmpty()) {
                            JSONObject h = new JSONObject(headersJson);
                            Iterator<String> it = h.keys();
                            while (it.hasNext()) {
                                String k = it.next();
                                String v = h.optString(k, "");
                                if ("host".equalsIgnoreCase(k) || "content-length".equalsIgnoreCase(k)) continue;
                                conn.setRequestProperty(k, v);
                            }
                        }

                        if (body != null && !body.isEmpty()) {
                            conn.setDoOutput(true);
                            OutputStream os = conn.getOutputStream();
                            os.write(body.getBytes("UTF-8"));
                            os.flush();
                            os.close();
                        }

                        int code = conn.getResponseCode();
                        InputStream is = (code >= 200 && code < 400) ? conn.getInputStream() : conn.getErrorStream();
                        String text = is == null ? "" : readAll(is);
                        reply(reqId, code, text, null);
                    } catch (Exception e) {
                        replyError(reqId, e.getClass().getSimpleName() + ": " + e.getMessage());
                    } finally {
                        if (conn != null) conn.disconnect();
                    }
                }
            });
        }

        /** 导出备份 JSON 到「下载」目录 */
        @JavascriptInterface
        public void saveText(final String fileName, final String content, final String mime) {
            pool.execute(new Runnable() {
                public void run() {
                    try {
                        String name = fileName == null || fileName.isEmpty() ? ("持仓看板备份-" + localToday() + ".json") : fileName;
                        if (Build.VERSION.SDK_INT >= 29) {
                            ContentValues cv = new ContentValues();
                            cv.put(MediaStore.MediaColumns.DISPLAY_NAME, name);
                            cv.put(MediaStore.MediaColumns.MIME_TYPE, mime == null ? "application/json" : mime);
                            cv.put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
                            Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
                            if (uri == null) throw new Exception("无法创建文件");
                            OutputStream os = getContentResolver().openOutputStream(uri);
                            os.write(content.getBytes("UTF-8"));
                            os.flush();
                            os.close();
                            toastJs("已保存到 下载/" + name);
                        } else {
                            java.io.File dir = getExternalFilesDir(null);
                            java.io.File f = new java.io.File(dir, name);
                            java.io.FileOutputStream fo = new java.io.FileOutputStream(f);
                            fo.write(content.getBytes("UTF-8"));
                            fo.close();
                            toastJs("已保存到 " + f.getAbsolutePath());
                        }
                    } catch (Exception e) {
                        toastJs("保存失败: " + e.getMessage());
                    }
                }
            });
        }

        /** 在系统浏览器里打开公告等链接 */
        @JavascriptInterface
        public void openUrl(final String url) {
            runOnUiThread(new Runnable() {
                public void run() {
                    try {
                        startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, Uri.parse(url)));
                    } catch (Exception ignored) { }
                }
            });
        }

        @JavascriptInterface
        public String today() { return localToday(); }

        @JavascriptInterface
        public void toast(String msg) { toastJs(msg); }
    }

    private void reply(final String reqId, final int code, final String body, final String err) {
        runOnUiThread(new Runnable() {
            public void run() {
                if (web == null) return;
                JSONObject o = new JSONObject();
                try {
                    o.put("code", code);
                    o.put("body", body == null ? "" : body);
                    if (err != null) o.put("error", err);
                } catch (Exception ignored) { }
                String js = "window.__nativeHttpDone && window.__nativeHttpDone(" + jsStr(reqId) + "," + o.toString() + ")";
                web.evaluateJavascript(js, null);
            }
        });
    }

    private void replyError(String reqId, String msg) { reply(reqId, 0, "", msg); }

    private void toastJs(final String msg) {
        runOnUiThread(new Runnable() {
            public void run() {
                if (web == null) return;
                if (msg == null) {
                    // 从后台回到前台：让页面静默刷新一次行情
                    web.evaluateJavascript("window.__onResume && window.__onResume()", null);
                } else {
                    web.evaluateJavascript("window.__nativeToast && window.__nativeToast(" + jsStr(msg) + ")", null);
                }
            }
        });
    }

    private String localToday() {
        java.util.Calendar c = java.util.Calendar.getInstance();
        return String.format(java.util.Locale.US, "%04d-%02d-%02d",
                c.get(java.util.Calendar.YEAR), c.get(java.util.Calendar.MONTH) + 1,
                c.get(java.util.Calendar.DAY_OF_MONTH));
    }

    private String jsStr(String v) {
        if (v == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        for (char ch : v.toCharArray()) {
            switch (ch) {
                case '"':  sb.append("\\\""); break;
                case '\\': sb.append("\\\\"); break;
                case '\n': sb.append("\\n"); break;
                case '\r': sb.append("\\r"); break;
                case '\t': sb.append("\\t"); break;
                default:
                    if (ch < 0x20) sb.append(String.format("\\u%04x", (int) ch));
                    else sb.append(ch);
            }
        }
        return sb.append("\"").toString();
    }

    /** 读全部字节，按内容判断 UTF-8 还是 GBK（腾讯行情接口是 GBK） */
    private String readAll(InputStream in) throws Exception {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = in.read(buf)) > 0) bos.write(buf, 0, n);
        in.close();
        byte[] bytes = bos.toByteArray();
        String text = new String(bytes, "UTF-8");
        if (text.indexOf('\uFFFD') >= 0) {
            try { text = new String(bytes, "GBK"); } catch (Exception ignored) { }
        }
        return text;
    }

    /* ---------------- 资源与导航 ---------------- */

    private boolean handleNav(String url) {
        if (url != null && url.startsWith("https://" + HOST)) return false;
        try {
            startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW, Uri.parse(url)));
        } catch (Exception ignored) { }
        return true;
    }

    private WebResourceResponse serve(String url) {
        if (url == null || !url.startsWith("https://" + HOST + "/")) return null;
        String path = url.substring(("https://" + HOST + "/").length());
        int q = path.indexOf('?');
        if (q >= 0) path = path.substring(0, q);
        if (path.isEmpty()) path = "index.html";
        if (path.contains("..") || path.startsWith("/")) return notFound();
        try {
            Map<String, String> headers = new HashMap<>();
            headers.put("Cache-Control", "no-store");
            InputStream in = getAssets().open(path);
            return new WebResourceResponse(mimeOf(path), "utf-8", 200, "OK", headers, in);
        } catch (Exception e) {
            return notFound();
        }
    }

    private WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found",
                new HashMap<String, String>(), new ByteArrayInputStream("404".getBytes()));
    }

    private String mimeOf(String p) {
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".png")) return "image/png";
        return "application/octet-stream";
    }

    /* ---------------- 状态栏跟随深浅主题 ---------------- */

    private void applyBars(String theme) {
        boolean light = "light".equals(theme);
        int bg = light ? BG_LIGHT : BG_DARK;
        Window w = getWindow();
        w.setStatusBarColor(bg);
        w.setNavigationBarColor(bg);
        if (Build.VERSION.SDK_INT >= 23) {
            int flags = w.getDecorView().getSystemUiVisibility();
            if (light) flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            else flags &= ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
            w.getDecorView().setSystemUiVisibility(flags);
        }
    }

    static class ThemeBridge {
        private final MainActivity activity;
        ThemeBridge(MainActivity a) { this.activity = a; }
        @JavascriptInterface
        public void setTheme(String theme) {
            activity.runOnUiThread(new Runnable() {
                @Override public void run() { activity.applyBars(theme); }
            });
        }
    }

    @Override
    public void onBackPressed() {
        if (web != null) {
            web.evaluateJavascript(
                    "(function(){try{return window.__goBack&&window.__goBack()?'1':'0'}catch(e){return '0'}})()",
                    new ValueCallback<String>() {
                        @Override
                        public void onReceiveValue(String value) {
                            if (!"\"1\"".equals(value) && !"1".equals(value)) {
                                MainActivity.super.onBackPressed();
                            }
                        }
                    });
            return;
        }
        super.onBackPressed();
    }

    @Override
    protected void onDestroy() {
        pool.shutdownNow();
        if (web != null) { web.destroy(); web = null; }
        super.onDestroy();
    }
}
