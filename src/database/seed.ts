import 'dotenv/config';
import dataSource from './data-source';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';
import { Task } from '../tasks/entities/task.entity';
import { TaskEvent } from '../tasks/entities/task-event.entity';
import { AssignmentNotification } from '../notifications/entities/assignment-notification.entity';
import { TaskStatus } from '../tasks/enums/task-status.enum';
import { TaskEventType } from '../tasks/enums/task-event-type.enum';
import { NotificationStatus } from '../notifications/enums/notification-status.enum';

const MANAGER_ID = '11111111-1111-1111-1111-111111111111';
const NOAH_ID = '22222222-2222-2222-2222-222222222222';
const OLIVIA_ID = '33333333-3333-3333-3333-333333333333';

const NOAH_EMAIL = 'noah.worker@example.com';
const OLIVIA_EMAIL = 'olivia.worker@example.com';

const users = [
  {
    id: MANAGER_ID,
    name: 'Maya Manager',
    email: 'maya.manager@example.com',
    role: UserRole.MANAGER,
    isActive: true,
  },
  {
    id: NOAH_ID,
    name: 'Noah Worker',
    email: NOAH_EMAIL,
    role: UserRole.WORKER,
    isActive: true,
  },
  {
    id: OLIVIA_ID,
    name: 'Olivia Worker',
    email: OLIVIA_EMAIL,
    role: UserRole.WORKER,
    isActive: true,
  },
];

const TASK_UNASSIGNED_ID = 'aaaaaaaa-0000-0000-0000-000000000001';
const TASK_ASSIGNED_ID = 'aaaaaaaa-0000-0000-0000-000000000002';
const TASK_IN_PROGRESS_ID = 'aaaaaaaa-0000-0000-0000-000000000003';
const TASK_COMPLETED_ID = 'aaaaaaaa-0000-0000-0000-000000000004';

const ts = (iso: string) => new Date(iso);

const tasks = [
  {
    id: TASK_UNASSIGNED_ID,
    title: 'Inspect roof on 42 Maple Street',
    description:
      'Aerial roof measurement and condition report for a new claim.',
    status: TaskStatus.UNASSIGNED,
    creatorId: MANAGER_ID,
    assigneeId: null,
    assignedAt: null,
    completedAt: null,
    version: 1,
    createdAt: ts('2026-06-01T09:00:00.000Z'),
  },
  {
    id: TASK_ASSIGNED_ID,
    title: 'Measure solar panel array at 118 Oak Avenue',
    description:
      'Generate a solar report and pitch measurements for the south-facing roof.',
    status: TaskStatus.ASSIGNED,
    creatorId: MANAGER_ID,
    assigneeId: NOAH_ID,
    assignedAt: ts('2026-06-02T10:15:00.000Z'),
    completedAt: null,
    version: 2,
    createdAt: ts('2026-06-02T10:00:00.000Z'),
  },
  {
    id: TASK_IN_PROGRESS_ID,
    title: 'Assess storm damage at 7 Birch Lane',
    description:
      'Review imagery for hail and wind damage across the property structures.',
    status: TaskStatus.IN_PROGRESS,
    creatorId: MANAGER_ID,
    assigneeId: NOAH_ID,
    assignedAt: ts('2026-06-03T11:20:00.000Z'),
    completedAt: null,
    version: 3,
    createdAt: ts('2026-06-03T11:00:00.000Z'),
  },
  {
    id: TASK_COMPLETED_ID,
    title: 'Verify property footprint at 250 Cedar Court',
    description:
      'Confirm building outlines and square footage against the latest imagery.',
    status: TaskStatus.COMPLETED,
    creatorId: MANAGER_ID,
    assigneeId: OLIVIA_ID,
    assignedAt: ts('2026-06-04T08:30:00.000Z'),
    completedAt: ts('2026-06-05T16:45:00.000Z'),
    version: 4,
    createdAt: ts('2026-06-04T08:00:00.000Z'),
  },
];

