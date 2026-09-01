import { create } from 'zustand';
import { controlCenterApi } from '@/api/control.api';
import type { DisputeCase, FundsReviewCase, PaymentSourceLock, PaymentSourcePreference, SubscriptionAuthorization } from '@/api/control.types';
import { runtimeConfig } from '@/config/runtime';
import { publicErrorMessage } from '@/api/errors';
import { recoveryApi } from '@/api/recovery.api';
import type { Mandate } from '@/api/recovery.types';

type Status = 'idle' | 'loading' | 'success' | 'empty' | 'error' | 'offline' | 'not_configured' | 'demo_blocked';
interface ControlState {
  status: Status; error: string; subscriptions: SubscriptionAuthorization[]; mandates: Mandate[]; reviews: FundsReviewCase[]; disputes: DisputeCase[]; sourceLocks: PaymentSourceLock[]; sourcePreference: PaymentSourcePreference | null;
  load(demoMode?: boolean): Promise<void>; disableSubscription(id: string): Promise<boolean>; submitReviewEvidence(id: string, evidenceIds: string[]): Promise<boolean>; submitDisputeEvidence(id: string, evidenceIds: string[]): Promise<boolean>; appealReview(id: string): Promise<boolean>; appealDispute(id: string): Promise<boolean>; pauseSubscription(id: string): Promise<boolean>; resumeSubscription(id: string): Promise<boolean>; cancelSubscription(id: string): Promise<boolean>; changeSubscriptionSource(id: string, paymentSourceId: string): Promise<boolean>; setSourceLock(merchantKey: string, paymentSourceId: string): Promise<boolean>; setSourcePreference(input: { defaultPaymentSourceId?: string; fallbackPaymentSourceId?: string; askEveryTime: boolean }): Promise<boolean>; pauseMandate(id: string): Promise<boolean>; resumeMandate(id: string): Promise<boolean>; cancelMandate(id: string): Promise<boolean>;
}

const statusForError = (error: unknown): Status => /network|offline|fetch/i.test(publicErrorMessage(error)) ? 'offline' : 'error';

export const useControlStore = create<ControlState>((set, get) => ({
  status: 'idle', error: '', subscriptions: [], mandates: [], reviews: [], disputes: [], sourceLocks: [], sourcePreference: null,
  async load(demoMode = false) {
    if (demoMode) { set({ status: 'demo_blocked', error: 'Control Center does not simulate subscriptions, reviews or disputes in demo mode.', subscriptions: [], mandates: [], reviews: [], disputes: [], sourceLocks: [], sourcePreference: null }); return; }
    if (!runtimeConfig.backendConfigured) { set({ status: 'not_configured', error: 'WALLET servers are unavailable.', subscriptions: [], mandates: [], reviews: [], disputes: [], sourceLocks: [], sourcePreference: null }); return; }
    set({ status: 'loading', error: '' });
    const results = await Promise.allSettled([controlCenterApi.listSubscriptions(), controlCenterApi.listReviews(), controlCenterApi.listDisputes(), controlCenterApi.listPaymentSourceLocks(), controlCenterApi.getPaymentSourcePreference(), recoveryApi.listMandates()]);
    const failures = results.filter((r) => r.status === 'rejected') as PromiseRejectedResult[];
    const anyFulfilled = results.some((result) => result.status === 'fulfilled');
    const hasData =
      (results[0].status === 'fulfilled' && results[0].value.length > 0) ||
      (results[1].status === 'fulfilled' && results[1].value.length > 0) ||
      (results[2].status === 'fulfilled' && results[2].value.length > 0) ||
      (results[3].status === 'fulfilled' && results[3].value.length > 0) ||
      results[4].status === 'fulfilled' ||
      (results[5].status === 'fulfilled' && results[5].value.length > 0);
    set({
      subscriptions: results[0].status === 'fulfilled' ? results[0].value : [],
      mandates: results[5].status === 'fulfilled' ? results[5].value : [],
      reviews: results[1].status === 'fulfilled' ? results[1].value : [],
      disputes: results[2].status === 'fulfilled' ? results[2].value : [],
      sourceLocks: results[3].status === 'fulfilled' ? results[3].value : [],
      sourcePreference: results[4].status === 'fulfilled' ? results[4].value : null,
      status: anyFulfilled ? (hasData ? 'success' : 'empty') : statusForError(failures[0]?.reason),
      error: failures.length ? `Some backend control capabilities are unavailable: ${publicErrorMessage(failures[0].reason)}` : '',
    });
  },
  async disableSubscription(id) { try { await controlCenterApi.disableSubscription(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async submitReviewEvidence(id, evidenceIds) { try { if (!evidenceIds.length) return false; await controlCenterApi.submitReviewEvidence(id, evidenceIds); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async submitDisputeEvidence(id, evidenceIds) { try { if (!evidenceIds.length) return false; await controlCenterApi.submitDisputeEvidence(id, evidenceIds); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async appealReview(id) { try { await controlCenterApi.appealReview(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async appealDispute(id) { try { await controlCenterApi.appealDispute(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async pauseSubscription(id) { try { await controlCenterApi.pauseSubscription(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async resumeSubscription(id) { try { await controlCenterApi.resumeSubscription(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async cancelSubscription(id) { try { await controlCenterApi.cancelSubscription(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async changeSubscriptionSource(id, paymentSourceId) { try { await controlCenterApi.changeSubscriptionSource(id, paymentSourceId); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async setSourcePreference(input) { try { await controlCenterApi.setPaymentSourcePreference(input); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async setSourceLock(merchantKey, paymentSourceId) { try { await controlCenterApi.setPaymentSourceLock(merchantKey, paymentSourceId); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async pauseMandate(id) { try { await recoveryApi.pauseMandate(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async resumeMandate(id) { try { await recoveryApi.resumeMandate(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
  async cancelMandate(id) { try { await recoveryApi.cancelMandate(id); await get().load(false); return true; } catch (error) { set({ status: statusForError(error), error: publicErrorMessage(error) }); return false; } },
}));
