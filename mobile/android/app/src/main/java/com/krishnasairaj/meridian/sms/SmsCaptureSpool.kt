package com.krishnasairaj.meridian.sms

import android.content.Context
import android.content.SharedPreferences
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID
import kotlin.math.abs

/**
 * Durable spool for captured bank messages and pending OTP checks.
 *
 * Privacy: only text already scrubbed by [SmsCapturePipeline.redact] is
 * written here. OTP codes, CVV, PIN, expiry and full card numbers never
 * reach this class.
 */
object SmsCaptureSpool {
    private const val PREFS = "meridian_sms_capture"
    private const val KEY_EVENTS = "events"
    private const val KEY_OTPS = "pending_otps"
    private const val KEY_ANSWERS = "otp_answers"
    /** Last handled message identities: dedupes across drains and rescans. */
    private const val KEY_SEEN = "seen_events"
    private const val KEY_POSTED = "posted_notifications"
    private const val MAX_SEEN = 800
    private const val MAX_EVENTS = 300
    private const val MAX_OTP_AGE_MS = 24 * 60 * 60 * 1000L
    private const val DEDUPE_WINDOW_MS = 5 * 60 * 1000L
    /**
     * Two copies of the SAME event can arrive minutes apart across channels
     * (SMS + bank-app notification, or the receiver + the inbox scan).
     */
    private const val CROSS_SOURCE_DEDUPE_MS = 10 * 60 * 1000L
    /**
     * Inside one channel a repeat is only the same event when it lands at the
     * same instant. Banks send the exact same text for 3 identical payments
     * (3 × ₹500) and those are 3 real events, not duplicates.
     */
    private const val SAME_SOURCE_DEDUPE_MS = 2_000L
    private const val OTP_MATCH_WINDOW_MS = 30 * 60 * 1000L

    private fun prefs(context: Context): SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun readArray(p: SharedPreferences, key: String): JSONArray =
        try {
            JSONArray(p.getString(key, "[]") ?: "[]")
        } catch (e: Exception) {
            JSONArray()
        }

    /** Returns the new event id, or null when the same message is already spooled. */
    @Synchronized
    fun appendEvent(
        context: Context,
        sender: String,
        body: String,
        receivedAt: Long,
        source: String,
        isOtp: Boolean,
    ): String? {
        val p = prefs(context)
        // Persistent identity ledger: a message already handled in an earlier
        // drain (or before an APK update) must never be spooled again. The
        // spool itself is empty after a drain, so this is what keeps a rescan
        // of the SMS inbox from re-detecting old messages.
        val seenKey = "$sender|$receivedAt|${body.hashCode()}"
        val seen = readArray(p, KEY_SEEN)
        for (i in 0 until seen.length()) {
            if (seen.optString(i) == seenKey) return null
        }
        val events = readArray(p, KEY_EVENTS)
        for (i in 0 until events.length()) {
            val e = events.optJSONObject(i) ?: continue
            if (e.optString("sender") != sender || e.optString("body") != body) continue
            val window = if (e.optString("source") == source) {
                SAME_SOURCE_DEDUPE_MS
            } else {
                CROSS_SOURCE_DEDUPE_MS
            }
            if (abs(e.optLong("receivedAt") - receivedAt) < window) return null
        }
        val id = UUID.randomUUID().toString()
        val event = JSONObject()
        event.put("id", id)
        event.put("sender", sender)
        event.put("body", body)
        event.put("receivedAt", receivedAt)
        event.put("source", source)
        event.put("otp", isOtp)
        events.put(event)
        while (events.length() > MAX_EVENTS) events.remove(0)
        seen.put(seenKey)
        while (seen.length() > MAX_SEEN) seen.remove(0)
        p.edit().putString(KEY_EVENTS, events.toString()).putString(KEY_SEEN, seen.toString()).apply()
        return id
    }

    @Synchronized
    fun drainEventsJson(context: Context): String {
        val p = prefs(context)
        val events = readArray(p, KEY_EVENTS)
        p.edit().putString(KEY_EVENTS, "[]").apply()
        return events.toString()
    }

    @Synchronized
    fun eventCount(context: Context): Int = readArray(prefs(context), KEY_EVENTS).length()

    // ── Pending OTPs: kept until answered or resolved by a later alert ──

    private fun prune(otps: JSONArray, now: Long): JSONArray {
        val out = JSONArray()
        for (i in 0 until otps.length()) {
            val o = otps.optJSONObject(i) ?: continue
            if (now - o.optLong("at") <= MAX_OTP_AGE_MS) out.put(o)
        }
        return out
    }

