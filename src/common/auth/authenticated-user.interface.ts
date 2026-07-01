import { Request } from 'express';
import { User } from '../../users/entities/user.entity';

export type AuthenticatedUser = User;

export interface RequestWithUser extends Request {
  currentUser: AuthenticatedUser;
}
