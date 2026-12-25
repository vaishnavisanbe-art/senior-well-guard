package com.seniorwellguard.notifications

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.work.Data
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.time.Instant
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.TimeUnit

/**
 * Scheduled local notifications for the Senior Well Guard Android client.
 * Reads the shared Cloud Firestore `appointments` fields:
 * `reminderEnabled`, `reminderMinutesBefore`, `timezone`, and `reminderScheduledAt` (ISO-8601 UTC).
 */
object AppointmentReminderScheduler {
    private const val CHANNEL_ID = "swg_appointment_reminders"

    fun ensureNotificationChannel(context: Context) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Doctor Appointment Reminders",
                NotificationManager.IMPORTANCE_HIGH
            ).apply {
                description = "Scheduled local reminders for upcoming doctor appointments."
            }
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            manager.createNotificationChannel(channel)
        }
    }

    fun scheduleFromFirestoreAppointment(
        context: Context,
        appointmentId: String,
        title: String,
        doctorName: String,
        clinicName: String,
        appointmentDate: String,
        appointmentTime: String,
        timezone: String?,
        reminderEnabled: Boolean,
        reminderMinutesBefore: Long,
        reminderScheduledAtIso: String?
    ) {
        val workManager = WorkManager.getInstance(context)
        val uniqueWorkName = "swg_appt_reminder_$appointmentId"

        if (!reminderEnabled) {
            workManager.cancelUniqueWork(uniqueWorkName)
            return
        }

        val triggerEpochMs = resolveTriggerEpochMs(
            appointmentDate,
            appointmentTime,
            timezone,
            reminderMinutesBefore,
            reminderScheduledAtIso
        ) ?: return

        val delayMs = triggerEpochMs - System.currentTimeMillis()
        if (delayMs < -TimeUnit.MINUTES.toMillis(15)) {
            return
        }

        val input = Data.Builder()
            .putString("appointmentId", appointmentId)
            .putString("title", title)
            .putString("doctorName", doctorName)
            .putString("clinicName", clinicName)
            .putString("appointmentDate", appointmentDate)
            .putString("appointmentTime", appointmentTime)
            .build()

        val request = OneTimeWorkRequestBuilder<AppointmentReminderWorker>()
            .setInitialDelay(maxOf(0L, delayMs), TimeUnit.MILLISECONDS)
            .setInputData(input)
            .build()

        workManager.enqueueUniqueWork(uniqueWorkName, ExistingWorkPolicy.REPLACE, request)
    }

    fun cancelReminder(context: Context, appointmentId: String) {
        WorkManager.getInstance(context).cancelUniqueWork("swg_appt_reminder_$appointmentId")
    }

    private fun resolveTriggerEpochMs(
        appointmentDate: String,
        appointmentTime: String,
        timezone: String?,
        reminderMinutesBefore: Long,
        reminderScheduledAtIso: String?
    ): Long? {
        if (!reminderScheduledAtIso.isNullOrBlank()) {
            runCatching { Instant.parse(reminderScheduledAtIso).toEpochMilli() }.getOrNull()?.let {
                return it
            }
        }
        return runCatching {
            val zone = runCatching { ZoneId.of(timezone ?: "UTC") }.getOrDefault(ZoneId.systemDefault())
            val dateParts = appointmentDate.split("-").map { it.toInt() }
            val timeParts = appointmentTime.split(":").map { it.toInt() }
            val zdt = ZonedDateTime.of(
                dateParts[0],
                dateParts[1],
                dateParts[2],
                timeParts[0],
                timeParts[1],
                0,
                0,
                zone
            )
            zdt.minusMinutes(reminderMinutesBefore).toInstant().toEpochMilli()
        }.getOrNull()
    }
}

class AppointmentReminderWorker(
    appContext: Context,
    params: WorkerParameters
) : Worker(appContext, params) {
    override fun doWork(): Result {
        AppointmentReminderScheduler.ensureNotificationChannel(applicationContext)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ActivityCompat.checkSelfPermission(
                applicationContext,
                Manifest.permission.POST_NOTIFICATIONS
            ) != PackageManager.PERMISSION_GRANTED
        ) {
            return Result.failure()
        }

        val appointmentId = inputData.getString("appointmentId") ?: return Result.success()
        val title = inputData.getString("title") ?: "Doctor Appointment"
        val doctorName = inputData.getString("doctorName") ?: ""
        val clinicName = inputData.getString("clinicName") ?: ""
        val date = inputData.getString("appointmentDate") ?: ""
        val time = inputData.getString("appointmentTime") ?: ""

        val body = buildString {
            append(doctorName)
            if (clinicName.isNotBlank()) append(" · $clinicName")
            if (date.isNotBlank()) append(" ($date $time)")
        }

        val notification = NotificationCompat.Builder(applicationContext, "swg_appointment_reminders")
            .setSmallIcon(android.R.drawable.ic_dialog_info)
            .setContentTitle("Appointment Reminder: $title")
            .setContentText(body)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()

        NotificationManagerCompat.from(applicationContext)
            .notify(appointmentId.hashCode(), notification)
        return Result.success()
    }
}
