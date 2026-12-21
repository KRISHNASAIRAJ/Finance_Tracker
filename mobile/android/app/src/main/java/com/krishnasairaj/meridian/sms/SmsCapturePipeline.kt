package com.krishnasairaj.meridian.sms

import android.app.AlarmManager
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build

import com.krishnasairaj.meridian.MainActivity

/**
 * Privacy scrubbing and routing shared by the SMS receiver and the
 * notification listener.
 *
 * [redact] removes every security detail BEFORE a message is spooled:
 * OTP code, CVV, PIN, expiry date and the full card number (only the last
 * four digits survive).
 */
object SmsCapturePipeline {
    const val OTP_CHECK_DELAY_MS = 15 * 60 * 1000L

    private val OTP_WORD =
        Regex("""\b(otp|one[-\s]?time\s*(?:password|passcode)|verification\s*code)\b""", RegexOption.IGNORE_CASE)
    private val OTP_PATTERNS = listOf(
        Regex("""\b(\d{4,8})\s+is\s+(?:the\s+|your\s+)?(?:OTP|one[-\s]?time\s*(?:password|passcode)|verification\s*code|code)\b""", RegexOption.IGNORE_CASE),
        Regex("""\b(?:OTP|one[-\s]?time\s*(?:password|passcode)|verification\s*code|security\s*code)\b[^\d\n]{0,40}?(\d{4,8})\b""", RegexOption.IGNORE_CASE),
        Regex("""\b(?:OTP|code)\s*(?:is|:)\s*(\d{4,8})\b""", RegexOption.IGNORE_CASE),
    )
    private val LOGIN_WORD =
        Regex("""\b(login|log\s*in|sign\s*in|registration|register|password|reset|beneficiary)\b""", RegexOption.IGNORE_CASE)
    private val TXN_WORD =
        Regex("""\b(transaction|txn|payment|purchase|spend|merchant|amount|debited|credited)\b|₹|\bINR\b|\bRs\b""", RegexOption.IGNORE_CASE)
    private val CVV = Regex("""\b(cvv|cvc|security\s*code)\b[^\d\n]{0,8}\d{3,4}""", RegexOption.IGNORE_CASE)
    private val PIN = Regex("""\b(?:atm\s*|card\s*|upi\s*)?pin\b[^\d\n]{0,8}\d{4,6}""", RegexOption.IGNORE_CASE)
    private val EXPIRY =
        Regex("""\b(?:exp(?:iry)?(?:\s*date)?|valid\s*(?:thru|till|upto))\b[^\d\n]{0,10}\d{1,2}\s*[/-]\s*\d{2,4}""", RegexOption.IGNORE_CASE)
    private val CARD_NUMBER = Regex("""(\d[ -]?){12,18}\d""")
    private val WHITESPACE = Regex("""\s+""")
    private val STANDALONE_CODE = Regex("""\b\d{4,8}\b""")
    private val LAST4_PATTERNS = listOf(
        Regex("""ending\s*(?:with|in)?\s*(\d{4})\b""", RegexOption.IGNORE_CASE),
        Regex("""\bXX+(\d{4})\b""", RegexOption.IGNORE_CASE),
        Regex("""\b[*•xX]{2,}\s*(\d{4})\b"""),
    )

    private val BANK_SENDER = Regex(
        """(SBICRD|HDFCBK|HSBC|ICICI|AXIS|KOTAK|AMEX|IDFC|RBL|YESBNK|FEDBNK|BOB|PNB|CNRB|INDUS|CENTBK|IDBI|AUBANK|PAYTM|CRED)""",
        RegexOption.IGNORE_CASE,
    )
    private val BANK_NAME = Regex(
        """\b(HDFC|SBI|ICICI|Axis|Kotak|HSBC|IDFC|RBL|Yes Bank|Federal Bank|Bank of Baroda|PNB|Canara|IndusInd|American Express|Amex|AU Bank)\b""",
        RegexOption.IGNORE_CASE,
    )
    private val AMOUNT = Regex("""(?:₹|INR|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?""", RegexOption.IGNORE_CASE)
    private val TXN_VERB = Regex(
        """\b(spent|debited|credited|payment|purchase|txn|transaction|statement|total amount due|minimum due|withdrawn|used|charged|refund|reversed|declined|available limit|available bal|avl limit|avl bal)\b""",
        RegexOption.IGNORE_CASE,
    )
    private val MILK_FARM = Regex("""\bsid'?s\s*farm\b""", RegexOption.IGNORE_CASE)
    /** HP Pay / HPCL: a payment app, not a bank sender id. */
    private val HP_FUEL_APP = Regex(
        """HP[\s-]*PAY|HPCL|Hindustan\s*Petroleum""",
        RegexOption.IGNORE_CASE,
    )
    /** The product words that make an HP message a fuel purchase. */
    private val FUEL_WORD = Regex("""\b(petrol|diesel|fuel|petroleum|hpcl)\b""", RegexOption.IGNORE_CASE)
    private val SIG_AMOUNT = Regex("""(?:Rs\.?|INR|₹)\s*([\d,]+(?:\.\d{1,2})?)""", RegexOption.IGNORE_CASE)
    private val SIG_REF = Regex(
        """\b(?:ref(?:erence)?(?:\s*(?:no|number|id))?|txn(?:\s*id)?|rrn|utr)\b[^A-Za-z0-9]{0,4}([A-Z0-9][A-Z0-9.•*xX-]{2,}[A-Z0-9])""",
        RegexOption.IGNORE_CASE,
    )
    private const val CHANNEL_ID = "sms-capture-review"

