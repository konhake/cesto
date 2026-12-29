package pt.cesto.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import java.io.ByteArrayInputStream;
import java.nio.charset.StandardCharsets;
import org.junit.Test;

/** Regras do descarregamento do APK: URL permitido, redirecionamentos e SHA-256 (ok e falha). */
public class UpdateRulesTest {

    @Test
    public void soAsReleasesDesteRepositorio() {
        assertTrue(UpdateRules.isAllowedApkUrl("https://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk"));
        assertTrue(UpdateRules.isAllowedApkUrl("https://github.com/konhake/cesto/releases/download/v1.5.0-beta.1/cesto.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("http://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("https://github.com/outro/cesto/releases/download/v1.5.0/cesto.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("https://github.com/konhake/cesto/releases/download/v1.5.0/outro.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("https://github.com.evil.test/konhake/cesto/releases/download/v1.5.0/cesto.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("https://u:p@github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("https://github.com:8443/konhake/cesto/releases/download/v1.5.0/cesto.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("https://github.com/konhake/cesto/releases/download/v1.5.0/../../x/cesto.apk"));
        assertFalse(UpdateRules.isAllowedApkUrl("nada"));
    }

    @Test
    public void ficheiroDeVerificacaoDaMesmaRelease() {
        String apk = "https://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk";
        String sha = "https://github.com/konhake/cesto/releases/download/v1.5.0/cesto.apk.sha256";
        assertTrue(UpdateRules.isAllowedShaUrl(sha));
        assertFalse(UpdateRules.isAllowedShaUrl(apk));
        assertTrue(UpdateRules.sameRelease(apk, sha));
        assertFalse(UpdateRules.sameRelease(apk, "https://github.com/konhake/cesto/releases/download/v1.4.0/cesto.apk.sha256"));
        String h = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        assertEquals(h, UpdateRules.parseShaFile(h.toUpperCase() + "  cesto.apk\n"));
        assertEquals(h, UpdateRules.parseShaFile("\n" + h));
        assertNull(UpdateRules.parseShaFile("<html>Not Found</html>"));
        assertNull(UpdateRules.parseShaFile(""));
    }

    @Test
    public void redirecionamentosSoParaOGithub() {
        assertTrue(UpdateRules.isAllowedRedirect("https://objects.githubusercontent.com/github-production-release-asset/1"));
        assertTrue(UpdateRules.isAllowedRedirect("https://release-assets.githubusercontent.com/x"));
        assertFalse(UpdateRules.isAllowedRedirect("http://objects.githubusercontent.com/x"));
        assertFalse(UpdateRules.isAllowedRedirect("https://evil.test/cesto.apk"));
        assertFalse(UpdateRules.isAllowedRedirect("https://objects.githubusercontent.com.evil.test/x"));
    }

    @Test
    public void sha256CertoEErrado() throws Exception {
        // SHA-256 de "abc" (vetor de teste do NIST)
        String abc = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
        String got = UpdateRules.sha256Hex(new ByteArrayInputStream("abc".getBytes(StandardCharsets.UTF_8)));
        assertEquals(abc, got);
        assertTrue(UpdateRules.sameHash(abc.toUpperCase(), got));
        String outro = UpdateRules.sha256Hex(new ByteArrayInputStream("abd".getBytes(StandardCharsets.UTF_8)));
        assertFalse(UpdateRules.sameHash(abc, outro));
        assertFalse(UpdateRules.sameHash(null, got));
        assertFalse(UpdateRules.sameHash("abc", got));
        assertNull(UpdateRules.normalizeSha256("<html>"));
    }
}
