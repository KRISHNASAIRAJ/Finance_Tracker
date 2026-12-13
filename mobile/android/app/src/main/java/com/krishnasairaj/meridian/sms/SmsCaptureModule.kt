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
     * Safety net for messages missed while the process was stopped: read the
     * SMS inbox since the last scan and run each one through the same
     * pipeline. The spool and the JS inbox both dedupe, so a re-read is safe.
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
            val since = prefs.getLong("last_inbox_scan", System.currentTimeMillis() - 24L * 60 * 60 * 1000)
            var count = 0
            val cursor = reactContext.contentResolver.query(
                android.net.Uri.parse("content://sms/inbox"),
                arrayOf("address", "body", "date"),
                "date > ?",
                arrayOf(since.toString()),
                "date ASC",
            )
            cursor?.use { c ->
                val address = c.getColumnIndex("address")
                val body = c.getColumnIndex("body")
                val date = c.getColumnIndex("date")
                while (c.moveToNext() && count < 200) {
                    val sender = if (address >= 0) c.getString(address) ?: "" else ""
                    val text = if (body >= 0) c.getString(body) ?: "" else ""
                    val at = if (date >= 0) c.getLong(date) else System.currentTimeMillis()
                    SmsCapturePipeline.handle(reactContext, sender, text, at, "sms")
                    count++
                }
            }
            prefs.edit().putLong("last_inbox_scan", System.currentTimeMillis()).apply()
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
