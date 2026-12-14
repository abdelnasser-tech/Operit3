package app.operit.keep_alive;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.util.HashSet;
import java.util.Set;

/** Renders process-owned work on the existing foreground notification and Android Live Updates. */
final class WorkNotificationPresenter {
    static final String STOP_ACTION = "operit.keep_alive.STOP_WORK";
    static final String DISMISS_ACTION = "operit.keep_alive.DISMISS_WORK";
    static final String EXIT_ACTION = "app.operit.action.EXIT_APP";
    // Log tag shared with OperitCoreService exit handling. Grep
    // NotificationExit to trace the action from build to process exit.
    static final String EXIT_LOG_TAG = "NotificationExit";
    static final String VOICE_FLOATING_ACTION = "app.operit.action.VOICE_FLOATING_WINDOW";
    static final String TOGGLE_WAKE_ACTION = "app.operit.action.TOGGLE_WAKE_LISTENING";
    private static final int EXIT_REQUEST_CODE = 9003;
    private static final int VOICE_FLOATING_REQUEST_CODE = 9005;
    private static final int TOGGLE_WAKE_REQUEST_CODE = 9006;
    // Shared contract with the app wake word preferences store. Operit 1 used
    // the same store name and key for always listening.
    static final String WAKE_PREFERENCES_NAME = "wake_word_preferences";
    static final String WAKE_ENABLED_KEY = "always_listening_enabled";
    static final String WORK_ID = "operit.keep_alive.workId";
    static final String ACTIVATION = "operit.keep_alive.activation";
    private static final long RESULT_LIFETIME_MS = 60_000L;
    private final Service service;
    private final NotificationManager manager;
    private final String channelId;
    private final int notificationId;
    private final int icon;
    private Notification idle;
    private final String exitLabel;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Set<String> dismissed = new HashSet<>();
    private long revision = -1;
    private JSONObject latest;
    private Runnable expiry;

    /** Retains only the foreground service and its already-established idle notification. */
    WorkNotificationPresenter(Service service, String channelId, int notificationId, int icon, Notification idle,
                              String exitLabel) {
        this.service = service;
        this.manager = service.getSystemService(NotificationManager.class);
        if (manager == null) throw new IllegalStateException("Notification manager is unavailable");
        this.channelId = channelId;
        this.notificationId = notificationId;
        this.icon = icon;
        this.idle = idle;
        this.exitLabel = exitLabel;
    }