    /**
     * One notification per PAYMENT, not per message: bank, card issuer and
     * BBPS each send their own SMS about the same payment, so they share a
     * signature and update one notification in place instead of stacking.
     */
    fun paymentSignature(text: String): String? {
        val amount = SIG_AMOUNT.find(text)?.groupValues?.get(1)?.replace(",", "") ?: return null
        val ref = SIG_REF.find(text)?.groupValues?.get(1)
            ?.uppercase()?.filter { it.isLetterOrDigit() }?.takeLast(6)
        return if (ref.isNullOrBlank()) "amt:$amount" else "amt:$amount|ref:$ref"
    }

    /** A Sid's Farm delivery: the merchant app has no bank sender id. */
    fun isMilkDelivery(sender: String, text: String): Boolean =
        MILK_FARM.containsMatchIn(sender) || MILK_FARM.containsMatchIn(text)

    fun isOtp(text: String): Boolean =
        OTP_WORD.containsMatchIn(text) && OTP_PATTERNS.any { it.containsMatchIn(text) }

    /**
     * Only bank-ish messages are spooled. Personal SMS and bank promos stay
     * out of the app's storage entirely.
     */
    fun isBankMessage(sender: String, body: String): Boolean {
        // The DLT sender id (AX-SBICRD-S) is the strongest signal; for app
        // notifications the bank name in the text is the fallback. A friend's
        // "I paid by card" SMS therefore never reaches the spool.
        val hpFuelApp = HP_FUEL_APP.containsMatchIn("$sender $body")
        if (!hpFuelApp && !BANK_SENDER.containsMatchIn(sender) && !BANK_NAME.containsMatchIn(body)) return false
        if (isOtp(body)) return true
        if (!AMOUNT.containsMatchIn(body)) return false
        if (!TXN_VERB.containsMatchIn(body)) return false
        // HP Pay also sends cashback notices (an amount and "credited"):
        // only a message naming the fuel is a purchase to review.
        if (hpFuelApp && !FUEL_WORD.containsMatchIn(body)) return false
        return true
    }

    /** Mask every security detail. The only card digits kept are the last four. */
    fun redact(text: String): String {
        var out = text.replace(WHITESPACE, " ").trim()
        val otpish = isOtp(out)
        for (re in OTP_PATTERNS) {
            out = re.replace(out) { m ->
                val code = m.groupValues[1]
                m.value.replaceFirst(code, "••••••")
            }
        }
        out = CVV.replace(out) { m -> m.value.dropLastWhile { it.isDigit() } + "•••" }
        out = PIN.replace(out) { m -> m.value.dropLastWhile { it.isDigit() } + "••••" }
        out = EXPIRY.replace(out) { "EXP ••/••" }
        out = CARD_NUMBER.replace(out) { m ->
            val digits = m.value.filter { it.isDigit() }
            if (digits.length in 13..19 && !m.value.contains('.')) "•••• ${digits.takeLast(4)}" else m.value
        }
        if (otpish) out = STANDALONE_CODE.replace(out) { "••••••" }
        return out
    }

    fun extractLast4(text: String): String? {
        val full = CARD_NUMBER.find(text)
        if (full != null) {
            val digits = full.value.filter { it.isDigit() }
            if (digits.length in 13..19) return digits.takeLast(4)
        }
        for (re in LAST4_PATTERNS) {
            val m = re.find(text) ?: continue
            return m.groupValues[1]
        }
        return null
    }

