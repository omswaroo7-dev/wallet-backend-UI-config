import { apiClient, type ApiClient } from '@/api/client';
import { currencyCodeSchema, goalListSchema, goalSchema, type Goal } from '@/api/types';
import { parseApiPayload, parseClientInput } from '@/api/validation';
import { z } from 'zod';

export const createGoalInputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  targetAmountMinor: z.number().int().positive().safe(),
  currency: currencyCodeSchema,
  targetDate: z.string().datetime().optional(),
});
export type CreateGoalInput = z.infer<typeof createGoalInputSchema>;

export const updateGoalInputSchema = z.object({
  name: z.string().trim().min(1).max(160).optional(),
  targetAmountMinor: z.number().int().positive().safe().optional(),
  currency: currencyCodeSchema.optional(),
  targetDate: z.string().datetime().optional(),
  automationEnabled: z.boolean().optional(),
}).refine((input) => Object.keys(input).length > 0, { message: 'At least one Goal Vault field must be updated.' });
export type UpdateGoalInput = z.infer<typeof updateGoalInputSchema>;

export class GoalsApi {
  constructor(private readonly client: ApiClient = apiClient) {}
  async list(signal?: AbortSignal): Promise<Goal[]> {
    return parseApiPayload(goalListSchema, await this.client.request<unknown>('/v1/goals', { signal, retry: 'safe-once' }), 'Goal Vault list');
  }
  async create(input: CreateGoalInput, signal?: AbortSignal): Promise<Goal> {
    const body = parseClientInput(createGoalInputSchema, input, 'Goal Vault creation');
    return parseApiPayload(goalSchema, await this.client.request<unknown, CreateGoalInput>('/v1/goals', { method: 'POST', body, signal }), 'created Goal Vault');
  }
  async update(goalId: string, input: UpdateGoalInput, signal?: AbortSignal): Promise<Goal> {
    const body = parseClientInput(updateGoalInputSchema, input, 'Goal Vault update');
    return parseApiPayload(goalSchema, await this.client.request<unknown, UpdateGoalInput>(`/v1/goals/${encodeURIComponent(goalId)}`, { method: 'PATCH', body, signal }), 'updated Goal Vault');
  }
}

export const goalsApi = new GoalsApi();
