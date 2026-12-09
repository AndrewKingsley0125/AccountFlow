import nodemailer, { type Transporter } from 'nodemailer';
import { config } from '../config';

let transporter: Transporter | null = null;
if (config.SMTP_HOST) {
  transporter = nodemailer.createTransport({
    host: config.SMTP_HOST,
    port: config.SMTP_PORT ?? 587,
    secure: config.SMTP_SECURE === 'true',
    auth: config.SMTP_USER ? { user: config.SMTP_USER, pass: config.SMTP_PASS } : undefined,
  });
}

export interface MailInput {
  to: string;
  subject: string;
  text: string;
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function wrapHtml(text: string) {
  const body = escapeHtml(text).replace(/\n/g, '<br/>');
  return `<div style="font-family:Inter,Arial,sans-serif;max-width:520px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
  <div style="font-weight:700;font-size:18px;color:#132451;margin-bottom:16px">AccountFlow</div>
  <div style="color:#1f2937;font-size:14px;line-height:1.6">${body}</div>
</div>`;
}

/** Send an email. Without SMTP configuration the message is logged to the console. Never throws. */
export async function sendMail({ to, subject, text }: MailInput): Promise<void> {
  if (!transporter) {
    console.log(`\n📧 [mail:console] To: ${to}\n   Subject: ${subject}\n   ${text.replace(/\n/g, '\n   ')}\n`);
    return;
  }
  try {
    await transporter.sendMail({ from: config.MAIL_FROM, to, subject, text, html: wrapHtml(text) });
  } catch (err) {
    console.error('Failed to send email', err);
  }
}
