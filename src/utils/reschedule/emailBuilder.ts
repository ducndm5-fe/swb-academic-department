import {
  formatDateEnglish,
  getSlotTimeRange,
  normalizeIdentifier,
} from './dateUtils';

export const MAILTO_SAFE_LENGTH_LIMIT = 1900;

export interface AnnouncementEmailInput {
  courseCode: string;
  courseName: string;
  className: string;
  oldDate: string;
  oldSlotIds: number[];
  oldRoom: string;
  oldLecturer: string;
  newDate: string;
  newSlotIds: number[];
  newRoom: string;
  newLecturer: string;
  reason?: string;
  signerName?: string;
  recipientEmails?: string[];
}

export interface AnnouncementEmailOutput {
  subject: string;
  body: string;
  htmlTableBody: string;
  htmlBulletBody: string;
  courseDisplay: string;
  canExport: boolean;
  blockReasons: string[];
  oldDateFormatted: string;
  oldTimeFormatted: string;
  oldRoomFormatted: string;
  oldLecturerFormatted: string;
  newDateFormatted: string;
  newTimeFormatted: string;
  newRoomFormatted: string;
  newLecturerFormatted: string;
  mailtoUrl: string;
  mailtoLength: number;
  mailtoExceedsLimit: boolean;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function buildAnnouncementEmail(
  input: AnnouncementEmailInput
): AnnouncementEmailOutput {
  const courseCode = input.courseCode.trim() || 'To be confirmed';
  const courseName = input.courseName.trim() || 'To be confirmed';
  const className = input.className.trim() || 'To be confirmed';

  const oldDateFormatted = formatDateEnglish(input.oldDate);
  const oldTimeFormatted =
    input.oldSlotIds.length > 0 ? getSlotTimeRange(input.oldSlotIds) : 'To be confirmed';
  const oldRoomFormatted = input.oldRoom.trim() || 'To be confirmed';
  const oldLecturerFormatted = input.oldLecturer.trim() || 'To be confirmed';

  const hasValidNewSlot = input.newSlotIds.length > 0;
  const hasValidNewDate = formatDateEnglish(input.newDate) !== 'To be confirmed';
  const hasValidNewRoom = input.newRoom.trim().length > 0;

  const newDateFormatted = formatDateEnglish(input.newDate);
  const newTimeFormatted = hasValidNewSlot
    ? getSlotTimeRange(input.newSlotIds)
    : 'To be confirmed';
  const newRoomFormatted = hasValidNewRoom ? input.newRoom.trim() : 'To be confirmed';

  const trimmedOldLec = input.oldLecturer.trim();
  const trimmedNewLec = input.newLecturer.trim();
  let newLecturerFormatted = 'Unchanged';
  if (trimmedNewLec) {
    if (
      !trimmedOldLec ||
      normalizeIdentifier(trimmedNewLec) !== normalizeIdentifier(trimmedOldLec)
    ) {
      newLecturerFormatted = trimmedNewLec;
    } else {
      newLecturerFormatted = 'Unchanged';
    }
  } else if (!trimmedOldLec) {
    newLecturerFormatted = 'To be confirmed';
  }

  const blockReasons: string[] = [];
  if (!input.className.trim() || !input.courseCode.trim()) {
    blockReasons.push('Chưa chọn lớp / môn học áp dụng.');
  }
  if (!hasValidNewDate) {
    blockReasons.push('Ngày học mới chưa được xác định (To be confirmed).');
  }
  if (!hasValidNewSlot) {
    blockReasons.push('Slot học mới chưa được chốt (To be confirmed).');
  }
  if (!hasValidNewRoom) {
    blockReasons.push('Phòng học mới chưa được chốt (To be confirmed).');
  }

  const courseDisplay =
    courseCode !== 'To be confirmed' && courseName !== 'To be confirmed'
      ? `${courseCode} – ${courseName}`
      : courseCode !== 'To be confirmed'
      ? courseCode
      : courseName;

  const canExport = blockReasons.length === 0;
  const subject = `[${className}] - Reschedule Announcement - ${newDateFormatted}`;

  const cleanReason = (input.reason ?? '').trim();
  const signer = (input.signerName ?? '').trim();

  const introLine = `The Academic Department would like to inform you of an adjustment to the class schedule for ${courseDisplay}. Please refer to the previous and updated schedules below for your information.`;
  const closingLine1 =
    'Students are kindly requested to review the updated schedule carefully and ensure that they follow the revised class arrangements. Please make the necessary arrangements in advance and attend the class at the designated time and location.';
  const closingLine2 =
    'Should you require any further clarification regarding this schedule update, please contact the Academic Department for assistance.';

  const lines: string[] = [
    'Dear students,',
    '',
    introLine,
    '',
    `Course: ${courseDisplay}`,
    `Class: ${className}`,
    '',
    'Previous Schedule:',
    `• Date: ${oldDateFormatted}`,
    `• Time: ${oldTimeFormatted}`,
    `• Room: ${oldRoomFormatted}`,
    '',
    'Updated Schedule:',
    `• Date: ${newDateFormatted}`,
    `• Time: ${newTimeFormatted}`,
    `• Room: ${newRoomFormatted}`,
  ];

  if (cleanReason) {
    lines.push('', `Reason: ${cleanReason}`);
  }

  lines.push('', closingLine1, '', closingLine2, '', 'Best regards,');

  if (signer) {
    lines.push(signer);
  }

  const body = lines.join('\n');

  const baseFontStyle =
    'font-family: Arial, Helvetica, sans-serif; font-size: 14px; line-height: 1.6; color: #182230;';
  const blankLine = `<div>&nbsp;</div>`;
  const htmlHeader = [
    `<div style="${baseFontStyle}">`,
    `<div>Dear students,</div>`,
    blankLine,
    `<div>${escapeHtml(introLine)}</div>`,
    blankLine,
    `<div><strong>Course:</strong> ${escapeHtml(courseDisplay)}<br/><strong>Class:</strong> ${escapeHtml(className)}</div>`,
    blankLine,
  ];

  const htmlFooter = [
    ...(cleanReason
      ? [`<div><strong>Reason:</strong> ${escapeHtml(cleanReason)}</div>`, blankLine]
      : []),
    `<div>${escapeHtml(closingLine1)}</div>`,
    blankLine,
    `<div>${escapeHtml(closingLine2)}</div>`,
    blankLine,
    `<div>Best regards,${signer ? `<br/>${escapeHtml(signer)}` : ''}</div>`,
    `</div>`,
  ];

  const cellStyle =
    'border: 1px solid #d5dbe6; padding: 8px 12px; text-align: left; vertical-align: top;';
  const thStyle =
    'border: 1px solid #d5dbe6; padding: 8px 12px; text-align: left; background-color: #f1f4f8; color: #002D72; font-weight: 700;';

  const htmlTableSection = [
    `<table style="border-collapse: collapse; width: 100%; max-width: 640px; margin: 0; font-size: 14px;">`,
    `<thead><tr>`,
    `<th style="${thStyle} width: 110px;">Details</th>`,
    `<th style="${thStyle}">Previous Schedule</th>`,
    `<th style="${thStyle}">Updated Schedule</th>`,
    `</tr></thead>`,
    `<tbody>`,
    `<tr><td style="${cellStyle} font-weight: 600;">Date</td><td style="${cellStyle}">${escapeHtml(oldDateFormatted)}</td><td style="${cellStyle} font-weight: 600; color: #002D72;">${escapeHtml(newDateFormatted)}</td></tr>`,
    `<tr><td style="${cellStyle} font-weight: 600;">Time</td><td style="${cellStyle}">${escapeHtml(oldTimeFormatted)}</td><td style="${cellStyle} font-weight: 600; color: #002D72;">${escapeHtml(newTimeFormatted)}</td></tr>`,
    `<tr><td style="${cellStyle} font-weight: 600;">Room</td><td style="${cellStyle}">${escapeHtml(oldRoomFormatted)}</td><td style="${cellStyle} font-weight: 600; color: #002D72;">${escapeHtml(newRoomFormatted)}</td></tr>`,
    `</tbody></table>`,
    blankLine,
  ];

  const htmlBulletSection = [
    `<div><strong>Previous Schedule:</strong></div>`,
    `<ul style="margin: 0; padding-left: 22px;">`,
    `<li><strong>Date:</strong> ${escapeHtml(oldDateFormatted)}</li>`,
    `<li><strong>Time:</strong> ${escapeHtml(oldTimeFormatted)}</li>`,
    `<li><strong>Room:</strong> ${escapeHtml(oldRoomFormatted)}</li>`,
    `</ul>`,
    blankLine,
    `<div><strong>Updated Schedule:</strong></div>`,
    `<ul style="margin: 0; padding-left: 22px;">`,
    `<li><strong>Date:</strong> ${escapeHtml(newDateFormatted)}</li>`,
    `<li><strong>Time:</strong> ${escapeHtml(newTimeFormatted)}</li>`,
    `<li><strong>Room:</strong> ${escapeHtml(newRoomFormatted)}</li>`,
    `</ul>`,
    blankLine,
  ];

  const htmlTableBody = [...htmlHeader, ...htmlTableSection, ...htmlFooter].join('');
  const htmlBulletBody = [...htmlHeader, ...htmlBulletSection, ...htmlFooter].join('');

  const toList = (input.recipientEmails ?? []).filter((e) => e.trim().length > 0).join(',');
  const mailtoUrl = `mailto:${encodeURIComponent(toList)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const mailtoLength = mailtoUrl.length;
  const mailtoExceedsLimit = mailtoLength > MAILTO_SAFE_LENGTH_LIMIT;

  return {
    subject,
    body,
    htmlTableBody,
    htmlBulletBody,
    courseDisplay,
    canExport,
    blockReasons,
    oldDateFormatted,
    oldTimeFormatted,
    oldRoomFormatted,
    oldLecturerFormatted,
    newDateFormatted,
    newTimeFormatted,
    newRoomFormatted,
    newLecturerFormatted,
    mailtoUrl,
    mailtoLength,
    mailtoExceedsLimit,
  };
}
