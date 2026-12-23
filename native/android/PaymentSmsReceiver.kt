package app.kungubook.mobile

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony
import java.io.File
import java.time.Instant
import java.util.UUID
import org.json.JSONObject

/**
 * Android starts this for each SMS that arrives, even while KunguBook is closed. It only stores the text in the app's
 * private folder; the app reads and records it when it's next unlocked (src/features/capture/inbox.ts).
 */
class PaymentSmsReceiver : BroadcastReceiver() {
  override fun onReceive(context: Context, intent: Intent) {
    if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
    // The app creates this folder when recording is turned on, and deletes it when it's turned off or on signing out.
    val folder = File(context.filesDir, "message-inbox")
    if (!folder.isDirectory) return

    // A long message arrives in parts.
    val parts = Telephony.Sms.Intents.getMessagesFromIntent(intent)?.filterNotNull().orEmpty()
    val first = parts.firstOrNull() ?: return
    if (isPersonalNumber(first.displayOriginatingAddress)) return
    val text = parts.joinToString("") { it.displayMessageBody.orEmpty() }.trim().take(2000)
    // Anything without an amount isn't a payment, so it's never stored.
    if (!CURRENCY.containsMatchIn(text) || text.none { it.isDigit() }) return

    val body = JSONObject()
      .put("text", text)
      .put("received_at", Instant.now().toString())
      .put("source", "sms")
      .toString()
    // Written under another name first, so the app never reads half a file.
    val name = UUID.randomUUID().toString()
    val draft = File(folder, "$name.tmp")
    draft.writeText(body)
    draft.renameTo(File(folder, "$name.json"))
  }

  /** Providers send from a name or a short code. A full phone number is a person, maybe with a made-up "payment". */
  private fun isPersonalNumber(sender: String?): Boolean =
    sender != null && sender.none { it.isLetter() } && sender.count { it.isDigit() } >= 9

  private companion object {
    val CURRENCY = Regex("RWF|FRW|USD|EUR", RegexOption.IGNORE_CASE)
  }
}
