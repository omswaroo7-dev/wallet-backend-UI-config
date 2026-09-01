import { researchMerchant } from '../guardian/src/research.ts';

try {
  const result = await researchMerchant('OPENAI CHATGPT');
  if (!result.sources.length) throw new Error('Research completed without a public source.');
  console.log(`LIVE RESEARCH PASS: ${result.canonicalName} · ${result.primaryCategory} · ${result.sources.length} source(s)`);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  console.log(`LIVE RESEARCH UNAVAILABLE: ${message}`);
  process.exitCode = 2;
}
