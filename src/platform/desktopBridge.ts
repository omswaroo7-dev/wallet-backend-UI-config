import type { WalletTransaction } from '@/api/types';
import type { GuardianAiAnswer, GuardianMonitorSummary, MoneyMapCategory, TransactionIntelligence } from '@/guardian/types';
import type { AutoPayBackgroundSettings, AutoPayNotification, AutoPayRule } from '@/autopay/types';

export type WalletModelStatus = 'ready' | 'not_installed' | 'loading' | 'incompatible' | 'corrupt' | 'cancelled';
export interface WalletModelResult { status: WalletModelStatus; message: string; detail?: string; runtime?: 'missing' | 'available' | 'running'; manifest?: { modelFile: string; format: 'GGUF'; compatibility: 'wallet-ai'; sha256: string | null; contextLength: number; minimumRuntimeVersion: string; enabled: boolean }; }

export interface WalletFontEntry {
  id: string;
  label: string;
  family: string;
  source: 'imported' | 'downloaded';
  format: 'woff2' | 'woff' | 'ttf' | 'otf';
  size: number;
  createdAt: string;
}

export interface WalletFontData extends WalletFontEntry { dataUrl: string; }
export interface WalletFontImportResult { cancelled: boolean; font?: WalletFontEntry; }

export interface WalletDesktopBridge {
  platform: 'electron';
  runtime: { rendererReady(details: { state: 'ready' | 'error'; hasUi: boolean; href?: string }): Promise<{ accepted: boolean }> };
  guardian: {
    health(): Promise<{ status: string; version: string; authority: string; bind: string }>;
    ingest(transactions: WalletTransaction[], allowResearch: boolean): Promise<{ analyzed: number; intelligence: TransactionIntelligence[] }>;
    monitor(walletId: string): Promise<GuardianMonitorSummary>;
    timeline(walletId: string, limit?: number): Promise<TransactionIntelligence[]>;
    moneyMap(walletId: string): Promise<MoneyMapCategory[]>;
    clearLocalIntelligence(walletId: string): Promise<{ cleared: boolean }>;
    transaction(walletId: string, transactionId: string): Promise<TransactionIntelligence | { unavailable: true }>;
    query(walletId: string, prompt: string): Promise<GuardianAiAnswer>;
  };
  fonts: {
    list(): Promise<WalletFontEntry[]>;
    importFile(): Promise<WalletFontImportResult>;
    download(fontKey: string): Promise<WalletFontEntry>;
    get(id: string): Promise<WalletFontData>;
    rename(id: string, label: string): Promise<WalletFontEntry>;
    remove(id: string): Promise<{ removed: boolean }>;
  };
  archive: { saveHtml(defaultName: string, html: string): Promise<{ saved: boolean; filename?: string }> };
  autopay: {
    configure(backendUrl: string): Promise<{ configured: boolean }>;
    settings(): Promise<AutoPayBackgroundSettings>;
    updateSettings(patch: Partial<AutoPayBackgroundSettings>): Promise<AutoPayBackgroundSettings>;
    list(walletId: string): Promise<AutoPayRule[]>;
    get(walletId: string, ruleId: string): Promise<AutoPayRule | null>;
    create(rule: AutoPayRule, executionCredential: string): Promise<AutoPayRule>;
    update(walletId: string, ruleId: string, patch: Partial<AutoPayRule>, activate?: boolean, executionCredential?: string): Promise<AutoPayRule>;
    pause(walletId: string, ruleId: string): Promise<AutoPayRule>;
    resume(walletId: string, ruleId: string): Promise<AutoPayRule>;
    remove(walletId: string, ruleId: string): Promise<{ removed: boolean }>;
    skipOccurrence(walletId: string, ruleId: string): Promise<AutoPayRule>;
    evaluate(): Promise<{ evaluated: boolean }>;
    notifications(walletId: string): Promise<AutoPayNotification[]>;
    recordManualResult(walletId: string, ruleId: string, result: { status:string; transactionId?:string; failureReason?:string }): Promise<AutoPayRule>;
  };
  gguf: { status(): Promise<WalletModelResult>; verify(): Promise<WalletModelResult>; replace(): Promise<WalletModelResult> };
  ai: { status(): Promise<WalletModelResult>; prompt(prompt: string): Promise<{ content: string; source: 'local_gguf' }>; stop(): Promise<{ stopped: boolean }> };
}

declare global { interface Window { walletDesktop?: WalletDesktopBridge; } }

export const desktopBridge = (): WalletDesktopBridge | null => window.walletDesktop?.platform === 'electron' ? window.walletDesktop : null;
