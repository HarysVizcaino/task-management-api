import 'dotenv/config';
import dataSource from './data-source';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/enums/user-role.enum';

const users = [
  {
    id: '11111111-1111-1111-1111-111111111111',
    name: 'Maya Manager',
    email: 'maya.manager@example.com',
    role: UserRole.MANAGER,
    isActive: true,
  },
  {
    id: '22222222-2222-2222-2222-222222222222',
    name: 'Noah Worker',
    email: 'noah.worker@example.com',
    role: UserRole.WORKER,
    isActive: true,
  },
  {
    id: '33333333-3333-3333-3333-333333333333',
    name: 'Olivia Worker',
    email: 'olivia.worker@example.com',
    role: UserRole.WORKER,
    isActive: true,
  },
];

async function run() {
  await dataSource.initialize();
  const repo = dataSource.getRepository(User);
  await repo.upsert(users, ['id']);
  const count = await repo.count();
  console.log(`Seed complete. Users in DB: ${count}`);
  await dataSource.destroy();
}

run().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
