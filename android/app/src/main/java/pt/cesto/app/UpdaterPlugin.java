package pt.cesto.app;

import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import androidx.activity.result.ActivityResult;
import androidx.core.content.FileProvider;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Atualização da app sem loja: descarrega o APK das Releases do GitHub para a cache,
 * confere o SHA-256 (e que é o mesmo pacote, assinado com a mesma chave, com versão maior)
 * e abre o instalador do Android, que pede SEMPRE confirmação à pessoa.
 *
 * JS: canInstall() · openInstallSettings() · download({ url, shaUrl }) + eventos "progress" · cancel() · install()
 * O SHA-256 vem do ficheiro cesto.apk.sha256 da mesma release (lido aqui: o GitHub não deixa o WebView lê-lo).
 */
@CapacitorPlugin(name = "CestoUpdater")
public class UpdaterPlugin extends Plugin {

    private static final int MAX_REDIRECTS = 5;
    private static final long MAX_BYTES = 150L * 1024 * 1024;
    private final AtomicBoolean cancelled = new AtomicBoolean(false);
    private final AtomicBoolean busy = new AtomicBoolean(false);
    /** Caminho do último APK verificado (só esse pode ser instalado). */
    private volatile File verified = null;
    private volatile String verifiedHash = null;

    private File updatesDir() {
        File d = new File(getContext().getCacheDir(), "updates");
        if (!d.exists()) //noinspection ResultOfMethodCallIgnored
            d.mkdirs();
        return d;
    }

    private boolean canRequestInstalls() {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O || getContext().getPackageManager().canRequestPackageInstalls();
    }

    @PluginMethod
    public void canInstall(PluginCall call) {
        JSObject r = new JSObject();
        r.put("allowed", canRequestInstalls());
        call.resolve(r);
    }

