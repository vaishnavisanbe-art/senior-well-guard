import { useEffect, useRef } from 'react';
import type { Appointment } from '../types/healthcare';

export type BrowserNotificationPermission = 'unsupported' | 'default' | 'granted' | 'denied';

export interface NotificationDeliveryCheck {
  dispatched: boolean;
  verifiedShown: boolean;
  permission: BrowserNotificationPermission;
  detail: string;
}

interface AndroidReminderBridge {
  scheduleAppointmentReminder?: (payloadJson: string) => boolean | void;
  cancelAppointmentReminder?: (appointmentId: string) => void;
}

export function getBrowserTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
}

export function getNotificationPermissionState(): BrowserNotificationPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission as BrowserNotificationPermission;
}

export async function requestBrowserNotificationPermission(): Promise<BrowserNotificationPermission> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  try {
    const result = await Notification.requestPermission();
    return result as BrowserNotificationPermission;
  } catch {
    return getNotificationPermissionState();
  }
}

export function computeZonedTimestampMs(
  dateStr: string,
  timeStr: string,
  timezone?: string
): number | null {
  const dateParts = dateStr.split('-').map(Number);
  const timeParts = timeStr.split(':').map(Number);
  if (
    dateParts.length !== 3 ||
    timeParts.length < 2 ||
    dateParts.some(Number.isNaN) ||
    timeParts.some(Number.isNaN)
  ) {
    return null;
  }
  const [year, month, day] = dateParts;
  const [hour, minute] = timeParts;
  const tz = timezone && timezone.trim() ? timezone.trim() : getBrowserTimeZone();

  try {
    const wallOffset = (utcMs: number): number => {
      const parts = new Intl.DateTimeFormat('en-US', {
        timeZone: tz,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
      }).formatToParts(new Date(utcMs));
      const map: Record<string, number> = {};
      for (const p of parts) {
        if (p.type !== 'literal') map[p.type] = Number(p.value);
      }
      const h = map.hour === 24 ? 0 : map.hour;
      const asUtc = Date.UTC(map.year, map.month - 1, map.day, h, map.minute, map.second);
      return asUtc - utcMs;
    };

    const guess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
    const firstOffset = wallOffset(guess);
    const secondOffset = wallOffset(guess - firstOffset);
    return guess - secondOffset;
  } catch {
    return new Date(year, month - 1, day, hour, minute, 0, 0).getTime();
  }
}

export function getAppointmentTimestampMs(appt: Appointment): number | null {
  return computeZonedTimestampMs(
    appt.appointmentDate,
    appt.appointmentTime,
    appt.timezone || getBrowserTimeZone()
  );
}

export function getReminderTriggerMs(appt: Appointment): number | null {
  if (appt.reminderEnabled === false) return null;
  if (appt.reminderScheduledAt) {
    const parsed = Date.parse(appt.reminderScheduledAt);
    if (!Number.isNaN(parsed)) return parsed;
  }
  const apptMs = getAppointmentTimestampMs(appt);
  if (apptMs === null) return null;
  const mins = typeof appt.reminderMinutesBefore === 'number' ? appt.reminderMinutesBefore : 30;
  return apptMs - mins * 60_000;
}

export function sendVerifiedBrowserNotification(
  title: string,
  body: string,
  tag?: string
): Promise<NotificationDeliveryCheck> {
  const permission = getNotificationPermissionState();
  if (permission === 'unsupported') {
    return Promise.resolve({
      dispatched: false,
      verifiedShown: false,
      permission,
      detail: 'Browser Notifications API is not supported in this browser.',
    });
  }
  if (permission !== 'granted') {
    return Promise.resolve({
      dispatched: false,
      verifiedShown: false,
      permission,
      detail:
        permission === 'denied'
          ? 'Browser notifications are blocked in browser site settings.'
          : 'Browser notification permission has not been granted yet.',
    });
  }

  return new Promise((resolve) => {
    try {
      const notification = new Notification(title, { body, tag });
      let settled = false;
      const finish = (verifiedShown: boolean, detail: string) => {
        if (settled) return;
        settled = true;
        resolve({
          dispatched: true,
          verifiedShown,
          permission: 'granted',
          detail,
        });
      };

      notification.onshow = () => {
        finish(true, 'Browser notification shown and confirmed by the browser.');
      };
      notification.onerror = () => {
        if (settled) return;
        settled = true;
        resolve({
          dispatched: false,
          verifiedShown: false,
          permission: 'granted',
          detail: 'Browser refused or failed to render the notification.',
        });
      };

      setTimeout(() => {
        finish(
          false,
          'Notification sent to browser queue (OS display confirmation depends on browser/OS focus rules).'
        );
      }, 650);
    } catch (err) {
      resolve({
        dispatched: false,
        verifiedShown: false,
        permission,
        detail: err instanceof Error ? err.message : 'Unable to trigger browser notification.',
      });
    }
  });
}

