export interface AssignmentEmailInput {
  to: string;
  assigneeName: string;
  taskId: string;
  taskTitle: string;
  assignedByName: string;
}

export interface EmailSendResult {
  messageId: string;
}

export const EMAIL_SENDER = Symbol('EMAIL_SENDER');

export interface EmailSender {
  sendAssignmentEmail(input: AssignmentEmailInput): Promise<EmailSendResult>;
  verify(): Promise<boolean>;
}
