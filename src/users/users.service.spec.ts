import { User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  let repo: { findOne: jest.Mock };
  let service: UsersService;

  beforeEach(() => {
    repo = { findOne: jest.fn() };
    service = new UsersService(repo as never);
  });

  it('returns the user found by id', async () => {
    const user = Object.assign(new User(), { id: 'u1' });
    repo.findOne.mockResolvedValue(user);

    const result = await service.findById('u1');

    expect(repo.findOne).toHaveBeenCalledWith({ where: { id: 'u1' } });
    expect(result).toBe(user);
  });

  it('returns null when no user matches the id', async () => {
    repo.findOne.mockResolvedValue(null);

    const result = await service.findById('missing');

    expect(result).toBeNull();
  });
});