export function syncAppointmentToAndroidBridge(appt: Appointment): {
  nativeBridgeScheduled: boolean;
  cloudTriggerIso: string | null;
} {
  const triggerMs = getReminderTriggerMs(appt);
  const cloudTriggerIso = triggerMs !== null ? new Date(triggerMs).toISOString() : null;
  const win = window as unknown as { SeniorWellGuardAndroid?: AndroidReminderBridge };
  const bridge = typeof window !== 'undefined' ? win.SeniorWellGuardAndroid : undefined;

  if (bridge && typeof bridge.scheduleAppointmentReminder === 'function') {
    if (appt.reminderEnabled === false || appt.status !== 'scheduled' || triggerMs === null) {
      bridge.cancelAppointmentReminder?.(appt.id);
      return { nativeBridgeScheduled: false, cloudTriggerIso };
    }
    const accepted = bridge.scheduleAppointmentReminder(
      JSON.stringify({
        id: appt.id,
        title: appt.title,
        doctorName: appt.doctorName,
        location: appt.clinicName || '',
        appointmentDate: appt.appointmentDate,
        appointmentTime: appt.appointmentTime,
        timezone: appt.timezone || getBrowserTimeZone(),
        reminderMinutesBefore: appt.reminderMinutesBefore ?? 30,
        triggerAtEpochMs: triggerMs,
        triggerAtIso: cloudTriggerIso,
      })
    );
    return { nativeBridgeScheduled: accepted !== false, cloudTriggerIso };
  }

  return { nativeBridgeScheduled: false, cloudTriggerIso };
}

export function downloadAppointmentIcsReminder(appt: Appointment): boolean {
  const apptMs = getAppointmentTimestampMs(appt);
  if (apptMs === null || typeof document === 'undefined') return false;

  const formatIcsUtc = (ms: number) =>
    new Date(ms)
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}Z$/, 'Z');

  const escapeIcs = (s: string) =>
    s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

  const minutesBefore = Math.max(0, appt.reminderMinutesBefore ?? 30);
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Senior Well Guard//Appointment Reminder//EN',
    'BEGIN:VEVENT',
    `UID:swg-appt-${appt.id}@seniorwellguard`,
    `DTSTAMP:${formatIcsUtc(Date.now())}`,
    `DTSTART:${formatIcsUtc(apptMs)}`,
    `DTEND:${formatIcsUtc(apptMs + 30 * 60_000)}`,
    `SUMMARY:${escapeIcs(`${appt.title} - ${appt.doctorName}`)}`,
    `LOCATION:${escapeIcs(appt.clinicName || 'Clinic / Medical Center')}`,
    `DESCRIPTION:${escapeIcs(appt.notes || `Doctor: ${appt.doctorName}`)}`,
  ];

  if (appt.reminderEnabled !== false) {
    lines.push(
      'BEGIN:VALARM',
      'ACTION:DISPLAY',
      `DESCRIPTION:${escapeIcs(`Appointment Reminder: ${appt.title} with ${appt.doctorName}`)}`,
      `TRIGGER:-PT${minutesBefore}M`,
      'END:VALARM'
    );
  }

  lines.push('END:VEVENT', 'END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `appointment-${appt.appointmentDate}-${appt.id.slice(0, 6)}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return true;
}

export function useAppointmentReminderEngine(
  appointments: Appointment[],
  onReminderTriggered: (info: {
    appointment: Appointment;
    delivery: NotificationDeliveryCheck;
  }) => void
): void {
  const callbackRef = useRef(onReminderTriggered);
  callbackRef.current = onReminderTriggered;

  useEffect(() => {
    if (typeof window === 'undefined' || appointments.length === 0) return;

    const checkAndFireDue = async () => {
      const now = Date.now();
      for (const appt of appointments) {
        if (appt.status !== 'scheduled' || appt.reminderEnabled === false) continue;
        const triggerMs = getReminderTriggerMs(appt);
        const apptMs = getAppointmentTimestampMs(appt);
        if (triggerMs === null || apptMs === null) continue;

        // Trigger if we are past the reminder lead time and before 30m past the appointment
        if (now >= triggerMs && now <= apptMs + 30 * 60_000) {
          const storageKey = `swg_appt_reminded_${appt.id}_${triggerMs}`;
          if (window.localStorage.getItem(storageKey)) continue;
          window.localStorage.setItem(storageKey, new Date().toISOString());

          const mins = appt.reminderMinutesBefore ?? 30;
          const locationText = appt.clinicName ? ` at ${appt.clinicName}` : '';
          const delivery = await sendVerifiedBrowserNotification(
            `Appointment Reminder: ${appt.title}`,
            `${appt.doctorName}${locationText} · ${appt.appointmentDate} ${appt.appointmentTime} (${
              mins === 0 ? 'starting now' : `in ${mins} min`
            })`,
            `swg-appt-${appt.id}`
          );
          callbackRef.current({ appointment: appt, delivery });
        }
      }
    };

    const timerIds: number[] = [];
    const now = Date.now();

    for (const appt of appointments) {
      syncAppointmentToAndroidBridge(appt);
      if (appt.status !== 'scheduled' || appt.reminderEnabled === false) continue;
      const triggerMs = getReminderTriggerMs(appt);
      if (triggerMs !== null && triggerMs > now && triggerMs - now <= 24 * 60 * 60_000) {
        const id = window.setTimeout(() => {
          void checkAndFireDue();
        }, triggerMs - now + 250);
        timerIds.push(id);
      }
    }

    void checkAndFireDue();
    const intervalId = window.setInterval(() => {
      void checkAndFireDue();
    }, 30_000);

    return () => {
      for (const id of timerIds) window.clearTimeout(id);
      window.clearInterval(intervalId);
    };
  }, [appointments]);
}
