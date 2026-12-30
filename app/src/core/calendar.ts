import { Capacitor, registerPlugin } from '@capacitor/core';
import type { SkyEvent } from './events';
import { nativeShareFile } from './native';

const utc = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const escapeText = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');

// RFC 5545 limits physical lines to 75 octets, including the continuation space.
function fold(line: string) {
  const encoder = new TextEncoder();
  let length = 0, text = '';
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (length + bytes > 75) { text += '\r\n '; length = 1; }
    text += char; length += bytes;
  }
  return text;
}

/** The apps' own way into the phone's calendar (CalendarPlugin.swift, CalendarPlugin.java). */
const calendar = registerPlugin<{ add(e: { title: string; notes: string; start: number; end: number }): Promise<{ shown: boolean }> }>('Calendar');

/** In the apps, opens a new event in the phone's calendar, filled in. On the web, or if that fails, gives the event as a file. */
export async function exportEvent(e: SkyEvent) {
  if (Capacitor.isPluginAvailable('Calendar')) {
    const start = e.at.getTime(), r = await calendar.add({ title: e.title, notes: e.detail, start, end: start + 3600e3 }).catch(() => null);
    if (r?.shown) return;
  }
  const at = utc(e.at);
  const file = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Starloom//Sky events//EN',
    'BEGIN:VEVENT', `UID:${e.kind}-${at}@starloom`, 'DTSTAMP:' + utc(new Date()), 'DTSTART:' + at,
    'SUMMARY:' + escapeText(e.title), 'DESCRIPTION:' + escapeText(e.detail),
    'END:VEVENT', 'END:VCALENDAR', ''].map(fold).join('\r\n');
  const blob = new Blob([file], { type: 'text/calendar;charset=utf-8' }), name = `Starloom-${at}.ics`;
  if (await nativeShareFile(blob, name)) return;
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
