package com.krishnasairaj.meridian.sms

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/**
 * Receives bank SMS and hands each (multipart-reassembled) message to the
 * capture pipeline. Kept deliberately tiny: the pipeline does the work and
 * the spool is durable, so a killed process loses nothing.
 */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val messages = Telephony.Sms.Intents.getMessagesFromIntent(intent) ?: return
        for ((sender, parts) in messages.groupBy { it.originatingAddress ?: "" }) {
            val body = parts.joinToString("") { it.messageBody ?: "" }
            val at = parts.minOfOrNull { it.timestampMillis } ?: System.currentTimeMillis()
            SmsCapturePipeline.handle(context, sender, body, at, "sms")
        }
    }
}