    /** Abre "Instalar apps desconhecidas" para o Cesto; ao voltar diz se já está autorizado. */
    @PluginMethod
    public void openInstallSettings(PluginCall call) {
        if (canRequestInstalls()) {
            JSObject r = new JSObject();
            r.put("allowed", true);
            call.resolve(r);
            return;
        }
        Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + getContext().getPackageName()));
        startActivityForResult(call, i, "installSettingsResult");
    }

    @ActivityCallback
    private void installSettingsResult(PluginCall call, ActivityResult result) {
        if (call == null) return;
        JSObject r = new JSObject();
        r.put("allowed", canRequestInstalls());
        call.resolve(r);
    }

    @PluginMethod
    public void cancel(PluginCall call) {
        cancelled.set(true);
        call.resolve();
    }

    @PluginMethod
    public void download(PluginCall call) {
        String url = call.getString("url", "");
        String shaUrl = call.getString("shaUrl", "");
        if (!UpdateRules.isAllowedApkUrl(url) || !UpdateRules.isAllowedShaUrl(shaUrl) || !UpdateRules.sameRelease(url, shaUrl)) {
            call.reject("O endereço do ficheiro não é o das Releases do Cesto.", "BAD_URL");
            return;
        }
        if (!busy.compareAndSet(false, true)) {
            call.reject("Já há uma descarga a decorrer.", "BUSY");
            return;
        }
        cancelled.set(false);
        verified = null;
        new Thread(() -> {
            File part = new File(updatesDir(), "cesto.apk.part");
            File apk = new File(updatesDir(), "cesto.apk");
            try {
                //noinspection ResultOfMethodCallIgnored
                apk.delete();
                File shaFile = new File(updatesDir(), "cesto.apk.sha256");
                fetch(shaUrl, shaFile, 4096, false);
                String expected;
                try (InputStream in = new FileInputStream(shaFile)) {
                    byte[] b = new byte[4096];
                    int n = in.read(b);
                    expected = UpdateRules.parseShaFile(n > 0 ? new String(b, 0, n, java.nio.charset.StandardCharsets.UTF_8) : "");
                }
                //noinspection ResultOfMethodCallIgnored
                shaFile.delete();
                if (expected == null) {
                    call.reject("Falta o código de verificação (SHA-256) desta versão.", "NO_HASH");
                    return;
                }
                String hash = fetch(url, part, MAX_BYTES, true);
                if (!UpdateRules.sameHash(expected, hash)) {
                    //noinspection ResultOfMethodCallIgnored
                    part.delete();
                    call.reject("O ficheiro descarregado não é válido.", "BAD_HASH");
                    return;
                }
                String bad = checkApk(part);
                if (bad != null) {
                    //noinspection ResultOfMethodCallIgnored
                    part.delete();
                    call.reject(bad, "BAD_APK");
                    return;
                }
                if (!part.renameTo(apk)) throw new IOException("rename");
                verified = apk;
                verifiedHash = hash;
                JSObject r = new JSObject();
                r.put("size", apk.length());
                call.resolve(r);
            } catch (CancelledException e) {
                //noinspection ResultOfMethodCallIgnored
                part.delete();
                call.reject("Descarga cancelada.", "CANCELLED");
            } catch (SecurityException e) {
                //noinspection ResultOfMethodCallIgnored
                part.delete();
                call.reject("O ficheiro veio de um endereço não autorizado.", "BAD_URL");
            } catch (Exception e) {
                //noinspection ResultOfMethodCallIgnored
                part.delete();
                call.reject("Não foi possível descarregar. Verifica a internet.", "NETWORK");
            } finally {
                busy.set(false);
            }
        }, "cesto-update").start();
    }

    private static final class CancelledException extends Exception {}

    /** Descarrega seguindo os redirecionamentos à mão (cada salto é verificado) e devolve o SHA-256. */
    private String fetch(String start, File out, long maxBytes, boolean progress) throws Exception {
        String current = start;
        for (int hop = 0; hop <= MAX_REDIRECTS; hop++) {
            if (hop > 0 && !UpdateRules.isAllowedRedirect(current)) throw new SecurityException("redirect");
            HttpURLConnection c = (HttpURLConnection) new URL(current).openConnection();
            c.setInstanceFollowRedirects(false);
            c.setConnectTimeout(20000);
            c.setReadTimeout(30000);
            c.setRequestProperty("User-Agent", "Cesto-app-updater");
            c.setRequestProperty("Accept", "application/octet-stream");
            int code = c.getResponseCode();
            if (code >= 300 && code < 400) {
                String loc = c.getHeaderField("Location");
                c.disconnect();
                if (loc == null) throw new IOException("redirect sem destino");
                current = new URL(new URL(current), loc).toString();
                continue;
            }
            if (code != 200) {
                c.disconnect();
                throw new IOException("HTTP " + code);
            }
            long total = c.getContentLengthLong();
            if (total > maxBytes) throw new IOException("grande demais");
            MessageDigest md = UpdateRules.sha256();
            try (InputStream in = c.getInputStream(); OutputStream os = new FileOutputStream(out)) {
                byte[] buf = new byte[64 * 1024];
                long got = 0;
                int lastPct = -1;
                long lastEmit = 0;
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (cancelled.get()) throw new CancelledException();
                    os.write(buf, 0, n);
                    md.update(buf, 0, n);
                    got += n;
                    if (got > maxBytes) throw new IOException("grande demais");
                    int pct = total > 0 ? (int) Math.min(100, got * 100 / total) : -1;
                    long now = System.currentTimeMillis();
                    if (progress && pct != lastPct && now - lastEmit > 150) {
                        lastPct = pct;
                        lastEmit = now;
                        JSObject p = new JSObject();
                        p.put("percent", pct);
                        p.put("received", got);
                        p.put("total", total);
                        notifyListeners("progress", p);
                    }
                }
            } finally {
                c.disconnect();
            }
            if (progress) {
                JSObject done = new JSObject();
                done.put("percent", 100);
                notifyListeners("progress", done);
            }
            return UpdateRules.hex(md.digest());
        }
        throw new IOException("demasiados redirecionamentos");
    }

    /** O APK é o Cesto, com versão maior e a mesma assinatura? (senão o Android recusaria a atualização) */
    @SuppressWarnings("deprecation")
    private String checkApk(File f) {
        PackageManager pm = getContext().getPackageManager();
        String pkg = getContext().getPackageName();
        int flags = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
        PackageInfo archive = pm.getPackageArchiveInfo(f.getAbsolutePath(), flags);
        if (archive == null || !pkg.equals(archive.packageName)) return "O ficheiro não é a app Cesto.";
        try {
            PackageInfo installed = pm.getPackageInfo(pkg, flags);
            long newCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? archive.getLongVersionCode() : archive.versionCode;
            long oldCode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P ? installed.getLongVersionCode() : installed.versionCode;
            if (newCode <= oldCode) return "Esta versão não é mais recente do que a instalada.";
            if (!signers(archive).equals(signers(installed))) return "O ficheiro não está assinado pelo Cesto.";
        } catch (PackageManager.NameNotFoundException e) {
            return "Não foi possível confirmar a versão instalada.";
        }
        return null;
    }

    @SuppressWarnings("deprecation")
    private static Set<String> signers(PackageInfo p) {
        Signature[] sigs;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            sigs = p.signingInfo == null ? new Signature[0]
                : (p.signingInfo.hasMultipleSigners() ? p.signingInfo.getApkContentsSigners() : p.signingInfo.getSigningCertificateHistory());
        } else {
            sigs = p.signatures == null ? new Signature[0] : p.signatures;
        }
        Set<String> out = new HashSet<>();
        for (Signature s : sigs) {
            try (InputStream in = new java.io.ByteArrayInputStream(s.toByteArray())) {
                out.add(UpdateRules.sha256Hex(in));
            } catch (IOException ignored) {
                // nunca acontece com um ByteArrayInputStream
            }
        }
        return out;
    }

    /** Abre o instalador do Android com o último APK verificado. O Android pede confirmação. */
    @PluginMethod
    public void install(PluginCall call) {
        File apk = verified;
        if (apk == null || !apk.exists()) {
            call.reject("Descarrega a versão outra vez.", "NOT_READY");
            return;
        }
        if (!canRequestInstalls()) {
            call.reject("Falta autorizar a instalação de apps.", "NO_PERMISSION");
            return;
        }
        // confirma outra vez que o ficheiro não mudou desde a verificação
        try (InputStream in = new FileInputStream(apk)) {
            if (!UpdateRules.sameHash(verifiedHash, UpdateRules.sha256Hex(in))) {
                //noinspection ResultOfMethodCallIgnored
                apk.delete();
                verified = null;
                call.reject("O ficheiro descarregado não é válido.", "BAD_HASH");
                return;
            }
        } catch (IOException e) {
            call.reject("Descarrega a versão outra vez.", "NOT_READY");
            return;
        }
        Uri uri = FileProvider.getUriForFile(getContext(), getContext().getPackageName() + ".fileprovider", apk);
        Intent i = new Intent(Intent.ACTION_VIEW);
        i.setDataAndType(uri, "application/vnd.android.package-archive");
        i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            getContext().startActivity(i);
            call.resolve();
        } catch (Exception e) {
            call.reject("Não foi possível abrir o instalador.", "NO_INSTALLER");
        }
    }
}
