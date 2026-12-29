package date.ayanami.detective;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.DisplayCutout;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.window.OnBackInvokedDispatcher;

import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/**
 * The game as an app: the page of the website over the whole screen, with its files inside (Site). So it plays without a
 * connection. Only the updates ask for one (Updater). What a browser does for the page besides is done here: Back, links,
 * and the file with the saves.
 */
public class MainActivity extends Activity {
    private static final int OPEN = 1;
    private static final int SAVE = 2;

    private FrameLayout root;
    private WebView web;
    private Updater updater;
    /** Ours, with the words in the language that the page is in. */
    private Context words = this;
    private ValueCallback<Uri[]> chosen;
    private String toSave;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Window window = getWindow();
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); // the auto mode needs no finger
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            window.getAttributes().layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        root = new FrameLayout(this);
        root.setBackgroundColor(Color.rgb(7, 13, 15)); // as --page in web/style.css: it is seen beside the camera
        // The page keeps clear of the camera, by the same width on both sides: so the picture stays in the middle.
        root.setOnApplyWindowInsetsListener((view, insets) -> {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return insets;
            DisplayCutout cutout = insets.getDisplayCutout();
            int sides = cutout == null ? 0 : Math.max(cutout.getSafeInsetLeft(), cutout.getSafeInsetRight());
            int ends = cutout == null ? 0 : Math.max(cutout.getSafeInsetTop(), cutout.getSafeInsetBottom());
            view.setPadding(sides, ends, sides, ends);
            return Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? WindowInsets.CONSUMED : insets.consumeDisplayCutout();
        });
        setContentView(root);
        fillScreen();
        openPage();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            getOnBackInvokedDispatcher().registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
        }
        String language = getPreferences(MODE_PRIVATE).getString("language", null);
        if (language != null) words = wordsIn(language); // an update may be found before the page has said it again
        updater = new Updater(this);
        updater.look();
    }

    private void openPage() {
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebSettings settings = web.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true); // the saves
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setUseWideViewPort(true);
        settings.setTextZoom(100);
        settings.setSupportZoom(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        web.setWebViewClient(new Pages(new Site(getAssets())));
        // It knows no full screen, so the page offers none: it has the whole screen already.
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> answer, FileChooserParams params) {
                if (chosen != null) chosen.onReceiveValue(null);
                chosen = answer;
                Intent open = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"); // few apps know JSON
                if (!start(open, OPEN)) {
                    chosen = null;
                    return false;
                }
                return true;
            }
        });
        web.addJavascriptInterface(new ForPage(), "DetectiveApp");
        root.addView(web, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        web.loadUrl(Site.GAME);
    }

    /** What the page finds of the app, see web/app.mjs. It is called on another thread. */
    private final class ForPage {
        @JavascriptInterface
        public void speak(String language) {
            runOnUiThread(() -> {
                getPreferences(MODE_PRIVATE).edit().putString("language", language).apply();
                words = wordsIn(language);
            });
        }

        @JavascriptInterface
        public void save(String name, String text) {
            runOnUiThread(() -> {
                toSave = text;
                Intent pick = new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
                        .setType("application/json").putExtra(Intent.EXTRA_TITLE, name);
                if (!start(pick, SAVE)) finishExport(R.string.not_saved);
            });
        }
    }

    private Context wordsIn(String language) {
        Configuration configuration = new Configuration(getResources().getConfiguration());
        configuration.setLocale(Locale.forLanguageTag(language));
        return createConfigurationContext(configuration);
    }

    String say(int id, Object... values) {
        return words.getString(id, values);
    }

    private boolean start(Intent intent, int code) {
        try {
            startActivityForResult(intent, code);
            return true;
        } catch (ActivityNotFoundException | SecurityException e) {
            return false;
        }
    }

    /** The page waits for this result. Cancelling the picker is silent. */
    private void finishExport(int message) {
        toSave = null;
        String result = message == 0 ? "cancelled" : message == R.string.saved ? "saved" : "failed";
        if (web != null) web.evaluateJavascript("document.dispatchEvent(new CustomEvent('appsave', {detail:'" + result + "'}))", null);
        if (message != 0) Toast.makeText(this, say(message), Toast.LENGTH_SHORT).show();
    }

    @Override
    protected void onActivityResult(int code, int result, Intent data) {
        super.onActivityResult(code, result, data);
        Uri place = result == RESULT_OK && data != null ? data.getData() : null;
        if (code == OPEN && chosen != null) {
            chosen.onReceiveValue(place == null ? null : new Uri[] { place });
            chosen = null;
        } else if (code == SAVE) {
            if (result != RESULT_OK || place == null || toSave == null) {
                finishExport(result == RESULT_CANCELED ? 0 : R.string.not_saved);
                return;
            }
            try (OutputStream out = getContentResolver().openOutputStream(place, "wt")) {
                out.write(toSave.getBytes(StandardCharsets.UTF_8));
            } catch (IOException | RuntimeException e) {
                finishExport(R.string.not_saved);
                return;
            }
            finishExport(R.string.saved);
        }
    }

    /** Without the bars of the system. They come for a moment when a finger comes in from the edge. */
    private void fillScreen() {
        Window window = getWindow();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            window.setDecorFitsSystemWindows(false);
            WindowInsetsController bars = window.getInsetsController();
            if (bars == null) return;
            bars.hide(WindowInsets.Type.systemBars());
            bars.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        } else {
            window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                    | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onWindowFocusChanged(boolean has) {
        super.onWindowFocusChanged(has);
        if (has) fillScreen(); // a dialog or the keyboard may have brought the bars back
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause(); // the page is told that it is hidden, and is silent
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        updater.resume();
    }

    @Override
    protected void onDestroy() {
        updater.close();
        closePage();
        super.onDestroy();
    }

    private void closePage() {
        if (web == null) return;
        root.removeView(web);
        web.destroy();
        web = null;
    }

    /** The page has the first use of it, see web/input.mjs. On the title screen it leads out, and the game waits. */
    private void back() {
        if (web == null) return;
        web.evaluateJavascript("!document.dispatchEvent(new Event('appback', { cancelable: true }))", (isUsed) -> {
            if (!"true".equals(isUsed)) moveTaskToBack(true);
        });
    }

    /** Before Android 13 it is a key. */
    @Override
    public boolean dispatchKeyEvent(KeyEvent event) {
        if (event.getKeyCode() != KeyEvent.KEYCODE_BACK || Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) return super.dispatchKeyEvent(event);
        if (event.getAction() == KeyEvent.ACTION_UP && !event.isCanceled()) back();
        return true;
    }

    private final class Pages extends WebViewClient {
        private final Site site;

        Pages(Site site) {
            this.site = site;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            return site.answer(request); // never null, which would ask the network
        }

        /** Links to elsewhere open in the browser. */
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (Site.has(request.getUrl())) return false;
            if (String.valueOf(request.getUrl().getScheme()).matches("https?")) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                } catch (ActivityNotFoundException e) {
                    // There is no browser.
                }
            }
            return true;
        }

        /** The phone was short of memory while the game was in the background, for example. */
        @Override
        public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            closePage();
            openPage();
            return true;
        }
    }
}
