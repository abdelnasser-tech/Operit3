package app.operit.keep_alive;

import android.app.Activity;
import android.app.Notification;
import android.app.Service;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.IBinder;
import org.junit.After;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.Robolectric;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.annotation.Config;
import org.robolectric.util.ReflectionHelpers;
import static org.junit.Assert.*;
import static org.mockito.Mockito.*;
import static org.robolectric.Shadows.shadowOf;

/** Exercises the idle Core foreground notification built when the service attaches. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 28, manifest = Config.NONE)
public class KeepAliveExitActionTest {
    private Service service;

    /** Provides a concrete context without starting the application's Core runtime. */
    public static class TestService extends Service {
        /** Keeps the test service independent of binder clients. */
        @Override
        public IBinder onBind(Intent intent) { return null; }
    }

    /** Releases the attached service and its CPU lease between tests. */
    @After
    public void tearDown() {
        if (service != null) KeepAliveServiceHost.detach(service);
        ReflectionHelpers.setStaticField(KeepAliveServiceHost.class, "workSnapshot", null);
    }

    /** The idle Core notification carries Voice, wake toggle, and Exit in Operit 1 order. */
    @Test
    public void idleCoreNotificationHasExitAction() {
        ReflectionHelpers.setStaticField(KeepAliveServiceHost.class, "workSnapshot", null);
        service = spy(Robolectric.buildService(TestService.class).create().get());
        PackageManager packages = mock(PackageManager.class);
        when(packages.getLaunchIntentForPackage(service.getPackageName()))
            .thenAnswer(invocation -> new Intent(service, Activity.class));
        when(service.getPackageManager()).thenReturn(packages);
        KeepAliveServiceHost.attach(service, "operit_core_runtime", 2401,
            "Operit Core", "Core runtime is available in the background", 1, "Exit");
        Notification notification = shadowOf(service).getLastForegroundNotification();
        assertNotNull(notification);
        assertEquals(2401, shadowOf(service).getLastForegroundNotificationId());
        assertEquals("Operit Core", notification.extras.getString(Notification.EXTRA_TITLE));
        assertEquals(3, notification.actions.length);
        assertEquals("Voice floating window", notification.actions[0].title.toString());
        Intent voice = shadowOf(notification.actions[0].actionIntent).getSavedIntent();
        assertEquals(KeepAliveServiceHost.VOICE_FLOATING_ACTION, voice.getAction());
        assertEquals(TestService.class.getName(), voice.getComponent().getClassName());
        assertEquals("Turn on wake", notification.actions[1].title.toString());
        Intent wake = shadowOf(notification.actions[1].actionIntent).getSavedIntent();
        assertEquals(KeepAliveServiceHost.TOGGLE_WAKE_ACTION, wake.getAction());
        assertEquals("Exit", notification.actions[2].title.toString());
        Intent exit = shadowOf(notification.actions[2].actionIntent).getSavedIntent();
        assertEquals(KeepAliveServiceHost.EXIT_ACTION, exit.getAction());
        assertEquals(TestService.class.getName(), exit.getComponent().getClassName());
    }
}
