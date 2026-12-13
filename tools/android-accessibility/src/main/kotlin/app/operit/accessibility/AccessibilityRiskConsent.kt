package app.operit.accessibility

import android.app.Activity
import android.app.AlertDialog
import android.content.Context
import android.graphics.Typeface
import android.text.Editable
import android.text.TextWatcher
import android.view.View
import android.widget.EditText
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

/** Records the provider's one-time, exact-text risk acknowledgment. */
class AccessibilityRiskConsent(private val activity: Activity) {
    private var dialog: AlertDialog? = null

    /** Requests the exact acknowledgment only until the user has confirmed it once. */
    fun request(complete: (Boolean) -> Unit) {
        val preferences = activity.getSharedPreferences("accessibility_risk_consent", Context.MODE_PRIVATE)
        if (preferences.getBoolean("accepted", false)) {
            complete(true)
            return
        }
        check(dialog == null) { "Accessibility risk acknowledgment is already open" }
        // English-only build: the acknowledgment is always the English statement,
        // even on a Chinese system locale.
        val phrase = ENGLISH_ACKNOWLEDGMENT
        val density = activity.resources.displayMetrics.density
        val padding = (24 * density).toInt()
        val content = LinearLayout(activity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(padding, (8 * density).toInt(), padding, 0)
        }
        content.addView(TextView(activity).apply {
            text = "Accessibility can read screen content and perform actions. Some apps may detect this service and restrict or ban your account. Understand these risks before granting access."
            textSize = 14f
            setLineSpacing(4 * density, 1f)
        })
        content.addView(TextView(activity).apply {
            text = "Type the statement exactly, including spaces and punctuation:"
            textSize = 13f
            setPadding(0, (20 * density).toInt(), 0, (10 * density).toInt())
        })
        content.addView(TextView(activity).apply {
            text = phrase
            textSize = 15f
            setTypeface(typeface, Typeface.BOLD)
            setTextIsSelectable(false)
            importantForAccessibility = View.IMPORTANT_FOR_ACCESSIBILITY_YES
        })
        val input = EditText(activity).apply {
            hint = "Enter the complete acknowledgment"
            textSize = 14f
            minLines = 2
            maxLines = 5
            setPadding(0, (12 * density).toInt(), 0, (12 * density).toInt())
        }
        content.addView(input)
        var accepted = false
        val prompt = AlertDialog.Builder(activity)
            .setTitle("Understand the risks before granting access")
            .setView(ScrollView(activity).apply { addView(content) })
            .setPositiveButton("Acknowledge and continue", null)
            .setNegativeButton("Not now", null)
            .create()
        prompt.setOnDismissListener {
            dialog = null
            complete(accepted)
        }
        prompt.setOnShowListener {
            val confirm = prompt.getButton(AlertDialog.BUTTON_POSITIVE)
            confirm.isEnabled = false
            input.addTextChangedListener(object : TextWatcher {
                /** Updates the action only when every character matches the displayed statement. */
                override fun onTextChanged(text: CharSequence?, start: Int, before: Int, count: Int) {
                    confirm.isEnabled = matches(input.text.toString(), phrase)
                }
                /** Leaves text input unchanged before edits. */
                override fun beforeTextChanged(text: CharSequence?, start: Int, count: Int, after: Int) = Unit
                /** Leaves text input unchanged after edits. */
                override fun afterTextChanged(text: Editable?) = Unit
            })
            confirm.setOnClickListener {
                accepted = matches(input.text.toString(), phrase)
                if (accepted) {
                    preferences.edit().putBoolean("accepted", true).apply()
                    prompt.dismiss()
                }
            }
        }
        dialog = prompt
        prompt.show()
    }

    /** Dismisses an outstanding acknowledgment when its Activity owner is released. */
    fun release() {
        dialog?.dismiss()
    }

    companion object {
        const val ENGLISH_ACKNOWLEDGMENT = "I understand and acknowledge the risks of account bans and restricted account functions caused by accessibility permissions, and I bear the consequences myself"

        /** Compares the complete input without trimming, normalizing or ignoring case. */
        fun matches(input: String, expected: String): Boolean = input == expected
    }
}
