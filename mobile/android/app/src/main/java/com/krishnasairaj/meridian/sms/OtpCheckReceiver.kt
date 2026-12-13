package com.krishnasairaj.meridian.sms

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.os.Build

/**
 * Fifteen minutes after a card OTP, if no payment/spend alert arrived, ask
 * "did the payment go through?" with Yes / No actions.
 *
 * The answer is written to the spool and read by the app on next open.
 */
class OtpCheckReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        when (intent.action) {
            ACTION_CHECK -> notifyUnanswered(context)
            ACTION_YES, ACTION_NO -> {
                val id = intent.getStringExtra(EXTRA_ID) ?: return
                val answer = if (intent.action == ACTION_YES) "yes" else "no"
                SmsCaptureSpool.setOtpAnswer(context, id, answer)
                val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                mgr.cancel(requestCode(id))
            }
        }
    }

    private fun notifyUnanswered(context: Context) {
        val now = System.currentTimeMillis()
        val pending = SmsCaptureSpool.pendingOtps(context, now)
        val notified = mutableSetOf<String>()
        var shown = 0
        for (i in 0 until pending.length()) {
            if (shown >= 3) break
            val otp = pending.optJSONObject(i) ?: continue
            if (otp.optBoolean("notified")) continue
            if (now - otp.optLong("at") < SmsCapturePipeline.OTP_CHECK_DELAY_MS) continue
            showNotification(context, otp.optString("id"), otp.optString("cardLast4"))
            notified.add(otp.optString("id"))
            shown++
        }
        if (notified.isNotEmpty()) SmsCaptureSpool.markOtpsNotified(context, notified)
    }

    private fun showNotification(context: Context, id: String, cardLast4: String) {
        ensureChannel(context)
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        val open = context.packageManager.getLaunchIntentForPackage(context.packageName) ?: return
        open.data = android.net.Uri.parse("meridian://sms-inbox")
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        val contentIntent = PendingIntent.getActivity(
            context, requestCode("$id:open"), open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val yes = PendingIntent.getBroadcast(
            context, requestCode("$id:yes"),
            Intent(context, OtpCheckReceiver::class.java).setAction(ACTION_YES).putExtra(EXTRA_ID, id),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val no = PendingIntent.getBroadcast(
            context, requestCode("$id:no"),
            Intent(context, OtpCheckReceiver::class.java).setAction(ACTION_NO).putExtra(EXTRA_ID, id),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val card = if (cardLast4.isNotEmpty()) " •••• $cardLast4" else ""
        @Suppress("DEPRECATION")
        val builder = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            Notification.Builder(context, CHANNEL_ID)
        } else {
            Notification.Builder(context)
        }
        builder
            .setSmallIcon(context.applicationInfo.icon)
            .setContentTitle("Did the payment go through?")
            .setContentText("An OTP was used on your card$card but no payment message arrived.")
            .setContentIntent(contentIntent)
            .setAutoCancel(true)
            .addAction(Notification.Action.Builder(0, "Yes", yes).build())
            .addAction(Notification.Action.Builder(0, "No", no).build())
        mgr.notify(requestCode(id), builder.build())
    }

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val mgr = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (mgr.getNotificationChannel(CHANNEL_ID) == null) {
            mgr.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, "Payment checks", NotificationManager.IMPORTANCE_DEFAULT),
            )
        }
    }

    companion object {
        const val ACTION_CHECK = "com.krishnasairaj.meridian.sms.OTP_CHECK"
        const val ACTION_YES = "com.krishnasairaj.meridian.sms.OTP_YES"
        const val ACTION_NO = "com.krishnasairaj.meridian.sms.OTP_NO"
        const val EXTRA_ID = "otp_id"
        private const val CHANNEL_ID = "sms-otp-check"

        private fun requestCode(key: String): Int = key.hashCode() and 0x7fffffff
    }
}
