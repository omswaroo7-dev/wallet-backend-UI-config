import { userApi, type UserApi } from '@/api/user.api';
import type { UserProfile } from '@/api/types';

export class AuthApi {
  constructor(private readonly users: UserApi = userApi) {}
  async resumeAuthenticatedProfile(signal?: AbortSignal): Promise<UserProfile> {
    return this.users.getMe(signal);
  }
}

export const authApi = new AuthApi();
