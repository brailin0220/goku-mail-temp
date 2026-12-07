package com.brailin.gokumailtemp;

import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.webkit.JavascriptInterface;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Goku Mail Temp — app original de Brailin.
 * La interfaz vive en assets/index.html (una sola página HTML/CSS/JS en
 * español). TODAS las llamadas a las APIs de correo temporal pasan por
 * este puente Java: las APIs no envían cabeceras CORS, así que un fetch
 * directo desde el WebView fallaría; aquí se usa HttpURLConnection en un
 * hilo en segundo plano y la respuesta vuelve a la página por
 * evaluateJavascript con un id de callback.
 * Desde la v1.1 hay tres servicios: mail.tm (método api, base fija),
 * temp-mail.io y TempMail.lol (método apiUrl, dirección completa).
 */
public class MainActivity extends Activity {

    private WebView web;
    private final ExecutorService pool = Executors.newCachedThreadPool();
    private static final String API = "https://api.mail.tm";

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        web.addJavascriptInterface(new Bridge(), "AndroidBridge");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override
    public void onBackPressed() {
        web.evaluateJavascript("window.__onBack && window.__onBack()", null);
    }

    /** Llamado desde JS cuando la página no consumió el botón atrás. */
    public void exitApp() {
        runOnUiThread(new Runnable() {
            @Override public void run() { finish(); }
        });
    }

