package com.krishnasairaj.meridian.sms

import android.Manifest
import android.content.ComponentName
import android.content.Intent
import android.content.pm.PackageManager
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.WritableArray
import org.json.JSONArray

/**
 * SmsCaptureModule — JS bridge for the bank SMS capture.
 *
 * Only scrubbed text crosses the bridge; OTP codes and card secrets stay out
 * of every payload by construction.
 */
class SmsCaptureModule(private val reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "SmsCapture"

    @ReactMethod
    fun drainEvents(promise: Promise) {
        try {
            promise.resolve(toEventsArray(SmsCaptureSpool.drainEventsJson(reactContext)))
        } catch (e: Exception) {
            promise.reject("E_DRAIN_EVENTS", e.message, e)
        }
    }

    @ReactMethod
    fun drainOtpAnswers(promise: Promise) {
        try {
            promise.resolve(toAnswersArray(SmsCaptureSpool.drainAnswersJson(reactContext)))
        } catch (e: Exception) {
            promise.reject("E_DRAIN_ANSWERS", e.message, e)
        }
    }

    /**
     * Cancel the capture notifications once the messages were reviewed in
     * the app (the inbox is the source of truth, the notice is only a nudge).
     */
    @ReactMethod
    fun clearNotifications(promise: Promise) {
        try {
            SmsCapturePipeline.clearCapturedNotifications(reactContext)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_CLEAR_NOTIFICATIONS", e.message, e)
        }
    }

    /**
     * Safety net for messages missed while the process was stopped: read the
     * SMS inbox and run each one through the same pipeline.
     *
     * Two overlapping windows, not just a cursor: everything after the last
     * seen _id, PLUS the last seven days again. An APK update (or an uninstall
     * that clears app data) must recover messages that were never reviewed;
     * the spool's persistent seen-ledger and the JS inbox dedupe make the
     * re-read idempotent, so nothing is detected (or deducted) twice.
     */
    @ReactMethod
    fun scanInbox(promise: Promise) {
        try {
            if (reactContext.checkSelfPermission(Manifest.permission.READ_SMS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                promise.resolve(0)
                return
            }
            val prefs = reactContext.getSharedPreferences("meridian_sms_capture", 0)
            // An _id cursor, not a date cursor: a message delayed by the
            // carrier keeps an OLD timestamp but still gets a NEW inbox id,
            // so a date filter alone could skip it forever.
            val lastId = prefs.getLong("last_inbox_id", 0L)
            val lookbackSince = System.currentTimeMillis() - LOOKBACK_MS
            val selection = if (lastId > 0L) "_id > ? OR date > ?" else "date > ?"
            val selectionArgs =
                if (lastId > 0L) arrayOf(lastId.toString(), lookbackSince.toString())
                else arrayOf(lookbackSince.toString())
            var count = 0
            var maxId = lastId
            val cursor = reactContext.contentResolver.query(
                android.net.Uri.parse("content://sms/inbox"),
                arrayOf("_id", "address", "body", "date"),
                selection,
                selectionArgs,
                "_id ASC",
            )
            cursor?.use { c ->
                val id = c.getColumnIndex("_id")
                val address = c.getColumnIndex("address")
                val body = c.getColumnIndex("body")
                val date = c.getColumnIndex("date")
                while (c.moveToNext() && count < MAX_SCAN) {
                    val rowId = if (id >= 0) c.getLong(id) else 0L
                    if (rowId > maxId) maxId = rowId
                    val sender = if (address >= 0) c.getString(address) ?: "" else ""
                    val text = if (body >= 0) c.getString(body) ?: "" else ""
                    val at = if (date >= 0) c.getLong(date) else System.currentTimeMillis()
                    // "inbox" (not "sms"): the receiver and the scan are two
                    // channels that may hand over the same message, so the
                    // dedupe treats them as a cross-source copy.
                    SmsCapturePipeline.handle(reactContext, sender, text, at, "inbox")
                    count++
                }
            }
            prefs.edit().putLong("last_inbox_id", maxId).apply()
            promise.resolve(count)
        } catch (e: Exception) {
            promise.reject("E_SCAN_INBOX", e.message, e)
        }
    }

    @ReactMethod
    fun getStatus(promise: Promise) {
        try {
            val now = System.currentTimeMillis()
            val map = Arguments.createMap()
            map.putBoolean("smsPermission", hasSmsPermission())
            map.putBoolean("notificationAccess", hasNotificationAccess())
            map.putInt("spooled", SmsCaptureSpool.eventCount(reactContext))
            map.putInt("pendingOtps", SmsCaptureSpool.pendingOtps(reactContext, now).length())
            promise.resolve(map)
        } catch (e: Exception) {
            promise.reject("E_STATUS", e.message, e)
        }
    }

    @ReactMethod
    fun openNotificationAccessSettings(promise: Promise) {
        try {
            val intent = Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS)
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            reactContext.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_SETTINGS", e.message, e)
        }
    }

    private fun hasSmsPermission(): Boolean =
        reactContext.checkSelfPermission(Manifest.permission.RECEIVE_SMS) ==
            PackageManager.PERMISSION_GRANTED

    private companion object {
        /** Re-read window on every scan, independent of the _id cursor. */
        const val LOOKBACK_MS = 7L * 24 * 60 * 60 * 1000
        /** Messages handled per scan (the rest are picked up next time). */
        const val MAX_SCAN = 500
    }

    private fun hasNotificationAccess(): Boolean {
        val enabled = Settings.Secure.getString(
            reactContext.contentResolver, "enabled_notification_listeners",
        ) ?: return false
        val component = ComponentName(reactContext, BankNotificationListener::class.java)
        return enabled.split(":").any { ComponentName.unflattenFromString(it) == component }
    }

    private fun toEventsArray(json: String): WritableArray {
        val arr = Arguments.createArray()
        val source = try { JSONArray(json) } catch (e: Exception) { JSONArray() }
        for (i in 0 until source.length()) {
            val o = source.optJSONObject(i) ?: continue
            val map = Arguments.createMap()
            map.putString("id", o.optString("id"))
            map.putString("sender", o.optString("sender"))
            map.putString("body", o.optString("body"))
            map.putDouble("receivedAt", o.optLong("receivedAt").toDouble())
            map.putString("source", o.optString("source"))
            arr.pushMap(map)
        }
        return arr
    }

    private fun toAnswersArray(json: String): WritableArray {
        val arr = Arguments.createArray()
        val source = try { JSONArray(json) } catch (e: Exception) { JSONArray() }
        for (i in 0 until source.length()) {
            val o = source.optJSONObject(i) ?: continue
            val map = Arguments.createMap()
            map.putString("id", o.optString("id"))
            map.putString("answer", o.optString("answer"))
            map.putDouble("at", o.optLong("at").toDouble())
            arr.pushMap(map)
        }
        return arr
    }
}
