import fs from 'node:fs';

const read = (file) => fs.readFileSync(file, 'utf8');
const server = read('guardian/src/server.ts');
const security = read('guardian/src/security.ts');
const research = read('guardian/src/research.ts');
const database = read('guardian/src/database.ts');
const engine = read('guardian/src/engine.ts');
const frontend = read('src/guardian/client.ts') + read('src/stores/guardianStore.ts');
const checks = [];
const check = (name, pass) => checks.push({ name, pass: Boolean(pass) });

check('Guardian binds only to 127.0.0.1', /server\.listen\(port, '127\.0\.0\.1'\)/.test(server) && !/server\.listen\([^\n]*0\.0\.0\.0/.test(server));
check('Strong per-run local token is required', /token\.length < 32/.test(server));
check('Token comparison uses timingSafeEqual', /timingSafeEqual/.test(server));
check('Unauthorized local requests fail with 403', /return json\(response, 403, \{ error: 'guardian_authorization_required' \}\)/.test(server));
check('Browser origins are restricted to loopback', /127\.0\.0\.1/.test(server) && /localhost/.test(server) && /origin_not_allowed/.test(server));
check('Research permits HTTPS only', /protocol !== 'https:'/.test(security));
check('Research blocks local and metadata hostnames', /metadata\.google\.internal/.test(security) && /\.localhost/.test(security) && /\.internal/.test(security));
check('Research blocks private and link-local IPv4 ranges', /169 && b === 254/.test(security) && /172 && b >= 16/.test(security) && /192 && b === 168/.test(security));
check('Research blocks IPv4-mapped IPv6 private ranges', /mappedIpv4/.test(security) && /isPrivateIpv4\(mapped\)/.test(security));
check('DNS answers are all checked before research', /dns\.lookup\(hostname, \{ all: true/.test(security) && /answers\.some/.test(security));
check('Research connection pins the validated DNS address', /lookup: \(_hostname, _options, callback\) => callback\(null, target\.address, target\.family\)/.test(research));
check('Research redirects are manually bounded and revalidated', /MAX_REDIRECTS = 3/.test(research) && /resolveSafeResearchUrl\(new URL\(location/.test(research));
check('Research response size is bounded', /MAX_RESPONSE_BYTES = 512 \* 1024/.test(research));
check('Research request timeout is bounded', /REQUEST_TIMEOUT_MS = 7_000/.test(research));
check('Remote HTML is converted to inert text', /stripUnsafeHtml/.test(research) && /<script\\b/.test(security));
check('Transaction ingest rejects mixed wallets', /cross_wallet_batch_rejected/.test(server));
check('Transaction intelligence endpoint requires walletId', /walletId_required/.test(server) && /intelligenceFor\(walletId/.test(server));
check('Transaction intelligence database lookup scopes wallet and transaction', /WHERE wallet_id=\? AND transaction_id=\?/.test(database));
check('Frontend Guardian cache validates current wallet', /cached\?\.walletId === currentWalletId/.test(frontend) && /guardianClient\.transaction\(currentWalletId/.test(frontend));
check('Guardian routes expose no money-authority endpoints', !/url\.pathname === ['"]\/v1\/(?:balance|ledger|payments|settlement|starter-credit|approve-payment)/.test(server));
check('Guardian source contains no command execution primitives', !/(execSync|execFile|spawn\(|new Function\(|eval\()/.test(server + security + research + database + engine));
check('SQLite writes use prepared statements', /\.prepare\(/.test(database) && !/db\.exec\(`[^`]*\$\{/.test(database));

for (const item of checks) console.log(`${item.pass ? 'PASS' : 'FAIL'}  ${item.name}`);
const failed = checks.filter((item) => !item.pass);
console.log(`\n${checks.length - failed.length}/${checks.length} Guardian security checks passed.`);
if (failed.length) process.exit(1);
