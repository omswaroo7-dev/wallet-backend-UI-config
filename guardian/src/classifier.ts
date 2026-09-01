import type { Confidence, GuardianCategory, MerchantIntelligence } from './types.ts';
import { displayMerchant } from './normalize.ts';

const RULES: Array<{ category: GuardianCategory; secondary?: GuardianCategory; words: RegExp; tags: string[] }> = [
  { category: 'AI & Cloud', secondary: 'Software', words: /\b(ai|artificial intelligence|machine learning|llm|chatbot|generative|openai|anthropic|gemini|copilot|hugging face)\b/i, tags: ['ai', 'software'] },
  { category: 'Cloud Infrastructure', secondary: 'Developer Tools', words: /\b(cloud|hosting|compute|aws|amazon web services|azure|google cloud|gcp|digitalocean|linode|vultr|cdn|database|serverless|kubernetes)\b/i, tags: ['cloud', 'infrastructure'] },
  { category: 'Developer Tools', secondary: 'Software', words: /\b(github|gitlab|developer|api|devops|ide|code editor|observability|monitoring|ci\/cd|sentry|vercel|netlify)\b/i, tags: ['developer-tools'] },
  { category: 'Productivity', secondary: 'Software', words: /\b(productivity|workspace|notion|slack|zoom|microsoft 365|office|canva|figma|dropbox)\b/i, tags: ['productivity'] },
  { category: 'Gaming', words: /\b(game|gaming|steam|playstation|xbox|nintendo|epic games|minecraft|roblox)\b/i, tags: ['gaming'] },
  { category: 'Entertainment', words: /\b(streaming|music|movie|netflix|spotify|youtube|prime video|disney|hotstar)\b/i, tags: ['entertainment'] },
  { category: 'Food & Dining', words: /\b(food|restaurant|cafe|coffee|swiggy|zomato|doordash|ubereats|dominos|pizza|dining)\b/i, tags: ['food'] },
  { category: 'Transportation', words: /\b(uber|ola|lyft|taxi|ride|metro|rail|bus|fuel|petrol|diesel)\b/i, tags: ['transportation'] },
  { category: 'Travel', words: /\b(airline|hotel|flight|booking|airbnb|travel|expedia|makemytrip|cleartrip)\b/i, tags: ['travel'] },
  { category: 'Shopping', words: /\b(retail|shopping|amazon|flipkart|store|shop|marketplace|fashion|electronics)\b/i, tags: ['shopping'] },
  { category: 'Education', words: /\b(education|school|college|course|learning|academy|university|udemy|coursera)\b/i, tags: ['education'] },
  { category: 'Healthcare', words: /\b(health|hospital|clinic|pharmacy|medicine|medical|doctor|diagnostic)\b/i, tags: ['healthcare'] },
  { category: 'Financial Services', words: /\b(bank|finance|insurance|broker|investment|loan|credit|payments|fintech)\b/i, tags: ['finance'] },
  { category: 'Telecommunications', words: /\b(telecom|mobile|broadband|internet|airtel|jio|vodafone|verizon|at&t)\b/i, tags: ['telecom'] },
  { category: 'Utilities', words: /\b(electric|electricity|water|gas|utility|power bill)\b/i, tags: ['utilities'] },
  { category: 'Housing', words: /\b(rent|housing|mortgage|property|apartment|real estate)\b/i, tags: ['housing'] },
  { category: 'Government', words: /\b(government|municipal|tax|passport|dmv|ministry|authority)\b/i, tags: ['government'] },
  { category: 'Professional Services', words: /\b(consulting|legal|law firm|accounting|professional services|agency)\b/i, tags: ['professional-services'] },
];

function confidenceFor(text: string, matched: boolean, sourceCount: number): Confidence {
  if (matched && sourceCount >= 1 && text.length > 80) return 'high';
  if (matched) return 'medium';
  return 'low';
}

export function classifyMerchant(normalizedMerchant: string, researchText = '', website?: string, description?: string, sourceCount = 0): MerchantIntelligence {
  const combined = `${normalizedMerchant} ${researchText} ${website || ''} ${description || ''}`;
  const rule = RULES.find((item) => item.words.test(combined));
  const primaryCategory = rule?.category ?? 'Uncategorized';
  const confidence = confidenceFor(combined, Boolean(rule), sourceCount);
  return {
    normalizedMerchant,
    canonicalName: displayMerchant(normalizedMerchant),
    website,
    description,
    industry: primaryCategory === 'Uncategorized' ? undefined : primaryCategory,
    primaryCategory,
    secondaryCategory: rule?.secondary,
    tags: rule?.tags ?? [],
    likelyTransactionType: primaryCategory === 'Utilities' ? 'bill' : primaryCategory === 'Entertainment' || primaryCategory === 'AI & Cloud' || primaryCategory === 'Software' ? 'digital service' : undefined,
    confidence,
    sources: [],
  };
}
