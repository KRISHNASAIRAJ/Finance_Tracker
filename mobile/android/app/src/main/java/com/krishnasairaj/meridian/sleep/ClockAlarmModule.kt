package com.krishnasairaj.meridian.sleep

import android.content.Intent
import android.provider.AlarmClock
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray

/**
 * ClockAlarmModule - hands the sleep card's schedule to the phone's own
 * Clock app.
 *
 * No alarm is ever rung by this app: ACTION_SET_ALARM creates a real
 * repeating alarm inside the Clock app (ring, snooze and dismiss are the
 * system's own). Days are Calendar weekday constants (1 = Sunday … 7 =
 * Saturday), which is exactly what AlarmClock.EXTRA_DAYS expects.
 */
class ClockAlarmModule(reactContext: ReactApplicationContext) :
    ReactContextBaseJavaModule(reactContext) {

    override fun getName() = "ClockAlarm"

    /** Is there a Clock app that accepts alarms? (JS hides the control if not.) */
    @ReactMethod
    fun isAvailable(promise: Promise) {
        try {
            val ctx = reactApplicationContext
            promise.resolve(
                Intent(AlarmClock.ACTION_SET_ALARM).resolveActivity(ctx.packageManager) != null
            )
        } catch (e: Exception) {
            promise.resolve(false)
        }
    }

    /**
     * Create an alarm in the Clock app.
     * @param days Calendar weekday constants; empty = a one-shot alarm.
     * @param skipUi true asks the Clock app to save the alarm without showing
     *               its editor (apps that do not support it open it anyway).
     */
    @ReactMethod
    fun setAlarm(
        hour: Int,
        minute: Int,
        days: ReadableArray?,
        label: String,
        skipUi: Boolean,
        promise: Promise
    ) {
        try {
            val ctx = reactApplicationContext
            val intent = Intent(AlarmClock.ACTION_SET_ALARM).apply {
                putExtra(AlarmClock.EXTRA_HOUR, hour)
                putExtra(AlarmClock.EXTRA_MINUTES, minute)
                putExtra(AlarmClock.EXTRA_MESSAGE, label)
                putExtra(AlarmClock.EXTRA_SKIP_UI, skipUi)
                if (days != null && days.size() > 0) {
                    val list = ArrayList<Int>()
                    for (i in 0 until days.size()) list.add(days.getInt(i))
                    putExtra(AlarmClock.EXTRA_DAYS, list)
                }
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(ctx.packageManager) == null) {
                promise.resolve(false)
                return
            }
            ctx.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_ALARM", e.message ?: "alarm failed", e)
        }
    }

    /** Open the Clock app's alarm list (to review or delete old alarms). */
    @ReactMethod
    fun showAlarms(promise: Promise) {
        try {
            val ctx = reactApplicationContext
            val intent = Intent(AlarmClock.ACTION_SHOW_ALARMS).apply {
                addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            }
            if (intent.resolveActivity(ctx.packageManager) == null) {
                promise.resolve(false)
                return
            }
            ctx.startActivity(intent)
            promise.resolve(true)
        } catch (e: Exception) {
            promise.reject("E_ALARM", e.message ?: "clock failed", e)
        }
    }
}
