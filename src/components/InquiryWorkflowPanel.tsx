import { useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ListChecks,
  MailCheck,
  Trash2,
  Webhook,
  Workflow,
} from 'lucide-react';
import {
  buildWebhookPayload,
  cycleTaskStatus,
  type InquiryRecord,
  type TaskStatus,
} from '../utils/inquiryAutomation';

export interface WorkflowConfigStatus {
  recipient: string;
  emailProvider: 'resend' | 'smtp' | 'none';
  autoAckLive: boolean;
  webhookConfigured: boolean;
}

interface InquiryWorkflowPanelProps {
  inquiries: InquiryRecord[];
  config: WorkflowConfigStatus | null;
  onUpdateTaskStatus: (id: string, nextStatus: TaskStatus) => Promise<void>;
  onDeleteInquiry: (id: string) => Promise<void>;
}

const STATUS_STYLE: Record<TaskStatus, string> = {
  Pending: 'border-amber-400/40 bg-amber-500/10 text-amber-200 hover:border-amber-300/70',
  'In Progress': 'border-cyan-400/45 bg-cyan-500/10 text-cyan-200 hover:border-cyan-300/70',
  Completed: 'border-emerald-400/45 bg-emerald-500/10 text-emerald-200 hover:border-emerald-300/70',
};