    /**
     * Route one message: scrub, spool, and either arm the OTP check or let a
     * transaction alert resolve older OTP questions.
     */
    fun handle(context: Context, sender: String, body: String, receivedAt: Long, source: String) {
        if (body.isBlank()) return
        val milk = isMilkDelivery(sender, body)
        if (!milk && !isBankMessage(sender, body)) return
        val otp = !milk && isOtp(body)
        val last4 = extractLast4(body)
        // The last four digits are not a secret and keep the OTP question
        // tied to the right card; they are re-attached after masking.
        val redacted = redact(body).let {
            if (otp && last4 != null && !it.contains(last4)) "$it Card •••• $last4" else it
        }
        val id = SmsCaptureSpool.appendEvent(
            context, sender, redacted, receivedAt, source, otp,
        ) ?: return
        // Tell the user something was captured; tapping opens that exact
        // review entry. OTPs stay quiet (the bank's own OTP alert covers them).
        if (!otp) notifyCaptured(context, id, redacted, milk, receivedAt)
        if (otp) {
            if (isTransactionOtp(body)) {
                SmsCaptureSpool.addPendingOtp(context, id, sender, last4, receivedAt)
                scheduleOtpCheck(context, id, receivedAt + OTP_CHECK_DELAY_MS)
            }
        } else {
            SmsCaptureSpool.resolveOtpForTransaction(context, sender, last4, receivedAt)
        }
    }

    private fun isTransactionOtp(text: String): Boolean =
        !(LOGIN_WORD.containsMatchIn(text) && !TXN_WORD.containsMatchIn(text))

    /**
     * One notification per captured message, deep-linking to its review row
     * (`meridian://sms-inbox?entry=<id>`). The body is the already-redacted
     * text, kept private on the lock screen.
     */
    private fun notifyCaptured(context: Context, id: String, text: String, milk: Boolean, receivedAt: Long) {
        try {
            val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O &&
                mgr.getNotificationChannel(CHANNEL_ID) == null
            ) {
                mgr.createNotificationChannel(
                    NotificationChannel(CHANNEL_ID, "Captured messages", NotificationManager.IMPORTANCE_DEFAULT),
                )
            }
            // An explicit ACTION_VIEW intent: the data URI is guaranteed to be
            // on the intent the activity receives (onCreate or onNewIntent).
            val open = Intent(
                Intent.ACTION_VIEW,
                Uri.parse("meridian://sms-inbox?entry=$id"),
                context,
                MainActivity::class.java,
            )
            open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            // Same payment → same notification slot (updated, never stacked).
            // The three voices of one payment quote DIFFERENT refs, so keying
            // on the ref still stacked three notifications: the slot is the
            // amount plus a half-hour bucket, which all voices of one payment
            // share. Two different payments of the same amount in that window
            // collapse into one notification; the inbox still lists both.
            val amount = paymentSignature(text)?.substringBefore('|') ?: "entry:$id"
            val bucket = receivedAt / (30 * 60 * 1000L)
            val slot = "$amount|b:$bucket".hashCode() and 0x7fffffff
            val content = PendingIntent.getActivity(
                context, slot, open,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val title = when {
                milk -> "Milk delivery detected"
                text.contains("HPCL", true) || text.contains("HP Pay", true) -> "Fuel payment detected"
                else -> "Bank message detected"
            }
            @Suppress("DEPRECATION")
            val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                Notification.Builder(context, CHANNEL_ID)
            } else {
                Notification.Builder(context)
            }
            builder
                .setSmallIcon(context.applicationInfo.icon)
                .setContentTitle(title)
                .setContentText(text.take(120))
                .setStyle(Notification.BigTextStyle().bigText(text.take(300)))
                .setContentIntent(content)
                .setAutoCancel(true)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
            mgr.notify(slot, builder.build())
            SmsCaptureSpool.rememberPosted(context, slot.toString())
        } catch (_: Exception) {
            // Notifications are best-effort; capture never depends on them.
        }
    }

    /**
     * Cancel the capture notifications once the messages were reviewed in
     * the app: a confirmed message must not keep nagging (or reappear as a
     * second notice when another voice of the same payment arrives).
     */
    fun clearCapturedNotifications(context: Context) {
        try {
            val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            for (id in SmsCaptureSpool.takePosted(context)) {
                mgr.cancel(id.toIntOrNull() ?: continue)
            }
        } catch (_: Exception) {
            // Best effort.
        }
    }

    private fun scheduleOtpCheck(context: Context, id: String, at: Long) {
        try {
            val alarm = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            val intent = Intent(context, OtpCheckReceiver::class.java)
                .setAction(OtpCheckReceiver.ACTION_CHECK)
            // One alarm per OTP: a shared pending intent would let a later
            // OTP overwrite an earlier alarm.
            val pending = PendingIntent.getBroadcast(
                context, id.hashCode() and 0x7fffffff, intent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending)
        } catch (_: Exception) {
            // Without an alarm the question still shows up next time the app opens.
        }
    }
}