    @Synchronized
    fun addPendingOtp(context: Context, id: String, sender: String, cardLast4: String?, at: Long) {
        val p = prefs(context)
        val otps = prune(readArray(p, KEY_OTPS), at)
        // The SMS and its notification copy must not create two questions.
        for (i in 0 until otps.length()) {
            val o = otps.optJSONObject(i) ?: continue
            if (o.optString("cardLast4") == (cardLast4 ?: "") &&
                abs(o.optLong("at") - at) < DEDUPE_WINDOW_MS
            ) return
        }
        val otp = JSONObject()
        otp.put("id", id)
        otp.put("sender", sender)
        otp.put("cardLast4", cardLast4 ?: "")
        otp.put("at", at)
        otp.put("notified", false)
        otps.put(otp)
        p.edit().putString(KEY_OTPS, otps.toString()).apply()
    }

    @Synchronized
    fun pendingOtps(context: Context, now: Long): JSONArray =
        prune(readArray(prefs(context), KEY_OTPS), now)

    /** The bank part of a DLT sender id: AX-SBICRD-S → SBICRD. */
    fun bankHint(sender: String): String =
        sender.split("-").let { parts -> if (parts.size >= 2) parts[1] else sender }

    /** A transaction alert answers the OTP questions of the same card/bank. */
    @Synchronized
    fun resolveOtpForTransaction(context: Context, sender: String, cardLast4: String?, at: Long) {
        val p = prefs(context)
        val otps = readArray(p, KEY_OTPS)
        val out = JSONArray()
        val bank = bankHint(sender)
        for (i in 0 until otps.length()) {
            val o = otps.optJSONObject(i) ?: continue
            val sameCard = cardLast4 != null && o.optString("cardLast4") == cardLast4
            val sameBank = bank.isNotEmpty() && bankHint(o.optString("sender")) == bank
            val delta = at - o.optLong("at")
            if ((sameCard || sameBank) && delta in 0..OTP_MATCH_WINDOW_MS) continue
            out.put(o)
        }
        p.edit().putString(KEY_OTPS, out.toString()).apply()
    }

    @Synchronized
    fun markOtpsNotified(context: Context, ids: Set<String>) {
        val p = prefs(context)
        val otps = readArray(p, KEY_OTPS)
        for (i in 0 until otps.length()) {
            val o = otps.optJSONObject(i) ?: continue
            if (ids.contains(o.optString("id"))) o.put("notified", true)
        }
        p.edit().putString(KEY_OTPS, otps.toString()).apply()
    }

    /** Store the Yes/No answer for the JS review queue, then drop the OTP. */
    @Synchronized
    fun setOtpAnswer(context: Context, id: String, answer: String) {
        val p = prefs(context)
        val otps = readArray(p, KEY_OTPS)
        val out = JSONArray()
        var sender = ""
        var cardLast4 = ""
        for (i in 0 until otps.length()) {
            val o = otps.optJSONObject(i) ?: continue
            if (o.optString("id") == id) {
                sender = o.optString("sender")
                cardLast4 = o.optString("cardLast4")
            } else {
                out.put(o)
            }
        }
        p.edit().putString(KEY_OTPS, out.toString()).apply()
        val answers = readArray(p, KEY_ANSWERS)
        val a = JSONObject()
        a.put("id", id)
        a.put("answer", answer)
        a.put("at", System.currentTimeMillis())
        a.put("sender", sender)
        a.put("cardLast4", cardLast4)
        answers.put(a)
        p.edit().putString(KEY_ANSWERS, answers.toString()).apply()
    }

    @Synchronized
    fun drainAnswersJson(context: Context): String {
        val p = prefs(context)
        val answers = readArray(p, KEY_ANSWERS)
        p.edit().putString(KEY_ANSWERS, "[]").apply()
        return answers.toString()
    }

    // ── Posted capture notifications: ids so they can be cancelled ──

    @Synchronized
    fun rememberPosted(context: Context, id: String) {
        val p = prefs(context)
        val posted = readArray(p, KEY_POSTED)
        for (i in 0 until posted.length()) if (posted.optString(i) == id) return
        posted.put(id)
        while (posted.length() > 50) posted.remove(0)
        p.edit().putString(KEY_POSTED, posted.toString()).apply()
    }

    /** Every posted id, cleared from the ledger (so nothing is cancelled twice). */
    @Synchronized
    fun takePosted(context: Context): List<String> {
        val p = prefs(context)
        val posted = readArray(p, KEY_POSTED)
        val out = ArrayList<String>()
        for (i in 0 until posted.length()) out.add(posted.optString(i))
        p.edit().putString(KEY_POSTED, "[]").apply()
        return out
    }
}
