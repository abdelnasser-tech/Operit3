package app.operit

import android.app.Activity
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.view.ViewGroup
import android.widget.Button
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.TextView
import io.flutter.plugin.common.BinaryMessenger
import io.flutter.plugin.common.MethodChannel

/**
 * Tasker integration, ported from Operit 1 integrations/tasker:
 * a Locale plugin action Tasker can add to a task, a fire receiver
 * that queues the configured prompt and opens Operit with it as the
 * chat draft, a direct intent action for Tasker Send Intent, and
 * an outbound trigger for named Tasker tasks.
 */
object TaskerPendingStore {
    private const val preferencesName = "operit_tasker"
    private const val pendingPromptKey = "pending_prompt"

    const val actionPrompt = "app.operit3.tasker.PROMPT"
    const val extraPrompt = "prompt"

    fun store(context: Context, prompt: String) {
        context.getSharedPreferences(preferencesName, Context.MODE_PRIVATE)
            .edit()
            .putString(pendingPromptKey, prompt)
            .apply()
    }

    fun take(context: Context): String? {
        val preferences =
            context.getSharedPreferences(preferencesName, Context.MODE_PRIVATE)
        val prompt = preferences.getString(pendingPromptKey, null)
        if (prompt != null) {
            preferences.edit().remove(pendingPromptKey).apply()
        }
        return prompt
    }

    /** Queues the prompt and brings Operit to the front. */
    fun deliver(context: Context, prompt: String) {
        if (prompt.isBlank()) return
        store(context, prompt)
        val launch = context.packageManager
            .getLaunchIntentForPackage(context.packageName)
            ?.apply {
                addFlags(
                    Intent.FLAG_ACTIVITY_NEW_TASK or
                        Intent.FLAG_ACTIVITY_CLEAR_TOP or
                        Intent.FLAG_ACTIVITY_SINGLE_TOP,
                )
                putExtra(extraPrompt, prompt)
            }
        if (launch != null) context.startActivity(launch)
        TaskerChannel.notifyPrompt(prompt)
    }
}

/** Locale plugin edit screen Tasker shows for the Operit action. */
class TaskerEditActivity : Activity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val incoming = intent.getBundleExtra(
            "com.twofortyfouram.locale.intent.extra.BUNDLE",
        )
        val promptField = EditText(this).apply {
            hint = "Prompt to open in Operit chat"
            setText(incoming?.getString(TaskerPendingStore.extraPrompt) ?: "")
            minLines = 3
            layoutParams = LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT,
            )
        }
        val save = Button(this).apply {
            text = "Save"
            setOnClickListener {
                val prompt = promptField.text.toString().trim()
                if (prompt.isEmpty()) {
                    promptField.error = "A prompt is required"
                    return@setOnClickListener
                }
                val bundle = Bundle().apply {
                    putString(TaskerPendingStore.extraPrompt, prompt)
                }
                setResult(
                    RESULT_OK,
                    Intent().apply {
                        putExtra(
                            "com.twofortyfouram.locale.intent.extra.BUNDLE",
                            bundle,
                        )
                        putExtra(
                            "com.twofortyfouram.locale.intent.extra.BLURB",
                            prompt.take(60),
                        )
                    },
                )
                finish()
            }
        }
        setContentView(
            LinearLayout(this).apply {
                orientation = LinearLayout.VERTICAL
                setPadding(48, 48, 48, 48)
                addView(TextView(context).apply {
                    text = "Operit prompt"
                    textSize = 20f
                })
                addView(TextView(context).apply {
                    text = "When this Tasker action runs, Operit opens " +
                        "with this text ready in the chat box."
                })
                addView(promptField)
                addView(save)
            },
        )
    }
}

/** Receives the Locale fire action and the direct prompt intent. */
class TaskerFireReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val prompt = when (intent.action) {
            TaskerPendingStore.actionPrompt ->
                intent.getStringExtra(TaskerPendingStore.extraPrompt)
                    ?: intent.getStringExtra(Intent.EXTRA_TEXT)
            else -> intent
                .getBundleExtra("com.twofortyfouram.locale.intent.extra.BUNDLE")
                ?.getString(TaskerPendingStore.extraPrompt)
        }
        if (!prompt.isNullOrBlank()) {
            TaskerPendingStore.deliver(context, prompt)
        }
    }
}

/** Dart bridge: pending prompt delivery and outbound Tasker tasks. */
class TaskerChannel(
    private val activity: Activity,
    messenger: BinaryMessenger,
) {
    private val channel = MethodChannel(messenger, CHANNEL_NAME)

    init {
        activeChannel = channel
        channel.setMethodCallHandler { call, result ->
            when (call.method) {
                "takePendingPrompt" ->
                    result.success(TaskerPendingStore.take(activity))
                "triggerTask" -> {
                    val taskName = call.argument<String>("taskName")
                    if (taskName.isNullOrBlank()) {
                        result.error(
                            "TASKER_TASK_REQUIRED",
                            "A Tasker task name is required",
                            null,
                        )
                    } else {
                        result.success(
                            triggerTask(
                                taskName,
                                call.argument<String>("par1"),
                                call.argument<String>("par2"),
                            ),
                        )
                    }
                }
                else -> result.notImplemented()
            }
        }
    }

    fun clear() {
        if (activeChannel === channel) activeChannel = null
        channel.setMethodCallHandler(null)
    }

    /**
     * Runs a named Tasker task through Tasker's external access
     * intent. Tasker must have Allow External Access on. Returns
     * false when Tasker is not installed to receive it.
     */
    private fun triggerTask(taskName: String, par1: String?, par2: String?): Boolean {
        val intent = Intent("net.dinglisch.android.taskerm.ACTION_TASK").apply {
            setPackage("net.dinglisch.android.taskerm")
            putExtra("task_name", taskName)
            if (!par1.isNullOrEmpty()) putExtra("par1", par1)
            if (!par2.isNullOrEmpty()) putExtra("par2", par2)
        }
        val resolved = activity.packageManager.queryBroadcastReceivers(intent, 0)
        if (resolved.isEmpty()) return false
        activity.sendBroadcast(intent)
        return true
    }

    companion object {
        private const val CHANNEL_NAME = "operit/tasker"
        @Volatile private var activeChannel: MethodChannel? = null

        /** Pushes a prompt to Dart when the app process is already alive. */
        fun notifyPrompt(prompt: String) {
            val channel = activeChannel ?: return
            android.os.Handler(android.os.Looper.getMainLooper()).post {
                channel.invokeMethod("prompt", prompt)
            }
        }
    }
}
