import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import nodemailer from 'nodemailer';
import {
  buildGmailComposeHref,
  buildMailtoHref,
  formatInquiryPlainText,
  validateContactForm,
  type ContactFormInput,
} from './src/utils/portfolioLogic.ts';
import {
  buildInquiryRecord,
  buildWebhookPayload,
  type InquiryRecord,
  type TaskStatus,
} from './src/utils/inquiryAutomation.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const RECIPIENT_EMAIL = process.env.CONTACT_RECIPIENT_EMAIL || 'rohitjangra2782@gmail.com';
const DATA_DIR = path.resolve(__dirname, '.data');
const DATA_FILE = path.join(DATA_DIR, 'inquiries.json');
const VALID_TASK_STATUSES: TaskStatus[] = ['Pending', 'In Progress', 'Completed'];

function loadStoredInquiries(): InquiryRecord[] {
  try {
    if (!fs.existsSync(DATA_FILE)) return [];
    const raw = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as InquiryRecord[]) : [];
  } catch {
    return [];
  }
}

function saveStoredInquiries(records: InquiryRecord[]): void {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(records, null, 2), 'utf-8');
  } catch {
    // Non-fatal fallback if filesystem is read-only
  }
}

const recentInquiries: InquiryRecord[] = loadStoredInquiries();

function getWorkflowConfigStatus() {
  const hasResend = Boolean(process.env.RESEND_API_KEY?.trim());
  const hasSmtp = Boolean(
    (process.env.GMAIL_USER?.trim() || process.env.SMTP_USER?.trim()) &&
      (process.env.GMAIL_APP_PASSWORD?.trim() || process.env.SMTP_PASS?.trim())
  );
  const hasWebhook = Boolean(process.env.INQUIRY_WEBHOOK_URL?.trim());

  return {
    recipient: RECIPIENT_EMAIL,
    emailProvider: hasResend ? 'resend' : hasSmtp ? 'smtp' : 'none',
    autoAckLive: hasResend || hasSmtp,
    webhookConfigured: hasWebhook,
  };
}

async function dispatchEmailViaConfiguredProvider(
  record: InquiryRecord
): Promise<{ deliveredVia: 'resend' | 'smtp' | 'client_dispatch'; autoAckSent: boolean }> {
  const { input, automation, autoAck, task } = record;
  const subject = `[${automation.priority} · ${automation.category}] ${input.inquiryType} from ${input.fullName}`;
  const textBody = [
    formatInquiryPlainText(input),
    '',
    '--- Automated Workflow Summary ---',
    `Category: ${automation.category}`,
    `Priority: ${automation.priority}`,
    `SLA Target: ${task.slaLabel}`,
    `Tags: ${automation.tags.join(', ')}`,
    `Follow-Up Task: ${task.title}`,
    `Recommended Action: ${task.recommendedAction}`,
  ].join('\n');

  // 1. Resend API if configured
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    const fromEmail = process.env.RESEND_FROM_EMAIL || 'Portfolio Contact <onboarding@resend.dev>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [RECIPIENT_EMAIL],
        reply_to: input.email,
        subject,
        text: textBody,
      }),
    });

    if (res.ok) {
      let autoAckSent = false;
      try {
        const ackRes = await fetch('https://api.resend.com/emails', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${resendKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            from: fromEmail,
            to: [autoAck.to],
            reply_to: RECIPIENT_EMAIL,
            subject: autoAck.subject,
            text: autoAck.body,
          }),
        });
        autoAckSent = ackRes.ok;
      } catch {
        autoAckSent = false;
      }
      return { deliveredVia: 'resend', autoAckSent };
    }
  }

  // 2. Gmail / SMTP if configured
  const smtpUser = process.env.GMAIL_USER?.trim() || process.env.SMTP_USER?.trim();
  const smtpPass = process.env.GMAIL_APP_PASSWORD?.trim() || process.env.SMTP_PASS?.trim();
  if (smtpUser && smtpPass) {
    const transporter = nodemailer.createTransport({
      host: process.env.SMTP_HOST || 'smtp.gmail.com',
      port: Number(process.env.SMTP_PORT || 465),
      secure: Number(process.env.SMTP_PORT || 465) === 465,
      auth: {
        user: smtpUser,
        pass: smtpPass,
      },
    });

    await transporter.sendMail({
      from: `"${input.fullName} (Portfolio)" <${smtpUser}>`,
      to: RECIPIENT_EMAIL,
      replyTo: input.email,
      subject,
      text: textBody,
    });

    let autoAckSent = false;
    try {
      await transporter.sendMail({
        from: `"Rohit Jangra" <${smtpUser}>`,
        to: autoAck.to,
        replyTo: RECIPIENT_EMAIL,
        subject: autoAck.subject,
        text: autoAck.body,
      });
      autoAckSent = true;
    } catch {
      autoAckSent = false;
    }

    return { deliveredVia: 'smtp', autoAckSent };
  }

  return { deliveredVia: 'client_dispatch', autoAckSent: false };
}