export function InquiryWorkflowPanel({
  inquiries,
  config,
  onUpdateTaskStatus,
  onDeleteInquiry,
}: InquiryWorkflowPanelProps) {
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [copiedWebhookId, setCopiedWebhookId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'All' | TaskStatus>('All');

  const filtered =
    statusFilter === 'All'
      ? inquiries
      : inquiries.filter((item) => item.task.status === statusFilter);

  const pendingCount = inquiries.filter((item) => item.task.status === 'Pending').length;
  const activeCount = inquiries.filter((item) => item.task.status === 'In Progress').length;
  const completedCount = inquiries.filter((item) => item.task.status === 'Completed').length;

  const handleCopyWebhook = async (record: InquiryRecord) => {
    const payload = buildWebhookPayload(record);
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(payload);
      } else {
        const textarea = document.createElement('textarea');
        textarea.value = payload;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'absolute';
        textarea.style.left = '-9999px';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
      }
      setCopiedWebhookId(record.id);
      window.setTimeout(() => {
        setCopiedWebhookId((curr) => (curr === record.id ? null : curr));
      }, 2000);
    } catch {
      setCopiedWebhookId(record.id);
    }
  };

  const formatTimestamp = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('en-IN', {
        dateStyle: 'medium',
        timeStyle: 'short',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };

  return (
    <div
      id="automation-workflow"
      className="mt-12 glass-surface rounded-2xl p-6 sm:p-8 scroll-mt-24"
    >
      <div className="flex flex-col gap-4 border-b border-slate-800/80 pb-5 md:flex-row md:items-end md:justify-between">
        <div>
          <div className="flex items-center gap-2 font-mono text-xs text-cyan-400">
            <Workflow className="h-4 w-4" aria-hidden="true" />
            <span>Automated Inquiry &amp; Auto-Task Workflow</span>
          </div>
          <h3 className="mt-2 font-display text-xl sm:text-2xl font-bold text-slate-50">
            Auto-Categorization, Acknowledgment &amp; Follow-Up Queue
          </h3>
          <p className="mt-1.5 max-w-2xl text-sm text-slate-400">
            Every contact submission automatically runs keyword routing, prepares a sender
            acknowledgment email, and logs a prioritized follow-up task persisted on the server.
          </p>
        </div>

        <div className="font-mono text-xs text-slate-400 tabular-nums whitespace-nowrap">
          {pendingCount} Pending <span aria-hidden="true">·</span> {activeCount} In Progress{' '}
          <span aria-hidden="true">·</span> {completedCount} Completed
        </div>
      </div>

      {/* 3-Step Automation Pipeline Summary */}
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
            <ListChecks className="h-4 w-4" aria-hidden="true" />
            <span>1. Auto-Categorize &amp; Score</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            Detects Fintech, AI/ML, IoT, Cybersecurity, Hiring, and Urgent signals to assign
            category, priority, and response SLA (6h–48h).
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-emerald-300">
            <MailCheck className="h-4 w-4" aria-hidden="true" />
            <span>2. Auto-Acknowledge Sender</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            {config?.autoAckLive
              ? `Live email dispatch active via ${config.emailProvider.toUpperCase()} — sends instant confirmation to the sender and alert to ${config.recipient}.`
              : 'Drafts personalized sender acknowledgment immediately. Add Gmail SMTP or Resend keys in environment secrets to send automatically.'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-800/80 bg-slate-950/60 p-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-slate-100">
            <Webhook className="h-4 w-4 text-cyan-300" aria-hidden="true" />
            <span>3. Auto-Task &amp; Webhook Hook</span>
          </div>
          <p className="mt-2 text-xs leading-relaxed text-slate-400">
            {config?.webhookConfigured
              ? 'External INQUIRY_WEBHOOK_URL is configured — new inquiries trigger your Zapier, Make, n8n, or Slack automation automatically.'
              : 'Logs follow-up tasks below with due dates and checklists. Set INQUIRY_WEBHOOK_URL to connect Zapier, Make, n8n, or Google Calendar.'}
          </p>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label="Filter automated follow-up tasks"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/75 p-1 self-start"
        >
          {(['All', 'Pending', 'In Progress', 'Completed'] as const).map((status) => {
            const isActive = statusFilter === status;
            return (
              <button
                key={status}
                type="button"
                onClick={() => setStatusFilter(status)}
                aria-pressed={isActive}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                  isActive
                    ? 'bg-cyan-400 text-slate-950'
                    : 'text-slate-300 hover:bg-slate-800/70 hover:text-slate-100'
                }`}
              >
                {status}
              </button>
            );
          })}
        </div>

        <span className="font-mono text-xs text-slate-500 tabular-nums" data-testid="task-queue-count">
          {filtered.length} {filtered.length === 1 ? 'task' : 'tasks'} shown
        </span>
      </div>

      {/* Task Queue List */}
      {filtered.length === 0 ? (
        <div className="mt-5 rounded-xl border border-dashed border-slate-800 bg-slate-950/40 px-6 py-8 text-center">
          <Clock className="mx-auto h-6 w-6 text-slate-500" aria-hidden="true" />
          <p className="mt-2.5 text-sm font-medium text-slate-300">
            No {statusFilter === 'All' ? '' : `${statusFilter.toLowerCase()} `}follow-up tasks yet.
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Submit the contact form above to see auto-categorization, acknowledgment drafting, and
            task creation run live.
          </p>
        </div>
      ) : (
        <div className="mt-5 divide-y divide-slate-800/80 rounded-xl border border-slate-800/80 bg-slate-950/50">
          {filtered.map((record) => {
            const isExpanded = expandedId === record.id;
            const nextStatus = cycleTaskStatus(record.task.status);
            const isWebhookCopied = copiedWebhookId === record.id;

            return (
              <div key={record.id} className="p-4 sm:p-5" data-testid={`task-row-${record.id}`}>
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="font-mono text-xs text-slate-400 tabular-nums">
                      {record.automation.category} <span aria-hidden="true">·</span>{' '}
                      <span
                        className={
                          record.automation.priority === 'High'
                            ? 'text-amber-300'
                            : 'text-slate-300'
                        }
                      >
                        {record.automation.priority} Priority
                      </span>{' '}
                      <span aria-hidden="true">·</span> {record.task.slaLabel}{' '}
                      <span aria-hidden="true">·</span> {record.automation.tags.join(', ')}
                    </div>
                    <h4 className="mt-1 font-display text-base font-semibold text-slate-100 truncate">
                      {record.task.title}
                    </h4>
                    <p className="mt-0.5 text-xs text-slate-400">
                      {record.input.email} <span aria-hidden="true">·</span> Received{' '}
                      {formatTimestamp(record.receivedAt)} <span aria-hidden="true">·</span>{' '}
                      Auto-Ack: {record.autoAck.status === 'sent' ? 'Sent' : 'Draft ready'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onUpdateTaskStatus(record.id, nextStatus)}
                      aria-label={`Change task status for ${record.input.fullName} from ${record.task.status} to ${nextStatus}`}
                      className={`min-h-[36px] rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${STATUS_STYLE[record.task.status]}`}
                    >
                      {record.task.status}
                    </button>

                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : record.id)}
                      aria-expanded={isExpanded}
                      aria-label={`${isExpanded ? 'Hide' : 'View'} automation details for ${record.input.fullName}`}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-cyan-200 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                    >
                      <span>Details</span>
                      {isExpanded ? (
                        <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => onDeleteInquiry(record.id)}
                      aria-label={`Remove task for ${record.input.fullName}`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-800 bg-slate-900/80 text-slate-400 transition-colors hover:border-rose-400/50 hover:text-rose-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-800/80 pt-4 lg:grid-cols-2 animate-[fadeIn_200ms_cubic-bezier(0.16,1,0.3,1)]">
                    <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
                      <div className="font-mono text-xs font-medium text-cyan-300">
                        Follow-Up Task Checklist
                      </div>
                      <ul className="mt-2.5 space-y-2 text-xs text-slate-300">
                        {record.task.checklist.map((step) => (
                          <li key={step} className="flex items-start gap-2">
                            <span className="mt-0.5 text-emerald-400" aria-hidden="true">
                              •
                            </span>
                            <span>{step}</span>
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        onClick={() => handleCopyWebhook(record)}
                        className="mt-4 inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-400/50 hover:text-cyan-200"
                      >
                        {isWebhookCopied ? (
                          <>
                            <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                            <span>Copied Webhook JSON</span>
                          </>
                        ) : (
                          <>
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>Copy Webhook JSON</span>
                          </>
                        )}
                      </button>
                    </div>

                    <div className="rounded-xl border border-slate-800/80 bg-slate-900/50 p-4">
                      <div className="font-mono text-xs font-medium text-emerald-300">
                        Auto-Acknowledgment Preview ({record.autoAck.status === 'sent' ? 'Sent' : 'Ready'})
                      </div>
                      <p className="mt-1.5 font-mono text-xs text-slate-400">
                        To: {record.autoAck.to}
                      </p>
                      <p className="mt-1 text-xs font-semibold text-slate-200">
                        Subject: {record.autoAck.subject}
                      </p>
                      <pre className="mt-2.5 max-h-40 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-300">
                        {record.autoAck.body}
                      </pre>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
