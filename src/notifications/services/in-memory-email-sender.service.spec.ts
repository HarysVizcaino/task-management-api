import { AssignmentEmailInput } from './email-sender.interface';
import { InMemoryEmailSender } from './in-memory-email-sender.service';

describe('InMemoryEmailSender', () => {
  let sender: InMemoryEmailSender;

  const input: AssignmentEmailInput = {
    to: 'worker@example.com',
    assigneeName: 'Worker',
    taskId: 'task-1',
    taskTitle: 'Do the thing',
    assignedByName: 'Manager',
  };

  beforeEach(() => {
    sender = new InMemoryEmailSender();
  });

  it('records the input and returns a messageId', async () => {
    const result = await sender.sendAssignmentEmail(input);

    expect(result.messageId).toBe('in-memory-1');
    expect(sender.sent).toEqual([input]);
  });

  it('returns deterministic message ids per send', async () => {
    const first = await sender.sendAssignmentEmail(input);
    const second = await sender.sendAssignmentEmail(input);

    expect(first.messageId).toBe('in-memory-1');
    expect(second.messageId).toBe('in-memory-2');
    expect(sender.sent).toHaveLength(2);
  });

  it('throws and does not record when failNext is set', async () => {
    sender.failNext = true;

    await expect(sender.sendAssignmentEmail(input)).rejects.toThrow(
      'Simulated SMTP failure',
    );
    expect(sender.sent).toHaveLength(0);
  });

  it('only fails the next send after failNext is set', async () => {
    sender.failNext = true;

    await expect(sender.sendAssignmentEmail(input)).rejects.toThrow();
    const result = await sender.sendAssignmentEmail(input);

    expect(result.messageId).toBe('in-memory-1');
    expect(sender.sent).toHaveLength(1);
  });

  it('always verifies as up', async () => {
    await expect(sender.verify()).resolves.toBe(true);
  });
});
