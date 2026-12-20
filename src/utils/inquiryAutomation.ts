import type { ContactFormInput, InquiryType } from './portfolioLogic';

export type TaskPriority = 'High' | 'Normal' | 'Standard';
export type TaskStatus = 'Pending' | 'In Progress' | 'Completed';

export interface AutomationRuleSummary {
  id: string;
  label: string;
  category: string;
  priority: TaskPriority;
  slaHours: number;
  tags: string[];
  recommendedAction: string;
}

export interface AutoAckEmail {
  to: string;
  subject: string;
  body: string;
  status: 'sent' | 'queued_preview';
}

export interface FollowUpTask {
  id: string;
  title: string;
  category: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueAt: string;
  slaLabel: string;
  tags: string[];
  recommendedAction: string;
  checklist: string[];
}

export interface InquiryRecord {
  id: string;
  receivedAt: string;
  input: ContactFormInput;
  deliveredVia: 'resend' | 'smtp' | 'client_dispatch';
  automation: AutomationRuleSummary;
  autoAck: AutoAckEmail;
  task: FollowUpTask;
}

const KEYWORD_GROUPS: Array<{
  tag: string;
  keywords: string[];
  category?: string;
  priorityBoost?: boolean;
}> = [
  {
    tag: 'Fintech',
    keywords: ['swiftpay', 'payment', 'gateway', 'fintech', 'checkout', 'upi', 'webhook', 'settlement', 'merchant'],
    category: 'Fintech & Payments',
    priorityBoost: true,
  },
  {
    tag: 'AI / ML',
    keywords: ['ai', 'ml', 'machine learning', 'deep learning', 'llm', 'cnn', 'lstm', 'python', 'model', 'vision', 'nlp'],
    category: 'AI & ML Engineering',
  },
  {
    tag: 'IoT',
    keywords: ['iot', 'sensor', 'arduino', 'esp32', 'raspberry', 'embedded', 'telemetry', 'hardware', 'mqtt'],
    category: 'IoT & Embedded Systems',
  },
  {
    tag: 'Cybersecurity',
    keywords: ['cyber', 'security', 'phishing', 'fraud', 'triage', 'vulnerability', 'audit', 'pentest', 'scam'],
    category: 'Cybersecurity & Defense',
    priorityBoost: true,
  },
  {
    tag: 'Hiring',
    keywords: ['intern', 'internship', 'role', 'hiring', 'resume', 'interview', 'full-time', 'position', 'emtrex'],
    priorityBoost: true,
  },
  {
    tag: 'Urgent',
    keywords: ['urgent', 'asap', 'immediately', 'today', 'deadline', 'critical', 'this week'],
    priorityBoost: true,
  },
];

const INQUIRY_DEFAULTS: Record<
  InquiryType,
  { category: string; priority: TaskPriority; slaHours: number; recommendedAction: string }
> = {
  'Fintech Collaboration': {
    category: 'Fintech & Payments',
    priority: 'High',
    slaHours: 12,
    recommendedAction: 'Review API / partnership scope and propose a discovery call.',
  },
  Internship: {
    category: 'Career & Hiring',
    priority: 'High',
    slaHours: 24,
    recommendedAction: 'Send latest resume, portfolio links, and interview availability.',
  },
  'Freelance Project': {
    category: 'Client Delivery',
    priority: 'Normal',
    slaHours: 24,
    recommendedAction: 'Draft project scope breakdown, milestone timeline, and estimate.',
  },
  Other: {
    category: 'General Inquiry',
    priority: 'Standard',
    slaHours: 48,
    recommendedAction: 'Read message context and reply with next steps or referral.',
  },
};

export function classifyInquiry(input: ContactFormInput): AutomationRuleSummary {
  const haystack = `${input.inquiryType} ${input.projectDetails}`.toLowerCase();
  const base = INQUIRY_DEFAULTS[input.inquiryType] ?? INQUIRY_DEFAULTS.Other;

  const matchedTags = new Set<string>();
  let detectedCategory = base.category;
  let priority: TaskPriority = base.priority;
  let slaHours = base.slaHours;

  for (const group of KEYWORD_GROUPS) {
    if (group.keywords.some((kw) => haystack.includes(kw))) {
      matchedTags.add(group.tag);
      if (group.category && input.inquiryType === 'Other') {
        detectedCategory = group.category;
      }
      if (group.priorityBoost && priority !== 'High') {
        priority = 'High';
      }
    }
  }

  if (matchedTags.has('Urgent')) {
    priority = 'High';
    slaHours = Math.min(slaHours, 6);
  }

  if (matchedTags.size === 0) {
    matchedTags.add(input.inquiryType);
  }

  return {
    id: `rule_${detectedCategory.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`,
    label: `${detectedCategory} Auto-Route`,
    category: detectedCategory,
    priority,
    slaHours,
    tags: Array.from(matchedTags),
    recommendedAction: base.recommendedAction,
  };
}

