import { User } from './entities/user.entity';
import { UserRole } from './enums/user-role.enum';

export class UserMeResponse {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  isActive: boolean;
}

export function toUserMeResponse(user: User): UserMeResponse {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
  };
}
