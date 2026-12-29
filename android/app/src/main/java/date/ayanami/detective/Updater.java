package date.ayanami.detective;

import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;
import android.util.Log;
import android.widget.FrameLayout;
import android.widget.ProgressBar;

import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;

/**
 * The app's own updates. At its start it asks which version is the newest. If there is a newer one, it asks the player,
 * downloads it while the game goes on, and hands it to Android, which asks once more and puts it in the place of this one.
 * Android takes it only if it is signed with the same key.
 */
final class Updater {
    private static final String TAG = "DetectiveUpdate";
    private static final String FILE = "DetectiveEvangelion.apk";
    private static final String ANSWER = "date.ayanami.detective.INSTALLED";
    private static final long DAY = 24L * 60 * 60 * 1000;

    private final MainActivity activity;
    /** `declined` and `declinedAt`: what the player doesn't want yet. `wanted`: a version that waits for Android's permission. */
    private final SharedPreferences kept;
    private final PackageInstaller installer;
    private final BroadcastReceiver receiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            hear(intent);
        }
    };

    private String newest;
    private long size;
    private boolean asksPermission;
    /** The box that was shown last. */
    private AlertDialog last;
    private volatile boolean isOver;
    private volatile Thread loading;
    private volatile boolean isStopped;
    /** That of the download. */
    private volatile HttpURLConnection connection;

    Updater(MainActivity activity) {
        this.activity = activity;
        kept = activity.getSharedPreferences("updates", Context.MODE_PRIVATE);
        installer = activity.getPackageManager().getPackageInstaller();
        IntentFilter filter = new IntentFilter(ANSWER);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) activity.registerReceiver(receiver, filter, Context.RECEIVER_NOT_EXPORTED);
        else activity.registerReceiver(receiver, filter);
    }

    void close() {
        isOver = true;
        activity.unregisterReceiver(receiver);
        stop();
        if (last != null) last.dismiss();
    }

    /** `f` on the thread of the screen, unless the app has ended meanwhile. */
    private void show(Runnable f) {
        activity.runOnUiThread(() -> {
            if (!isOver && !activity.isFinishing()) f.run();
        });
    }

    void look() {
        new Thread(() -> {
            try {
                HttpURLConnection latest = open(BuildConfig.RELEASES + "/latest", "HEAD");
                latest.setInstanceFollowRedirects(false);
                String tag = latest.getHeaderField("Location"); // .../releases/tag/v1.2.3
                latest.disconnect();
                int at = tag == null ? -1 : tag.lastIndexOf("/tag/v");
                if (at < 0 || !isNewer(tag.substring(at + 6), BuildConfig.VERSION_NAME)) return;
                String version = tag.substring(at + 6);
                HttpURLConnection file = open(addressOf(version), "HEAD");
                long length = file.getResponseCode() == 200 ? file.getContentLengthLong() : -1;
                file.disconnect();
                if (length > 0) show(() -> find(version, length));
            } catch (IOException e) {
                Log.i(TAG, "No answer: " + e); // there may be no connection
            }
        }, "update-look").start();
    }

    private static HttpURLConnection open(String address, String method) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setRequestMethod(method);
        connection.setRequestProperty("Accept-Encoding", "identity"); // or it doesn't say how long it is
        connection.setConnectTimeout(15000);
        connection.setReadTimeout(30000);
        return connection;
    }

    private static String addressOf(String version) {
        return BuildConfig.RELEASES + "/download/v" + version + "/" + FILE;
    }

    /** Whether version `a`, like 1.2.10, comes after `b`. */
    private static boolean isNewer(String a, String b) {
        String release = "[0-9]+\\.[0-9]+\\.[0-9]+";
        if (!a.matches(release) || !b.matches(release)) return false;
        try {
            // Parse every component before deciding, even for a new major version.
            int[] x = Arrays.stream(a.split("\\.")).mapToInt(Integer::parseInt).toArray();
            int[] y = Arrays.stream(b.split("\\.")).mapToInt(Integer::parseInt).toArray();
            for (int i = 0; i < x.length; i++) if (x[i] != y[i]) return x[i] > y[i];
        } catch (NumberFormatException e) {
            return false;
        }
        return false;
    }

    private void find(String version, long length) {
        newest = version;
        size = length;
        int id = kept.getInt("session", -1);
        if (version.equals(kept.getString("loaded", null)) && installer.getSessionInfo(id) != null) {
            offerInstall(id);
        } else if (version.equals(kept.getString("wanted", null)) && mayInstall()) {
            load(); // Android ends the app when it gets the permission
        } else if (!version.equals(kept.getString("declined", null)) || System.currentTimeMillis() - kept.getLong("declinedAt", 0) > DAY) {
            offer();
        }
    }

    private AlertDialog.Builder box(int title, int text, Object... values) {
        return new AlertDialog.Builder(activity).setTitle(activity.say(title, newest)).setMessage(activity.say(text, values));
    }

    /** Shows a box, and keeps it for `close`: Android wants none left when the activity ends. */
    private AlertDialog put(AlertDialog.Builder box) {
        last = box.show();
        return last;
    }

    private void offer() {
        Runnable decline = () -> kept.edit().putString("declined", newest).putLong("declinedAt", System.currentTimeMillis()).apply();
        put(box(R.string.found, R.string.found_more, BuildConfig.VERSION_NAME, (size + 999999) / 1000000)
                .setPositiveButton(activity.say(R.string.update), (box, which) -> begin())
                .setNegativeButton(activity.say(R.string.later), (box, which) -> decline.run())
                .setOnCancelListener((box) -> decline.run()));
    }

    private boolean mayInstall() {
        return activity.getPackageManager().canRequestPackageInstalls();
    }

    private void begin() {
        if (mayInstall()) {
            load();
            return;
        }
        put(box(R.string.allow, R.string.allow_more)
                .setPositiveButton(activity.say(R.string.settings), (box, which) -> {
                    kept.edit().putString("wanted", newest).commit(); // at once: the app may be ended there
                    asksPermission = true;
                    try {
                        activity.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + activity.getPackageName())));
                    } catch (ActivityNotFoundException e) { // not every device has this page
                        asksPermission = false;
                        kept.edit().remove("wanted").apply();
                        fail(e.getMessage());
                    }
                })
                .setNegativeButton(activity.say(R.string.later), null));
    }

    /** The app is in front again. */
    void resume() {
        if (!asksPermission) return;
        asksPermission = false;
        if (mayInstall()) load();
        else kept.edit().remove("wanted").apply();
    }

    private void load() {
        if (loading != null) return;
        kept.edit().remove("wanted").apply();
        ProgressBar bar = new ProgressBar(activity, null, android.R.attr.progressBarStyleHorizontal);
        bar.setMax(1000);
        FrameLayout frame = new FrameLayout(activity);
        int edge = Math.round(24 * activity.getResources().getDisplayMetrics().density);
        frame.setPadding(edge, edge / 2, edge, 0);
        frame.addView(bar);
        String version = newest;
        long length = size;
        isStopped = false;
        AlertDialog box = put(new AlertDialog.Builder(activity)
                .setTitle(activity.say(R.string.loading, version))
                .setView(frame)
                .setPositiveButton(activity.say(R.string.play), null) // it goes on
                .setNegativeButton(activity.say(R.string.cancel), (one, which) -> stop())
                .setCancelable(false));
        loading = new Thread(() -> {
            int id = -1;
            try {
                for (PackageInstaller.SessionInfo old : installer.getMySessions()) abandon(old.getSessionId());
                PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                params.setAppPackageName(activity.getPackageName());
                params.setSize(length);
                id = installer.createSession(params);
                write(id, version, length, bar);
                int session = id;
                kept.edit().putString("loaded", version).putInt("session", session).apply();
                show(() -> offerInstall(session));
            } catch (IOException | RuntimeException e) {
                Log.w(TAG, "The download broke off", e);
                if (id >= 0) abandon(id);
                if (!isStopped) show(() -> fail(e.getMessage()));
            } finally {
                loading = null;
                show(box::dismiss);
            }
        }, "update-load");
        loading.start();
    }

    /** Ends the download. Closing the connection does so even while nothing comes, which an interrupt doesn't. */
    private void stop() {
        isStopped = true;
        HttpURLConnection open = connection;
        if (open != null) open.disconnect();
    }

    /** The session may be gone already: the app has begun a new one since, or Android has cleared it away. */
    private void abandon(int id) {
        try {
            installer.abandonSession(id);
        } catch (SecurityException e) {
            Log.i(TAG, "No session to abandon: " + e);
        }
    }

    private void write(int id, String version, long length, ProgressBar bar) throws IOException {
        connection = open(addressOf(version), "GET");
        try (PackageInstaller.Session session = installer.openSession(id);
             InputStream in = connection.getInputStream();
             OutputStream out = session.openWrite("app", 0, length)) {
            byte[] piece = new byte[1 << 16];
            long have = 0;
            int shown = 0;
            for (int count = in.read(piece); count >= 0; count = in.read(piece)) {
                if (isStopped) throw new IOException("Stopped");
                out.write(piece, 0, count);
                have += count;
                int now = (int) (have * 1000 / length);
                if (now == shown) continue;
                shown = now;
                activity.runOnUiThread(() -> bar.setProgress(now));
            }
            if (have != length) throw new IOException(have + " / " + length);
            session.fsync(out);
        } finally {
            connection.disconnect();
        }
    }

    /** What is downloaded stays there, and is offered again at the next start. */
    private void offerInstall(int id) {
        put(box(R.string.ready, R.string.ready_more)
                .setPositiveButton(activity.say(R.string.install), (box, which) -> install(id))
                .setNegativeButton(activity.say(R.string.later), null));
    }

    private void install(int id) {
        kept.edit().remove("loaded").remove("session").apply();
        Intent answer = new Intent(ANSWER).setPackage(activity.getPackageName());
        // Android writes its answer into it.
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            session.commit(PendingIntent.getBroadcast(activity, id, answer, flags).getIntentSender());
        } catch (IOException | RuntimeException e) {
            fail(e.getMessage());
        }
    }

    private void hear(Intent answer) {
        int status = answer.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent question = answer.getParcelableExtra(Intent.EXTRA_INTENT); // Android's own
            if (question != null) activity.startActivity(question);
        } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) {
            fail(answer.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE));
        }
    }

    private void fail(String reason) {
        put(new AlertDialog.Builder(activity).setTitle(activity.say(R.string.failed)).setMessage(reason).setPositiveButton(activity.say(R.string.ok), null));
    }
}