    private void callback(final int id, final int status, final String body) {
        final String js = "window.__bridgeCb(" + id + "," + status + ","
                + JSONObject.quote(body == null ? "" : body) + ")";
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (web != null) web.evaluateJavascript(js, null);
            }
        });
    }

    public class Bridge {

        /**
         * Petición HTTP genérica a api.mail.tm (base fija).
         * @param id          id de callback registrado en la página
         * @param method      GET/POST/PATCH/DELETE
         * @param path        ruta que empieza con "/" (p. ej. "/messages")
         * @param body        cuerpo JSON o cadena vacía
         * @param token       token Bearer o cadena vacía
         * @param contentType Content-Type o cadena vacía (defecto application/json)
         */
        @JavascriptInterface
        public void api(final int id, final String method, final String path,
                        final String body, final String token, final String contentType) {
            execHttp(id, API + path, method, body, token, contentType);
        }

        /**
         * Igual que api(), pero con la dirección completa: lo usan los
         * demás servicios de la v1.1 (temp-mail.io y TempMail.lol), cuyo
         * token viaja dentro de la propia dirección (?token=...).
         */
        @JavascriptInterface
        public void apiUrl(final int id, final String method, final String url,
                           final String body, final String token, final String contentType) {
            execHttp(id, url, method, body, token, contentType);
        }

        private void execHttp(final int id, final String fullUrl, final String method,
                              final String body, final String token, final String contentType) {
            pool.execute(new Runnable() {
                @Override public void run() {
                    int status = 0;
                    String out = "";
                    HttpURLConnection c = null;
                    try {
                        c = (HttpURLConnection) new URL(fullUrl).openConnection();
                        c.setRequestMethod(method);
                        c.setConnectTimeout(20000);
                        c.setReadTimeout(20000);
                        c.setRequestProperty("Accept", "application/json");
                        // User-Agent de navegador: algún servicio (TempMail.lol,
                        // tras Cloudflare) bloquea agentes no-navegador.
                        c.setRequestProperty("User-Agent",
                                "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 "
                                + "(KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36");
                        // Cookies por host (v1.2): Guerrilla Mail mantiene la
                        // sesión del buzón con una cookie; sin guardarla, cada
                        // llamada abriría una sesión nueva y vacía.
                        String cookieHdr = cookieHeaderFor(c.getURL().getHost());
                        if (cookieHdr.length() > 0) {
                            c.setRequestProperty("Cookie", cookieHdr);
                        }
                        if (token != null && token.length() > 0) {
                            c.setRequestProperty("Authorization", "Bearer " + token);
                        }
                        if (body != null && body.length() > 0) {
                            String ct = (contentType != null && contentType.length() > 0)
                                    ? contentType : "application/json";
                            c.setRequestProperty("Content-Type", ct);
                            c.setDoOutput(true);
                            OutputStream os = c.getOutputStream();
                            os.write(body.getBytes("UTF-8"));
                            os.flush();
                            os.close();
                        }
                        status = c.getResponseCode();
                        storeCookies(c.getURL().getHost(), c);
                        InputStream is = (status >= 200 && status < 400)
                                ? c.getInputStream() : c.getErrorStream();
                        if (is != null) {
                            BufferedReader br = new BufferedReader(
                                    new InputStreamReader(is, "UTF-8"));
                            StringBuilder sb = new StringBuilder();
                            String line;
                            while ((line = br.readLine()) != null) sb.append(line);
                            br.close();
                            out = sb.toString();
                        }
                    } catch (Exception e) {
                        status = 0;
                        out = String.valueOf(e.getMessage());
                    } finally {
                        if (c != null) c.disconnect();
                    }
                    callback(id, status, out);
                }
            });
        }

        /* ===== Cookies por host, persistentes (v1.2) ===== */
        private Map<String, String> readCookieStore() {
            Map<String, String> out = new HashMap<String, String>();
            SharedPreferences sp = getSharedPreferences("gmt_cookies", MODE_PRIVATE);
            String raw = sp.getString("jar", "");
            if (raw != null && raw.length() > 0) {
                for (String pair : raw.split("\n")) {
                    int i = pair.indexOf('=');
                    if (i > 0) out.put(pair.substring(0, i), pair.substring(i + 1));
                }
            }
            return out;
        }

        private synchronized String cookieHeaderFor(String host) {
            String stored = readCookieStore().get(host);
            return stored == null ? "" : stored;
        }

        private synchronized void storeCookies(String host, HttpURLConnection c) {
            List<String> setCookies = null;
            for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) {
                if (e.getKey() != null && e.getKey().equalsIgnoreCase("Set-Cookie")) {
                    setCookies = e.getValue();
                    break;
                }
            }
            if (setCookies == null || setCookies.isEmpty()) return;
            Map<String, String> jar = new HashMap<String, String>();
            String existing = cookieHeaderFor(host);
            if (existing.length() > 0) {
                for (String kv : existing.split("; ")) {
                    int i = kv.indexOf('=');
                    if (i > 0) jar.put(kv.substring(0, i), kv.substring(i + 1));
                }
            }
            for (String sc : setCookies) {
                String first = sc.split(";", 2)[0];
                int i = first.indexOf('=');
                if (i > 0) jar.put(first.substring(0, i).trim(), first.substring(i + 1).trim());
            }
            StringBuilder sb = new StringBuilder();
            for (Map.Entry<String, String> e : jar.entrySet()) {
                if (sb.length() > 0) sb.append("; ");
                sb.append(e.getKey()).append('=').append(e.getValue());
            }
            Map<String, String> all = readCookieStore();
            all.put(host, sb.toString());
            StringBuilder raw = new StringBuilder();
            for (Map.Entry<String, String> e : all.entrySet()) {
                if (raw.length() > 0) raw.append('\n');
                raw.append(e.getKey()).append('=').append(e.getValue());
            }
            getSharedPreferences("gmt_cookies", MODE_PRIVATE)
                    .edit().putString("jar", raw.toString()).apply();
        }

        /** Código de versión de ESTA app instalada (para el chequeo de actualización). */
        @JavascriptInterface
        public int appVersionCode() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            } catch (Exception e) {
                return 0;
            }
        }

        /** Abre una dirección en el navegador del teléfono (botón de actualizar). */
        @JavascriptInterface
        public void openUrl(final String url) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                        startActivity(i);
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this,
                                "No se pudo abrir el navegador", Toast.LENGTH_LONG).show();
                    }
                }
            });
        }

        /** Descarga un adjunto (mejor esfuerzo) a Descargas/GokuMailTemp. */
        @JavascriptInterface
        public void download(final int id, final String path, final String token,
                             final String fileName) {
            pool.execute(new Runnable() {
                @Override public void run() {
                    int status = 0;
                    String out = "";
                    HttpURLConnection c = null;
                    try {
                        c = (HttpURLConnection) new URL(API + path).openConnection();
                        c.setConnectTimeout(20000);
                        c.setReadTimeout(30000);
                        if (token != null && token.length() > 0) {
                            c.setRequestProperty("Authorization", "Bearer " + token);
                        }
                        status = c.getResponseCode();
                        if (status >= 200 && status < 300) {
                            InputStream is = c.getInputStream();
                            String safe = (fileName == null || fileName.length() == 0)
                                    ? "adjunto" : fileName.replaceAll("[\\\\/:*?\"<>|]", "_");
                            if (Build.VERSION.SDK_INT >= 29) {
                                ContentValues v = new ContentValues();
                                v.put(MediaStore.Downloads.DISPLAY_NAME, safe);
                                v.put(MediaStore.Downloads.RELATIVE_PATH,
                                        Environment.DIRECTORY_DOWNLOADS + "/GokuMailTemp");
                                Uri uri = getContentResolver().insert(
                                        MediaStore.Downloads.EXTERNAL_CONTENT_URI, v);
                                OutputStream os = getContentResolver().openOutputStream(uri);
                                copy(is, os);
                            } else {
                                File dir = new File(getExternalFilesDir(
                                        Environment.DIRECTORY_DOWNLOADS), "GokuMailTemp");
                                if (!dir.exists()) dir.mkdirs();
                                copy(is, new FileOutputStream(new File(dir, safe)));
                            }
                            out = "OK";
                        } else {
                            out = "HTTP " + status;
                        }
                    } catch (Exception e) {
                        status = 0;
                        out = String.valueOf(e.getMessage());
                    } finally {
                        if (c != null) c.disconnect();
                    }
                    callback(id, status, out);
                }
            });
        }

        private void copy(InputStream is, OutputStream os) throws Exception {
            byte[] buf = new byte[8192];
            int n;
            while ((n = is.read(buf)) > 0) os.write(buf, 0, n);
            os.flush();
            os.close();
            is.close();
        }

        @JavascriptInterface
        public void copyText(final String text) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    ClipboardManager cm = (ClipboardManager)
                            getSystemService(Context.CLIPBOARD_SERVICE);
                    cm.setPrimaryClip(ClipData.newPlainText("Goku Mail Temp", text));
                    Toast.makeText(MainActivity.this, "Copiado", Toast.LENGTH_SHORT).show();
                }
            });
        }

        @JavascriptInterface
        public void toast(final String msg) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    Toast.makeText(MainActivity.this, msg, Toast.LENGTH_SHORT).show();
                }
            });
        }

        /** Abre el correo personal del teléfono para responder / reenviar. */
        @JavascriptInterface
        public void mailto(final String to, final String subject, final String body) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        Intent i = new Intent(Intent.ACTION_SENDTO);
                        i.setData(Uri.parse("mailto:"));
                        if (to != null && to.length() > 0) {
                            i.putExtra(Intent.EXTRA_EMAIL, new String[]{to});
                        }
                        i.putExtra(Intent.EXTRA_SUBJECT, subject == null ? "" : subject);
                        i.putExtra(Intent.EXTRA_TEXT, body == null ? "" : body);
                        startActivity(Intent.createChooser(i, "Responder con tu correo"));
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this,
                                "No hay una app de correo en el teléfono",
                                Toast.LENGTH_LONG).show();
                    }
                }
            });
        }

        @JavascriptInterface
        public void exit() {
            exitApp();
        }
    }
}
