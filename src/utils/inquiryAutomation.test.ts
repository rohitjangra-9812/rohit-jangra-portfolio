import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAutoAckEmail,
  buildInquiryRecord,
  buildWebhookPayload,
  classifyInquiry,
  createFollowUpTask,
  cycleTaskStatus,
} from './inquiryAutomation';

test('classifyInquiry detects fintech & urgent keywords and escalates priority and SLA', () => {
  const result = classifyInquiry({
    fullName: 'Meera Iyer',
    email: 'meera@paylabs.io',
    inquiryType: 'Other',
    projectDetails: 'Urgent help needed with SwiftPay webhook checkout integration.',
  });

  assert.equal(result.priority, 'High');
  assert.equal(result.slaHours, 6);
  assert.ok(result.tags.includes('Fintech'));
  assert.ok(result.tags.includes('Urgent'));
});

test('classifyInquiry detects IoT keywords for general inquiries', () => {
  const result = classifyInquiry({
    fullName: 'Dev Patel',
    email: 'dev@sensors.in',
    inquiryType: 'Other',
    projectDetails: 'Looking to collaborate on an ESP32 IoT sensor telemetry prototype.',
  });

  assert.equal(result.category, 'IoT & Embedded Systems');
  assert.ok(result.tags.includes('IoT'));
  assert.equal(result.priority, 'Standard');
});

test('buildAutoAckEmail crafts personalized confirmation message', () => {
  const input = {
    fullName: 'Ananya Rao',
    email: 'ananya@example.com',
    inquiryType: 'Internship' as const,
    projectDetails: 'Interested in interviewing you for an AI Engineer intern role.',
  };
  const automation = classifyInquiry(input);
  const ack = buildAutoAckEmail(input, automation, { sent: false });

  assert.equal(ack.to, 'ananya@example.com');
  assert.equal(ack.status, 'queued_preview');
  assert.ok(ack.body.includes('Hi Ananya,'));
  assert.ok(ack.body.includes('Career & Hiring'));
});

test('createFollowUpTask sets deterministic dueAt and checklist', () => {
  const nowMs = Date.UTC(2026, 11, 19, 10, 0, 0);
  const input = {
    fullName: 'Rohan Das',
    email: 'rohan@startup.in',
    inquiryType: 'Freelance Project' as const,
    projectDetails: 'Need a React dashboard with automated reporting.',
  };
  const automation = classifyInquiry(input);
  const task = createFollowUpTask('inq_12345', input, automation, nowMs);

  assert.equal(task.id, 'task_12345');
  assert.equal(task.status, 'Pending');
  assert.equal(task.slaLabel, 'Due in 1d');
  assert.equal(task.dueAt, new Date(nowMs + 24 * 60 * 60 * 1000).toISOString());
  assert.equal(task.checklist.length, 3);
});

test('buildInquiryRecord and cycleTaskStatus work end-to-end', () => {
  const record = buildInquiryRecord(
    {
      fullName: 'Sonia Verma',
      email: 'sonia@emtrex.com',
      inquiryType: 'Fintech Collaboration',
      projectDetails: 'Discussing payment fraud detection workflows.',
    },
    { nowMs: Date.UTC(2026, 11, 19, 12, 0, 0), id: 'inq_99' }
  );

  assert.equal(record.id, 'inq_99');
  assert.equal(record.task.status, 'Pending');
  assert.equal(cycleTaskStatus(record.task.status), 'In Progress');
  assert.equal(cycleTaskStatus('In Progress'), 'Completed');
  assert.equal(cycleTaskStatus('Completed'), 'Pending');

  const payload = JSON.parse(buildWebhookPayload(record));
  assert.equal(payload.event, 'portfolio.inquiry.created');
  assert.equal(payload.classification.priority, 'High');
});
