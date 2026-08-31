export interface ActorContext {
  userId: string;
  accountId: string;
  walletId: string;
  assuranceLevel: number;
  scopes: string[];
  sessionId?: string;
  environment: 'live' | 'test';
}

export function getDevActorContext(): ActorContext {
  return {
    userId: 'usr_dev_alice_1000000000000',
    accountId: 'acct_dev_alice_10000000000',
    walletId: 'wal_dev_alice_100000000000',
    assuranceLevel: 2,
    scopes: ['wallet:read', 'payments:create', 'payments:read', 'refunds:create', 'subscriptions:manage', 'webhooks:manage'],
    environment: 'test',
  };
}
