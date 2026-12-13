package com.krishnasairaj.meridian.sms

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent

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
        Regex("""\b(\d{4,8})\s+is\s+your\s+(?:OTP|one[-\s]?time\s*(?:password|passcode)|verification\s*code|code)\b""", RegexOption.IGNORE_CASE),
        Regex("""\b(?:OTP|one[-\s]?time\s*(?:password|passcode)|verification\s*code|security\s*code)\b[^\d\n]{0,24}?(\d{4,8})\b""", RegexOption.IGNORE_CASE),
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
        if (!BANK_SENDER.containsMatchIn(sender) && !BANK_NAME.containsMatchIn(body)) return false
        if (isOtp(body)) return true
        if (!AMOUNT.containsMatchIn(body)) return false
        return TXN_VERB.containsMatchIn(body)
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
        if (!isBankMessage(sender, body)) return
        val otp = isOtp(body)
        val last4 = extractLast4(body)
        // The last four digits are not a secret and keep the OTP question
        // tied to the right card; they are re-attached after masking.
        val redacted = redact(body).let {
            if (otp && last4 != null && !it.contains(last4)) "$it Card •••• $last4" else it
        }
        val id = SmsCaptureSpool.appendEvent(
            context, sender, redacted, receivedAt, source, otp,
        ) ?: return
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