    /**
     * PendingIntent that starts the owning service as a foreground
     * service, like the Exit actions in ScreenCaptureService and
     * EmbeddedShizukuPairingService. Plain getService can be dropped
     * by background-start restrictions when the process is dead or
     * the service was stopped, which made notification actions
     * (Exit included) silently do nothing. getForegroundService
     * exists from API 26; minSdk is 24, so older devices keep
     * getService, which has no such restriction there.
     */
    private static PendingIntent foregroundServicePendingIntent(
            Service service, int requestCode, Intent intent) {
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            return PendingIntent.getForegroundService(service, requestCode, intent, flags);
        }
        return PendingIntent.getService(service, requestCode, intent, flags);
    }

    /** Builds the Operit 1 style Exit action, routed to the foreground service that owns the app. */
    static Notification.Action exitAction(Service service, String exitLabel) {
        Log.d(EXIT_LOG_TAG, "event=exit_action_built service=" + service.getClass().getName()
            + " label=" + exitLabel);
        Intent intent = new Intent(service, service.getClass()).setAction(EXIT_ACTION);
        PendingIntent pendingIntent = foregroundServicePendingIntent(service, EXIT_REQUEST_CODE, intent);
        return new Notification.Action.Builder(
            Icon.createWithResource(service, android.R.drawable.ic_menu_close_clear_cancel),
            exitLabel, pendingIntent).build();
    }

    /** Reads the persisted wake toggle so the action label matches the service state. */
    static boolean wakeListeningEnabled(Service service) {
        return service.getSharedPreferences(WAKE_PREFERENCES_NAME, android.content.Context.MODE_PRIVATE)
            .getBoolean(WAKE_ENABLED_KEY, false);
    }

    /** Builds the Operit 1 Voice floating window action, routed to the foreground service. */
    static Notification.Action voiceFloatingAction(Service service) {
        Intent intent = new Intent(service, service.getClass()).setAction(VOICE_FLOATING_ACTION);
        PendingIntent pendingIntent = foregroundServicePendingIntent(service, VOICE_FLOATING_REQUEST_CODE, intent);
        return new Notification.Action.Builder(
            Icon.createWithResource(service, android.R.drawable.ic_btn_speak_now),
            service.getString(R.string.service_voice_floating_window), pendingIntent).build();
    }

    /** Builds the Operit 1 Turn on wake or Turn off wake action for the current state. */
    static Notification.Action toggleWakeAction(Service service) {
        Intent intent = new Intent(service, service.getClass()).setAction(TOGGLE_WAKE_ACTION);
        PendingIntent pendingIntent = foregroundServicePendingIntent(service, TOGGLE_WAKE_REQUEST_CODE, intent);
        return new Notification.Action.Builder(
            Icon.createWithResource(service, android.R.drawable.ic_lock_silent_mode_off),
            service.getString(wakeListeningEnabled(service)
                ? R.string.service_turn_off_wake : R.string.service_turn_on_wake),
            pendingIntent).build();
    }

    /** Adds Voice floating window, Turn on or off wake, and Exit, in Operit 1 order. */
    static void addOperitActions(Notification.Builder builder, Service service, String exitLabel) {
        builder.addAction(voiceFloatingAction(service));
        builder.addAction(toggleWakeAction(service));
        builder.addAction(exitAction(service, exitLabel));
    }

    /** Replaces the idle notification after wake state changes its action label. */
    void setIdle(Notification notification) { idle = notification; }

    /** Queries actual system permission without promising promotion by an OEM interface. */
    static boolean canPromote(Service service) {
        if (Build.VERSION.SDK_INT < 36) return false;
        NotificationManager manager = service.getSystemService(NotificationManager.class);
        if (manager == null) throw new IllegalStateException("Notification manager is unavailable");
        return manager.canPostPromotedNotifications();
    }

    /** Accepts complete revisions and prevents stale callbacks from replacing newer work. */
    void update(String encoded) throws JSONException {
        JSONObject snapshot = new JSONObject(encoded);
        if (snapshot.getInt("schemaVersion") != 1) throw new IllegalArgumentException("Unsupported work schema");
        long next = snapshot.getLong("revision");
        if (next <= revision) return;
        snapshot.getJSONArray("works");
        revision = next;
        latest = snapshot;
        render();
    }

    /** Reposts the retained foreground state when notification authorization changes. */
    void refresh() throws JSONException {
        if (latest == null) {
            manager.notify(notificationId, idle);
            return;
        }
        render();
    }

    /** Creates an immutable action intent whose identity includes the exact execution. */
    private PendingIntent serviceAction(String action, String workId) {
        Intent intent = new Intent(service, service.getClass()).setAction(action)
            .setData(new Uri.Builder().scheme("operit-work").authority(action).appendPath(workId).build())
            .putExtra(WORK_ID, workId);
        return foregroundServicePendingIntent(service, 0, intent);
    }

    /** Opens the application's existing activity and lets the plugin route the work activation. */
    private PendingIntent openAction(JSONObject work) throws JSONException {
        Intent intent = service.getPackageManager().getLaunchIntentForPackage(service.getPackageName());
        if (intent == null) throw new IllegalStateException("Application has no launch activity");
        String id = work.getString("workId");
        intent.addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .setData(new Uri.Builder().scheme("operit-work").authority("open").appendPath(id).build())
            .putExtra(WORK_ID, id).putExtra(ACTIVATION, work.getJSONObject("activation").toString());
        return PendingIntent.getActivity(service, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Maps only documented phase identifiers to localized user-facing wording. */
    private String phase(JSONObject work) throws JSONException {
        switch (work.getString("status")) {
            case "waiting": return service.getString(R.string.operit_work_waiting);
            case "completed": return service.getString(R.string.operit_work_completed);
            case "failed": return service.getString(R.string.operit_work_failed);
            case "cancelled": return service.getString(R.string.operit_work_cancelled);
            case "running": break;
            default: throw new IllegalArgumentException("Unknown work status");
        }
        int resource;
        switch (work.getString("phase")) {
            case "processing": resource = R.string.operit_work_processing; break;
            case "connecting": resource = R.string.operit_work_connecting; break;
            case "receiving": resource = R.string.operit_work_receiving; break;
            case "executingTool": resource = R.string.operit_work_executing_tool; break;
            case "processingToolResult": resource = R.string.operit_work_processing_tool_result; break;
            case "summarizing": resource = R.string.operit_work_summarizing; break;
            case "executingPlan": resource = R.string.operit_work_executing_plan; break;
            default: throw new IllegalArgumentException("Unknown work phase");
        }
        return service.getString(resource);
    }

    /** Renders one stable focus, aggregate counts, real elapsed time, and supported actions. */
    private void render() throws JSONException {
        if (expiry != null) handler.removeCallbacks(expiry);
        JSONArray works = latest.getJSONArray("works");
        int active = 0;
        int waiting = 0;
        JSONObject focus = null;
        JSONObject completed = null;
        Set<String> present = new HashSet<>();
        for (int i = 0; i < works.length(); i++) {
            JSONObject work = works.getJSONObject(i);
            String id = work.getString("workId");
            present.add(id);
            if (work.isNull("endedAtMillis")) {
                active++;
                if (work.getString("status").equals("waiting")) waiting++;
            }
            if (work.isNull("endedAtMillis") && focus == null && !dismissed.contains(id)) focus = work;
            if (!work.isNull("endedAtMillis") && completed == null && !dismissed.contains(id)) completed = work;
        }
        dismissed.retainAll(present);
        if (focus == null && active == 0) focus = completed;
        if (focus == null) {
            manager.notify(notificationId, idle);
            return;
        }
        boolean ongoing = focus.isNull("endedAtMillis");
        long started = focus.getLong("startedAtMillis");
        long ended = ongoing ? 0 : focus.getLong("endedAtMillis");
        if (!ongoing && System.currentTimeMillis() - ended >= RESULT_LIFETIME_MS) {
            if (active == 0) manager.notify(notificationId, idle);
            return;
        }
        if (!ongoing && ended < started) throw new IllegalArgumentException("Work end precedes its start");
        String status = phase(focus);
        String detail = focus.getString("detail");
        String text = detail.isEmpty() ? status : status + " · " + detail;
        JSONObject progress = focus.isNull("progress") ? null : focus.getJSONObject("progress");
        if (progress != null) text += " · " + progress.getString("scope") + " " + Math.round(progress.getDouble("value")) + "%";
        PendingIntent open = openAction(focus);
        Notification.Builder builder = Build.VERSION.SDK_INT >= 26
            ? new Notification.Builder(service, channelId) : new Notification.Builder(service);
        builder.setSmallIcon(icon).setContentTitle(focus.getString("title")).setContentText(text)
            .setContentIntent(open).setOnlyAlertOnce(true).setOngoing(ongoing)
            .setCategory(Notification.CATEGORY_PROGRESS).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setDeleteIntent(serviceAction(DISMISS_ACTION, focus.getString("workId")));
        if (active > 1) builder.setSubText(service.getString(R.string.operit_work_summary, active, waiting));
        if (ongoing) builder.setWhen(started).setShowWhen(true).setUsesChronometer(true);
        else {
            long duration = (ended - started) / 1000;
            builder.setContentText(text + " · " + String.format(java.util.Locale.ROOT, "%02d:%02d", duration / 60, duration % 60))
                .setWhen(ended).setShowWhen(true).setUsesChronometer(false);
        }
        builder.addAction(new Notification.Action.Builder(null,
            service.getString(focus.getString("status").equals("waiting") ? R.string.operit_work_review : R.string.operit_work_open), open).build());
        addOperitActions(builder, service, exitLabel);
        if (ongoing && focus.getBoolean("canStop")) builder.addAction(new Notification.Action.Builder(null,
            service.getString(R.string.operit_work_stop), serviceAction(STOP_ACTION, focus.getString("workId"))).build());
        if (ongoing && progress != null) builder.setProgress(100, (int) Math.round(progress.getDouble("value")), false);
        if (Build.VERSION.SDK_INT >= 36 && ongoing) {
            builder.setShortCriticalText(service.getString(focus.getString("status").equals("waiting")
                ? R.string.operit_work_chip_waiting : R.string.operit_work_chip_running));
            if (manager.canPostPromotedNotifications()) {
                Bundle extras = new Bundle();
                extras.putBoolean("android.requestPromotedOngoing", true);
                builder.addExtras(extras);
            }
        }
        manager.notify(notificationId, builder.build());
        if (!ongoing) {
            expiry = () -> manager.notify(notificationId, idle);
            handler.postDelayed(expiry, RESULT_LIFETIME_MS - (System.currentTimeMillis() - ended));
        }
    }

    /** Honors a user's dismissal for this execution instead of reposting its Live Update. */
    void dismiss(String workId) { dismissed.add(workId); }

    /** Consumes an opened result without hiding work that is still running or waiting. */
    void open(String workId) throws JSONException {
        if (latest == null) return;
        JSONArray works = latest.getJSONArray("works");
        for (int i = 0; i < works.length(); i++) {
            JSONObject work = works.getJSONObject(i);
            if (workId.equals(work.getString("workId")) && !work.isNull("endedAtMillis")) {
                dismissed.add(workId);
                render();
                return;
            }
        }
    }

    /** Cancels pending UI expiry when the actual service owner is destroyed. */
    void close() { if (expiry != null) handler.removeCallbacks(expiry); }
}
