package pt.cesto.app;

import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;
import java.util.regex.Pattern;

/**
 * Regras do descarregamento do APK, sem Android (testáveis com JUnit):
 * só https, só as Releases deste repositório, redirecionamentos só para o armazenamento do GitHub,
 * e comparação do SHA-256. O mesmo que shared/update.ts faz do lado da app.
 */
public final class UpdateRules {

    public static final String REPO = "konhake/cesto";
    private static final String RELEASE = "^/" + Pattern.quote(REPO) + "/releases/download/v\\d+\\.\\d+\\.\\d+(?:-[0-9A-Za-z.-]+)?/";
    private static final Pattern APK_PATH = Pattern.compile(RELEASE + "cesto\\.apk$");
    private static final Pattern SHA_PATH = Pattern.compile(RELEASE + "cesto\\.apk\\.sha256$");
    private static final Pattern SHA_LINE = Pattern.compile("^\\s*([0-9a-fA-F]{64})(?:\\s+\\*?[\\w.-]+)?\\s*$");
    private static final Pattern SHA_HEX = Pattern.compile("^[0-9a-f]{64}$");
    public static final List<String> DOWNLOAD_HOSTS = Arrays.asList(
        "github.com",
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com"
    );

    private UpdateRules() {}

    /** O pedido inicial: https://github.com/konhake/cesto/releases/download/vX.Y.Z/cesto.apk */
    public static boolean isAllowedApkUrl(String url) {
        return releaseFile(url, APK_PATH);
    }

    /** O ficheiro de verificação da mesma release: …/vX.Y.Z/cesto.apk.sha256 */
    public static boolean isAllowedShaUrl(String url) {
        return releaseFile(url, SHA_PATH);
    }

    /** Os dois ficheiros têm de ser da mesma versão (vX.Y.Z). */
    public static boolean sameRelease(String apkUrl, String shaUrl) {
        try {
            String a = new URI(apkUrl).getRawPath();
            String b = new URI(shaUrl).getRawPath();
            return a != null && b != null && a.substring(0, a.lastIndexOf('/')).equals(b.substring(0, b.lastIndexOf('/')));
        } catch (Exception e) {
            return false;
        }
    }

    private static boolean releaseFile(String url, Pattern path) {
        try {
            URI u = new URI(url);
            if (!"https".equals(u.getScheme()) || u.getRawUserInfo() != null || u.getPort() != -1) return false;
            if (!"github.com".equals(u.getHost())) return false;
            String p = u.normalize().getRawPath();
            return p != null && p.equals(u.getRawPath()) && path.matcher(p).matches();
        } catch (Exception e) {
            return false;
        }
    }

    /** Conteúdo de cesto.apk.sha256 ("<hash>  cesto.apk" ou só o hash) → hash em minúsculas, ou null. */
    public static String parseShaFile(String text) {
        if (text == null) return null;
        for (String line : text.split("\\r?\\n")) {
            if (line.trim().isEmpty()) continue;
            java.util.regex.Matcher m = SHA_LINE.matcher(line);
            return m.matches() ? m.group(1).toLowerCase(Locale.ROOT) : null;
        }
        return null;
    }

    /** Cada salto de redirecionamento: https e um anfitrião do GitHub. */
    public static boolean isAllowedRedirect(String url) {
        try {
            URI u = new URI(url);
            return "https".equals(u.getScheme()) && u.getRawUserInfo() == null && u.getHost() != null
                && DOWNLOAD_HOSTS.contains(u.getHost().toLowerCase(Locale.ROOT));
        } catch (Exception e) {
            return false;
        }
    }

    /** "ABC…" → "abc…" se for um SHA-256 em hexadecimal; senão null. */
    public static String normalizeSha256(String hex) {
        if (hex == null) return null;
        String h = hex.trim().toLowerCase(Locale.ROOT);
        return SHA_HEX.matcher(h).matches() ? h : null;
    }

    public static MessageDigest sha256() {
        try {
            return MessageDigest.getInstance("SHA-256");
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    public static String hex(byte[] digest) {
        StringBuilder sb = new StringBuilder(digest.length * 2);
        for (byte b : digest) sb.append(String.format(Locale.ROOT, "%02x", b));
        return sb.toString();
    }

    public static String sha256Hex(InputStream in) throws IOException {
        MessageDigest md = sha256();
        byte[] buf = new byte[64 * 1024];
        int n;
        while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
        return hex(md.digest());
    }

    /** Comparação em tempo constante (não revela onde difere). */
    public static boolean sameHash(String expected, String actual) {
        String a = normalizeSha256(expected);
        String b = normalizeSha256(actual);
        return a != null && b != null && MessageDigest.isEqual(a.getBytes(), b.getBytes());
    }
}
