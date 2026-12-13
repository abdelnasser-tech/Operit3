package app.operit

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews

/**
 * Home screen widget for Floating settings. Title, subtitle, and the
 * mode the button starts come from the Floating panel through the
 * updateFloatingWidget channel call. Tapping opens Operit 3 with the
 * chosen floating mode pending, and the app starts it on launch.
 */
class OperitFloatingWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        for (id in appWidgetIds) updateWidget(context, appWidgetManager, id)
    }

    companion object {
        private const val PREFS = "operit_floating_widget"
        const val EXTRA_FLOATING_MODE = "app.operit.floatingMode"

        /** Stores widget fields from Dart and refreshes every widget. */
        fun configure(context: Context, title: String, subtitle: String, mode: String) {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit()
                .putString("title", title)
                .putString("subtitle", subtitle)
                .putString("mode", mode)
                .apply()
            val manager = AppWidgetManager.getInstance(context)
            val ids = manager.getAppWidgetIds(
                ComponentName(context, OperitFloatingWidgetProvider::class.java),
            )
            for (id in ids) updateWidget(context, manager, id)
        }

        private fun updateWidget(context: Context, manager: AppWidgetManager, id: Int) {
            val preferences = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
            val title = preferences.getString("title", "Operit 3") ?: "Operit 3"
            val subtitle = preferences.getString(
                "subtitle", "Floating chat and screen OCR",
            ) ?: "Floating chat and screen OCR"
            val mode = preferences.getString("mode", "BALL") ?: "BALL"
            val views = RemoteViews(context.packageName, R.layout.operit_floating_widget)
            views.setTextViewText(R.id.widget_title, title)
            views.setTextViewText(R.id.widget_subtitle, subtitle)
            views.setTextViewText(R.id.widget_mode, mode.replace('_', ' '))
            val intent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra(EXTRA_FLOATING_MODE, mode)
            }
            val pending = PendingIntent.getActivity(
                context, id, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_root, pending)
            manager.updateAppWidget(id, views)
        }
    }
}