async function triggerInquiryWebhook(record: InquiryRecord): Promise<boolean> {
  const webhookUrl = process.env.INQUIRY_WEBHOOK_URL?.trim();
  if (!webhookUrl) return false;
  try {
    const parsed = new URL(webhookUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(parsed.toString(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: buildWebhookPayload(record),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return res.ok;
  } catch {
    return false;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '100kb' }));

  app.get('/api/inquiries', (_req, res) => {
    res.json({
      ok: true,
      config: getWorkflowConfigStatus(),
      inquiries: recentInquiries,
    });
  });

  app.post('/api/contact', async (req, res) => {
    const body = req.body as Partial<ContactFormInput> | undefined;
    const input: ContactFormInput = {
      fullName: String(body?.fullName ?? ''),
      email: String(body?.email ?? ''),
      inquiryType: (body?.inquiryType ?? 'Internship') as ContactFormInput['inquiryType'],
      projectDetails: String(body?.projectDetails ?? ''),
    };

    const validation = validateContactForm(input);
    if (!validation.isValid) {
      res.status(400).json({
        ok: false,
        errors: validation.errors,
      });
      return;
    }

    const record = buildInquiryRecord(input, {
      recipientEmail: RECIPIENT_EMAIL,
    });

    try {
      const dispatch = await dispatchEmailViaConfiguredProvider(record);
      record.deliveredVia = dispatch.deliveredVia;
      record.autoAck.status = dispatch.autoAckSent ? 'sent' : 'queued_preview';
    } catch {
      record.deliveredVia = 'client_dispatch';
      record.autoAck.status = 'queued_preview';
    }

    const webhookTriggered = await triggerInquiryWebhook(record);

    recentInquiries.unshift(record);
    if (recentInquiries.length > 50) {
      recentInquiries.length = 50;
    }
    saveStoredInquiries(recentInquiries);

    res.json({
      ok: true,
      id: record.id,
      receivedAt: record.receivedAt,
      recipient: RECIPIENT_EMAIL,
      deliveredVia: record.deliveredVia,
      webhookTriggered,
      mailtoHref: buildMailtoHref(input, RECIPIENT_EMAIL),
      gmailHref: buildGmailComposeHref(input, RECIPIENT_EMAIL),
      formattedText: formatInquiryPlainText(input),
      record,
    });
  });

  app.patch('/api/inquiries/:id/task', (req, res) => {
    const id = String(req.params.id ?? '');
    const nextStatus = String(req.body?.status ?? '') as TaskStatus;
    if (!VALID_TASK_STATUSES.includes(nextStatus)) {
      res.status(400).json({ ok: false, error: 'Invalid task status.' });
      return;
    }

    const target = recentInquiries.find((item) => item.id === id);
    if (!target) {
      res.status(404).json({ ok: false, error: 'Inquiry not found.' });
      return;
    }

    target.task.status = nextStatus;
    saveStoredInquiries(recentInquiries);
    res.json({ ok: true, record: target });
  });

  app.delete('/api/inquiries/:id', (req, res) => {
    const id = String(req.params.id ?? '');
    const index = recentInquiries.findIndex((item) => item.id === id);
    if (index === -1) {
      res.status(404).json({ ok: false, error: 'Inquiry not found.' });
      return;
    }

    recentInquiries.splice(index, 1);
    saveStoredInquiries(recentInquiries);
    res.json({ ok: true, id });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Portfolio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
