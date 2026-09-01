import { apiClient, type ApiClient } from '@/api/client';
import { userProfileSchema, userProfileUpdateSchema, type UserProfile, type UserProfileUpdate } from '@/api/types';
import { parseApiPayload, parseClientInput } from '@/api/validation';

export class UserApi {
  constructor(private readonly client: ApiClient = apiClient) {}

  async getMe(signal?: AbortSignal): Promise<UserProfile> {
    return parseApiPayload(userProfileSchema, await this.client.request<unknown>('/v1/me', { signal, retry: 'safe-once' }), 'user profile');
  }

  async updateMe(input: UserProfileUpdate, signal?: AbortSignal): Promise<UserProfile> {
    const body = parseClientInput(userProfileUpdateSchema, input, 'Profile update');
    return parseApiPayload(userProfileSchema, await this.client.request<unknown, UserProfileUpdate>('/v1/me', { method: 'PATCH', body, signal }), 'updated user profile');
  }
}

export const userApi = new UserApi();