export function buildAutoAckEmail(
  input: ContactFormInput,
  automation: AutomationRuleSummary,
  options?: { sent?: boolean; recipientEmail?: string }
): AutoAckEmail {
  const firstName = input.fullName.trim().split(/\s+/)[0] || 'there';
  const contactEmail = options?.recipientEmail || 'rohitjangra2782@gmail.com';
  const slaText = automation.slaHours <= 12 ? `within ${automation.slaHours} hours` : `within ${Math.round(automation.slaHours / 24)} business day${automation.slaHours >= 48 ? 's' : ''}`;

  return {
    to: input.email.trim(),
    subject: `Received: ${input.inquiryType} inquiry — Rohit Jangra`,
    body: [
      `Hi ${firstName},`,
      '',
      `Thanks for reaching out via my developer portfolio! Your message has been automatically logged and categorized under "${automation.category}" (Priority: ${automation.priority}).`,
      '',
      `Next steps:`,
      `• I will review your details and follow up ${slaText}.`,
      `• For urgent matters, reply directly or reach me at ${contactEmail}.`,
      '',
      `Summary received:`,
      `"${input.projectDetails.trim()}"`,
      '',
      `Best regards,`,
      `Rohit Jangra`,
      `Full-Stack AI & Fintech Developer`,
    ].join('\n'),
    status: options?.sent ? 'sent' : 'queued_preview',
  };
}

export function createFollowUpTask(
  inquiryId: string,
  input: ContactFormInput,
  automation: AutomationRuleSummary,
  nowMs = Date.now()
): FollowUpTask {
  const dueDate = new Date(nowMs + automation.slaHours * 60 * 60 * 1000);
  const slaLabel =
    automation.slaHours < 24
      ? `Due in ${automation.slaHours}h`
      : `Due in ${Math.round(automation.slaHours / 24)}d`;

  const checklist = [
    `Review inquiry from ${input.fullName.trim()} (${input.email.trim()})`,
    automation.recommendedAction,
    `Log final outcome and archive thread`,
  ];

  return {
    id: `task_${inquiryId.replace(/^inq_/, '')}`,
    title: `Reply to ${input.fullName.trim()} — ${automation.category}`,
    category: automation.category,
    priority: automation.priority,
    status: 'Pending',
    dueAt: dueDate.toISOString(),
    slaLabel,
    tags: automation.tags,
    recommendedAction: automation.recommendedAction,
    checklist,
  };
}

export function buildInquiryRecord(
  input: ContactFormInput,
  options?: {
    id?: string;
    nowMs?: number;
    deliveredVia?: 'resend' | 'smtp' | 'client_dispatch';
    autoAckSent?: boolean;
    recipientEmail?: string;
  }
): InquiryRecord {
  const nowMs = options?.nowMs ?? Date.now();
  const id = options?.id ?? `inq_${nowMs}`;
  const automation = classifyInquiry(input);
  const autoAck = buildAutoAckEmail(input, automation, {
    sent: options?.autoAckSent,
    recipientEmail: options?.recipientEmail,
  });
  const task = createFollowUpTask(id, input, automation, nowMs);

  return {
    id,
    receivedAt: new Date(nowMs).toISOString(),
    input: {
      fullName: input.fullName.trim(),
      email: input.email.trim(),
      inquiryType: input.inquiryType,
      projectDetails: input.projectDetails.trim(),
    },
    deliveredVia: options?.deliveredVia ?? 'client_dispatch',
    automation,
    autoAck,
    task,
  };
}

export function cycleTaskStatus(status: TaskStatus): TaskStatus {
  if (status === 'Pending') return 'In Progress';
  if (status === 'In Progress') return 'Completed';
  return 'Pending';
}

export function buildWebhookPayload(record: InquiryRecord): string {
  return JSON.stringify(
    {
      event: 'portfolio.inquiry.created',
      inquiry_id: record.id,
      received_at: record.receivedAt,
      sender: {
        name: record.input.fullName,
        email: record.input.email,
      },
      inquiry_type: record.input.inquiryType,
      classification: {
        category: record.automation.category,
        priority: record.automation.priority,
        sla_hours: record.automation.slaHours,
        tags: record.automation.tags,
      },
      follow_up_task: {
        id: record.task.id,
        title: record.task.title,
        due_at: record.task.dueAt,
        status: record.task.status,
      },
      details: record.input.projectDetails,
    },
    null,
    2
  );
}
