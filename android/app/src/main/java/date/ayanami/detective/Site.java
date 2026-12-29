package date.ayanami.detective;

import android.content.res.AssetFileDescriptor;
import android.content.res.AssetManager;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;

import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;

/** Answers the page's requests from the files in the app, as a server would: a file, a part of it, or 404. */
final class Site {
    /** Android keeps this name for apps that do so. It has to stay for good: the web view keeps the saves by it. */
    static final String HOST = "appassets.androidplatform.net";
    static final String GAME = "https://" + HOST + "/play";

    private static final Map<String, String> TYPES = new HashMap<>();
    static {
        TYPES.put("html", "text/html");
        TYPES.put("css", "text/css");
        TYPES.put("mjs", "text/javascript");
        TYPES.put("js", "text/javascript");
        TYPES.put("json", "application/json");
        TYPES.put("png", "image/png");
        TYPES.put("jpg", "image/jpeg");
        TYPES.put("webp", "image/webp");
        TYPES.put("webm", "audio/webm");
        TYPES.put("opus", "audio/ogg");
        TYPES.put("woff2", "font/woff2");
    }

    private final AssetManager assets;

    Site(AssetManager assets) {
        this.assets = assets;
    }

    static boolean has(Uri address) {
        return "https".equals(address.getScheme()) && HOST.equals(address.getHost());
    }

    WebResourceResponse answer(WebResourceRequest request) {
        String method = request.getMethod();
        String path = request.getUrl().getPath();
        if (!has(request.getUrl()) || path == null || !("GET".equals(method) || "HEAD".equals(method))) return refuse(403, "Forbidden");
        String name = path.equals("/play") ? "play.html" : path.replaceFirst("^/", "");
        String type = TYPES.get(name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT));
        if (type == null) type = "application/octet-stream"; // the game's own kinds
        String charset = type.startsWith("text/") || type.endsWith("json") ? "utf-8" : null;

        Map<String, String> headers = new HashMap<>();
        headers.put("Accept-Ranges", "bytes");
        headers.put("Cache-Control", "no-cache"); // an update brings new files under the same names
        try {
            String wanted = rangeIn(request);
            if (wanted == null) {
                InputStream file = assets.open(name, AssetManager.ACCESS_STREAMING);
                headers.put("X-Size", String.valueOf(file.available())); // unpacked, for the bar of the preloader
                return new WebResourceResponse(type, charset, 200, "OK", headers, file);
            }
            AssetFileDescriptor file = assets.openFd(name); // only of pictures and sound, which are stored whole, see build.gradle
            long size = file.getLength();
            long[] range = rangeOf(wanted, size);
            if (range == null) {
                file.close();
                return refuse(416, "Range Not Satisfiable");
            }
            headers.put("Content-Range", "bytes " + range[0] + "-" + range[1] + "/" + size);
            InputStream whole;
            try {
                whole = file.createInputStream(); // closes the file with itself
            } catch (IOException e) {
                file.close();
                throw e;
            }
            // The web view goes to the first byte itself, and gives the length. The end is ours.
            return new WebResourceResponse(type, charset, 206, "Partial Content", headers, new Beginning(whole, range[1] + 1));
        } catch (IOException e) {
            return refuse(404, "Not Found");
        }
    }

    private static String rangeIn(WebResourceRequest request) {
        for (Map.Entry<String, String> header : request.getRequestHeaders().entrySet()) {
            if ("range".equalsIgnoreCase(header.getKey())) return header.getValue();
        }
        return null;
    }

    /** The first and the last byte that a Range header asks for, or null if the file has none of them. */
    private static long[] rangeOf(String header, long size) {
        String[] ends = header.trim().replaceFirst("^bytes=", "").split("-", -1);
        if (ends.length != 2) return null;
        try {
            long first = ends[0].isEmpty() ? Math.max(0, size - Long.parseLong(ends[1])) : Long.parseLong(ends[0]);
            long last = ends[0].isEmpty() || ends[1].isEmpty() ? size - 1 : Math.min(Long.parseLong(ends[1]), size - 1);
            return first <= last ? new long[] { first, last } : null;
        } catch (NumberFormatException e) {
            return null;
        }
    }

    private static WebResourceResponse refuse(int status, String reason) {
        return new WebResourceResponse("text/plain", "utf-8", status, reason, new HashMap<>(), new ByteArrayInputStream(new byte[0]));
    }

    /** The first `left` bytes of a stream. */
    private static final class Beginning extends FilterInputStream {
        private long left;

        Beginning(InputStream in, long left) {
            super(in);
            this.left = left;
        }

        @Override
        public int read() throws IOException {
            if (left <= 0) return -1;
            int one = in.read();
            if (one >= 0) left -= 1;
            return one;
        }

        @Override
        public int read(byte[] to, int at, int length) throws IOException {
            if (left <= 0) return -1;
            int count = in.read(to, at, (int) Math.min(length, left));
            if (count > 0) left -= count;
            return count;
        }

        @Override
        public long skip(long count) throws IOException {
            long done = in.skip(Math.min(count, left));
            left -= done;
            return done;
        }

        @Override
        public int available() throws IOException {
            return (int) Math.min(in.available(), left);
        }

        @Override
        public boolean markSupported() {
            return false;
        }
    }
}
