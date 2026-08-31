import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const ignored = new Set(['node_modules', 'dist', '.git']);
const textExtensions = new Set(['.js', '.jsx', '.ts', '.tsx', '.json', '.md', '.html', '.css', '.env', '.example', '.demo']);
const codeExtensions = new Set(['.js', '.jsx', '.ts', '.tsx', '.env', '.example', '.demo']);
const credentialPatterns = [
  ['OpenAI-style secret', /\bsk-(?:proj-)?[A-Za-z0-9_-]{20,}\b/g],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{30,}\b/g],
  ['Private key block', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['JWT-like credential', /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
  ['URL with embedded credentials', /https?:\/\/[^\s/:@]+:[^\s/@]+@[^\s/]+/g],
];
const riskyLiteral = /\b(apiKey|apiSecret|jwtSecret|jwtKey|gmailAppPassword|otpSecret|databaseUrl|privateKey|signingKey)\s*[:=]\s*['"`]([^'"`]+)['"`]/gi;
const envSensitive = /^\s*([A-Z0-9_]*(?:SECRET|PASSWORD|PRIVATE_KEY|TOKEN|DATABASE_URL|GMAIL|OTP)[A-Z0-9_]*)\s*=\s*(.+?)\s*$/gmi;
const obviousNonSecrets = /^(?:example|demo|test|placeholder|changeme|none|null|undefined|<.*>|\$\{.*\})/i;

const files = [];
function walk(directory) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    if (ignored.has(entry.name)) continue;
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (textExtensions.has(path.extname(entry.name)) || entry.name.startsWith('.env')) files.push(full);
  }
}
walk(root);

const findings = [];
for (const file of files) {
  const text = fs.readFileSync(file, 'utf8');
  for (const [label, pattern] of credentialPatterns) {
    pattern.lastIndex = 0;
    if (pattern.test(text)) findings.push(`${label}: ${path.relative(root, file)}`);
  }

  if (codeExtensions.has(path.extname(file)) || path.basename(file).startsWith('.env')) {
    riskyLiteral.lastIndex = 0;
    for (const match of text.matchAll(riskyLiteral)) {
      const value = String(match[2] || '').trim();
      if (value && !obviousNonSecrets.test(value)) findings.push(`Hardcoded sensitive literal ${match[1]}: ${path.relative(root, file)}`);
    }
  }

  if (path.basename(file).startsWith('.env')) {
    envSensitive.lastIndex = 0;
    for (const match of text.matchAll(envSensitive)) {
      const value = String(match[2] || '').trim().replace(/^['"]|['"]$/g, '');
      if (value && !obviousNonSecrets.test(value)) findings.push(`Non-empty sensitive environment value ${match[1]}: ${path.relative(root, file)}`);
    }
  }
}

if (findings.length) {
  console.error('Potential frontend secret material found:\n' + [...new Set(findings)].join('\n'));
  process.exit(1);
}
console.log(`Secret audit passed across ${files.length} text files.`);
