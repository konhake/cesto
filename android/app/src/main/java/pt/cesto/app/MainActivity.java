package pt.cesto.app;

import android.os.Bundle;
import android.webkit.WebSettings;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // plugin local: descarregar e instalar a versão nova (ver UpdaterPlugin)
        registerPlugin(UpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
        // A app vem de https://localhost (servidor interno do Capacitor): o WebView não precisa de file://.
        // A depuração do WebView fica só nas builds de debug (o Capacitor decide pelo FLAG_DEBUGGABLE).
        if (getBridge() != null && getBridge().getWebView() != null) {
            WebSettings s = getBridge().getWebView().getSettings();
            s.setAllowFileAccess(false);
            s.setAllowFileAccessFromFileURLs(false);
            s.setAllowUniversalAccessFromFileURLs(false);
        }
    }
}
