package com.krishnasairaj.meridian.sms

import android.app.Notification
import android.service.notification.NotificationListenerService
import android.service.notification.StatusBarNotification

/**
 * Captures bank-app push notifications (HDFC/SBI/ICICI apps, GPay, PhonePe…).
 *
 * Privacy: notifications are inspected in memory only. Everything that does
 * not look like a bank transaction is dropped immediately; matches go through
 * the same scrubbing pipeline as SMS (OTP codes never survive).
 */
class BankNotificationListener : NotificationListenerService() {
    override fun onNotificationPosted(sbn: StatusBarNotification?) {
        val posted = sbn ?: return
        if (posted.packageName == packageName) return
        val notification: Notification = posted.notification ?: return
        val extras = notification.extras ?: return
        val title = extras.getCharSequence(Notification.EXTRA_TITLE)?.toString().orEmpty()
        val text = (
            extras.getCharSequence(Notification.EXTRA_BIG_TEXT)
                ?: extras.getCharSequence(Notification.EXTRA_TEXT)
            )?.toString().orEmpty()
        if (text.isBlank()) return
        val combined = listOf(title, text).filter { it.isNotBlank() }.joinToString(" ")
        // Sid's Farm delivery notifications carry no amount; forward them as
        // a normalized milk event so the app can log the subscription.
        if (looksLikeMilkDelivery(posted.packageName, combined)) {
            SmsCapturePipeline.handle(this, "Sid's Farm", "Sid's Farm milk order: $combined", posted.postTime, "notification")
            return
        }
        if (!looksLikeBankAlert(combined)) return
        // OTP notifications duplicate the SMS receiver and often hide the code.
        if (SmsCapturePipeline.isOtp(combined)) return
        SmsCapturePipeline.handle(this, posted.packageName, combined, posted.postTime, "notification")
    }

    private fun looksLikeMilkDelivery(pkg: String, text: String): Boolean =
        (MILK_FARM.containsMatchIn(text) || pkg.contains("sid", ignoreCase = true)) &&
            DELIVERY_WORD.containsMatchIn(text)

    private fun looksLikeBankAlert(text: String): Boolean =
        AMOUNT.containsMatchIn(text) && BANK_WORD.containsMatchIn(text) && VERB.containsMatchIn(text)

    private companion object {
        val AMOUNT = Regex("""(?:₹|INR|Rs\.?)\s*[\d,]+(?:\.\d{1,2})?""", RegexOption.IGNORE_CASE)
        val BANK_WORD = Regex("""\b(bank|card|a/c|account|upi)\b""", RegexOption.IGNORE_CASE)
        val VERB = Regex("""\b(debited|credited|spent|paid|received|sent|withdrawn|purchase|payment)\b""", RegexOption.IGNORE_CASE)
        val MILK_FARM = Regex("""\bsid'?s\s*farm\b""", RegexOption.IGNORE_CASE)
        val DELIVERY_WORD = Regex("""\b(order|delivered|delivery)\b""", RegexOption.IGNORE_CASE)
    }
}