const taskEvents = [
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000001',
    taskId: TASK_UNASSIGNED_ID,
    actorId: MANAGER_ID,
    type: TaskEventType.CREATED,
    fromStatus: null,
    toStatus: TaskStatus.UNASSIGNED,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: ts('2026-06-01T09:00:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000002',
    taskId: TASK_ASSIGNED_ID,
    actorId: MANAGER_ID,
    type: TaskEventType.CREATED,
    fromStatus: null,
    toStatus: TaskStatus.UNASSIGNED,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: ts('2026-06-02T10:00:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000003',
    taskId: TASK_ASSIGNED_ID,
    actorId: MANAGER_ID,
    type: TaskEventType.ASSIGNED,
    fromStatus: null,
    toStatus: TaskStatus.ASSIGNED,
    fromAssigneeId: null,
    toAssigneeId: NOAH_ID,
    metadata: null,
    createdAt: ts('2026-06-02T10:15:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000004',
    taskId: TASK_IN_PROGRESS_ID,
    actorId: MANAGER_ID,
    type: TaskEventType.CREATED,
    fromStatus: null,
    toStatus: TaskStatus.UNASSIGNED,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: ts('2026-06-03T11:00:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000005',
    taskId: TASK_IN_PROGRESS_ID,
    actorId: MANAGER_ID,
    type: TaskEventType.ASSIGNED,
    fromStatus: null,
    toStatus: TaskStatus.ASSIGNED,
    fromAssigneeId: null,
    toAssigneeId: NOAH_ID,
    metadata: null,
    createdAt: ts('2026-06-03T11:20:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000006',
    taskId: TASK_IN_PROGRESS_ID,
    actorId: NOAH_ID,
    type: TaskEventType.STATUS_CHANGED,
    fromStatus: TaskStatus.ASSIGNED,
    toStatus: TaskStatus.IN_PROGRESS,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: ts('2026-06-03T13:00:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000007',
    taskId: TASK_COMPLETED_ID,
    actorId: MANAGER_ID,
    type: TaskEventType.CREATED,
    fromStatus: null,
    toStatus: TaskStatus.UNASSIGNED,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: ts('2026-06-04T08:00:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000008',
    taskId: TASK_COMPLETED_ID,
    actorId: MANAGER_ID,
    type: TaskEventType.ASSIGNED,
    fromStatus: null,
    toStatus: TaskStatus.ASSIGNED,
    fromAssigneeId: null,
    toAssigneeId: OLIVIA_ID,
    metadata: null,
    createdAt: ts('2026-06-04T08:30:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000009',
    taskId: TASK_COMPLETED_ID,
    actorId: OLIVIA_ID,
    type: TaskEventType.STATUS_CHANGED,
    fromStatus: TaskStatus.ASSIGNED,
    toStatus: TaskStatus.IN_PROGRESS,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: ts('2026-06-05T09:00:00.000Z'),
  },
  {
    id: 'bbbbbbbb-0000-0000-0000-000000000010',
    taskId: TASK_COMPLETED_ID,
    actorId: OLIVIA_ID,
    type: TaskEventType.COMPLETED,
    fromStatus: TaskStatus.IN_PROGRESS,
    toStatus: TaskStatus.COMPLETED,
    fromAssigneeId: null,
    toAssigneeId: null,
    metadata: null,
    createdAt: ts('2026-06-05T16:45:00.000Z'),
  },
];

const notifications = [
  {
    id: 'cccccccc-0000-0000-0000-000000000001',
    taskId: TASK_ASSIGNED_ID,
    assigneeId: NOAH_ID,
    recipientEmail: NOAH_EMAIL,
    status: NotificationStatus.SENT,
    providerMessageId: 'seed-msg-000000000002',
    failureReason: null,
    sentAt: ts('2026-06-02T10:15:05.000Z'),
    createdAt: ts('2026-06-02T10:15:00.000Z'),
  },
  {
    id: 'cccccccc-0000-0000-0000-000000000002',
    taskId: TASK_IN_PROGRESS_ID,
    assigneeId: NOAH_ID,
    recipientEmail: NOAH_EMAIL,
    status: NotificationStatus.SENT,
    providerMessageId: 'seed-msg-000000000003',
    failureReason: null,
    sentAt: ts('2026-06-03T11:20:05.000Z'),
    createdAt: ts('2026-06-03T11:20:00.000Z'),
  },
  {
    id: 'cccccccc-0000-0000-0000-000000000003',
    taskId: TASK_COMPLETED_ID,
    assigneeId: OLIVIA_ID,
    recipientEmail: OLIVIA_EMAIL,
    status: NotificationStatus.SENT,
    providerMessageId: 'seed-msg-000000000004',
    failureReason: null,
    sentAt: ts('2026-06-04T08:30:05.000Z'),
    createdAt: ts('2026-06-04T08:30:00.000Z'),
  },
];

async function run() {
  await dataSource.initialize();

  const userRepo = dataSource.getRepository(User);
  const taskRepo = dataSource.getRepository(Task);
  const eventRepo = dataSource.getRepository(TaskEvent);
  const notificationRepo = dataSource.getRepository(AssignmentNotification);

  await userRepo.upsert(users, ['id']);
  await taskRepo.upsert(tasks, ['id']);
  await eventRepo.upsert(taskEvents, ['id']);
  await notificationRepo.upsert(notifications, ['id']);

  const [userCount, taskCount, eventCount, notificationCount] =
    await Promise.all([
      userRepo.count(),
      taskRepo.count(),
      eventRepo.count(),
      notificationRepo.count(),
    ]);

  console.log(
    `Seed complete. Users: ${userCount}, Tasks: ${taskCount}, Events: ${eventCount}, Notifications: ${notificationCount}`,
  );

  await dataSource.destroy();
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
