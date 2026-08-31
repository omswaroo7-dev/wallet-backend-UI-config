import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { verifyInstalledModel } from './gguf-manager.mjs';

const SYSTEM_PROMPT = `You are Wallet AI, a local assistant inside WALLET. You may explain information and respond conversationally, but you have no authority to move money, approve transactions, access PINs/passwords/OTPs, bypass WALLET confirmations, or invent financial state. Never claim a payment succeeded unless the authoritative WALLET backend result says so. Do not guess a user's private reason for a transaction. Keep answers concise.`;

function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, ms)); }

async function freePort(first = 47920, attempts = 40) {
  for (let port = first; port < first + attempts; port += 1) {
    const available = await new Promise((resolve) => {
      const server = net.createServer();
      server.once('error', () => resolve(false));
      server.listen(port, '127.0.0.1', () => server.close(() => resolve(true)));
    });
    if (available) return port;
  }
  throw new Error('No local Wallet AI runtime port is available.');
}

export class WalletGgufProcess {
  constructor({ modelDir, helperPath, log = () => {} }) {
    this.modelDir = modelDir;
    this.helperPath = helperPath;
    this.log = log;
    this.child = null;
    this.baseUrl = '';
    this.activeFingerprint = '';
    this.crashes = [];
    this.starting = null;
    this.apiKey = '';
  }

  helperAvailable() {
    return process.platform === 'win32' && typeof this.helperPath === 'string' && fs.existsSync(this.helperPath) && path.basename(this.helperPath).toLowerCase() === 'llama-server.exe';
  }

  async status() {
    const model = await verifyInstalledModel(this.modelDir);
    if (model.status !== 'ready') return { ...model, runtime: this.helperAvailable() ? 'available' : 'missing' };
    if (!this.helperAvailable()) return { ...model, status: 'incompatible', message: 'Wallet AI Model incompatible', detail: 'bundled_runtime_missing', runtime: 'missing' };
    return { ...model, runtime: this.child?.exitCode === null ? 'running' : 'available' };
  }

  async ensureStarted() {
    if (this.child?.exitCode === null && this.baseUrl) return this.baseUrl;
    if (this.starting) return this.starting;
    this.starting = this.#start();
    try { return await this.starting; } finally { this.starting = null; }
  }

  async #start() {
    const verified = await verifyInstalledModel(this.modelDir);
    if (verified.status !== 'ready') throw new Error(verified.message || 'Wallet AI model is not ready.');
    if (!this.helperAvailable()) throw new Error('Bundled Wallet AI runtime is unavailable.');
    const modelPath = path.join(this.modelDir, verified.manifest.modelFile);
    const port = await freePort();
    const contextLength = Math.max(256, Math.min(32768, Number(verified.manifest.contextLength) || 2048));
    const apiKey = crypto.randomBytes(32).toString('base64url');
    const args = ['--model', modelPath, '--host', '127.0.0.1', '--port', String(port), '--ctx-size', String(contextLength), '--parallel', '1', '--no-warmup', '--no-webui', '--api-key', apiKey];
    const child = spawn(this.helperPath, args, {
      cwd: path.dirname(this.helperPath),
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, NO_PROXY: '127.0.0.1,localhost', no_proxy: '127.0.0.1,localhost' },
    });
    this.child = child;
    this.baseUrl = `http://127.0.0.1:${port}`;
    this.activeFingerprint = String(verified.manifest.sha256 || '');
    this.apiKey = apiKey;
    child.stdout?.on('data', (chunk) => this.log(`Wallet AI: ${String(chunk).trim()}`));
    child.stderr?.on('data', (chunk) => this.log(`Wallet AI: ${String(chunk).trim()}`));
    child.once('exit', () => {
      if (this.child === child) { this.child = null; this.baseUrl = ''; this.activeFingerprint = ''; this.crashes.push(Date.now()); this.crashes = this.crashes.filter((stamp) => Date.now() - stamp < 300000); }
    });
    for (let attempt = 0; attempt < 600; attempt += 1) {
      if (child.exitCode !== null) throw new Error('Wallet AI runtime exited while loading the model.');
      try {
        const response = await fetch(`${this.baseUrl}/health`, { cache: 'no-store', signal: AbortSignal.timeout(1000) });
        if (response.ok) return this.baseUrl;
      } catch {}
      await sleep(100);
    }
    await this.stop();
    throw new Error('Wallet AI model did not become ready.');
  }

  async prompt(rawPrompt) {
    const prompt = typeof rawPrompt === 'string' ? rawPrompt.trim() : '';
    if (!prompt || prompt.length > 6000) throw new Error('Wallet AI prompt is invalid.');
    if (this.crashes.filter((stamp) => Date.now() - stamp < 300000).length >= 3) throw new Error('Wallet AI runtime is temporarily unavailable after repeated crashes.');
    const baseUrl = await this.ensureStarted();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 120000);
    try {
      const response = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        cache: 'no-store',
        headers: { 'content-type': 'application/json', 'authorization': `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          messages: [{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: prompt }],
          stream: false,
          temperature: 0.2,
          max_tokens: 512,
        }),
      });
      if (!response.ok) throw new Error(`Wallet AI runtime returned ${response.status}.`);
      const payload = await response.json();
      const content = payload?.choices?.[0]?.message?.content;
      if (typeof content !== 'string' || !content.trim()) throw new Error('Wallet AI returned an empty response.');
      return { content: content.trim(), source: 'local_gguf' };
    } finally { clearTimeout(timer); }
  }

  async validateCandidate(modelDir) {
    const previous = this.modelDir;
    await this.stop();
    this.modelDir = modelDir;
    try {
      await this.ensureStarted();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'runtime_validation_failed' };
    } finally {
      await this.stop();
      this.modelDir = previous;
    }
  }

  async stop() {
    const child = this.child;
    this.child = null;
    this.baseUrl = '';
    this.activeFingerprint = '';
    this.apiKey = '';
    if (!child || child.exitCode !== null) return;
    child.kill('SIGTERM');
    for (let i = 0; i < 30 && child.exitCode === null; i += 1) await sleep(50);
    if (child.exitCode === null) child.kill('SIGKILL');
  }
}
