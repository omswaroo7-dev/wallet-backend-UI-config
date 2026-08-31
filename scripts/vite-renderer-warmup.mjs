const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function importedModuleSpecifiers(source) {
  const specs = [];
  const pattern = /(?:import|export)\s+(?:[^\"'()]*?\s+from\s*)?[\"']([^\"']+)[\"']|import\s*\(\s*[\"']([^\"']+)[\"']\s*\)/g;
  for (const match of String(source || '').matchAll(pattern)) specs.push(match[1] || match[2]);
  return specs.filter(Boolean);
}

async function fetchWarmModule(targetUrl, timeoutMs = 30_000) {
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const response = await fetch(targetUrl, { signal: AbortSignal.timeout(timeoutMs), headers: { Accept: '*/*' } });
      if (response.ok) return { body: await response.text(), contentType: response.headers.get('content-type') || '' };
      if (![502, 503, 504].includes(response.status)) throw new Error(`HTTP ${response.status}`);
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await sleep(250 * (attempt + 1));
  }
  throw lastError || new Error(`Unable to warm ${targetUrl}`);
}

export async function warmRendererGraph(baseUrl, options = {}) {
  const origin = new URL(baseUrl).origin;
  const mainEntryUrl = new URL('/src/main.js', baseUrl).href;
  const queue = [new URL('/@vite/client', baseUrl).href, mainEntryUrl];
  const visited = new Set();
  const succeeded = new Set();
  let fetched = 0;
  const startedAt = Date.now();
  const hardDeadlineMs = Number(options.hardDeadlineMs) > 0 ? Number(options.hardDeadlineMs) : 45_000;
  const maxModules = Number(options.maxModules) > 0 ? Number(options.maxModules) : 420;

  while (queue.length && visited.size < maxModules && Date.now() - startedAt < hardDeadlineMs) {
    const batch = [];
    while (queue.length && batch.length < 12) {
      const candidate = queue.shift();
      if (!candidate || visited.has(candidate)) continue;
      const parsed = new URL(candidate);
      if (parsed.origin !== origin) continue;
      visited.add(candidate);
      batch.push(candidate);
    }
    if (!batch.length) continue;

    const results = await Promise.all(batch.map(async (candidate) => {
      try {
        const result = await fetchWarmModule(candidate, Number(options.moduleTimeoutMs) > 0 ? Number(options.moduleTimeoutMs) : 30_000);
        fetched += 1;
        succeeded.add(candidate);
        return { candidate, ...result };
      } catch (error) {
        return { candidate, error };
      }
    }));

    for (const result of results) {
      if (result.error || !result.body) continue;
      const candidateUrl = new URL(result.candidate);
      const looksLikeModule = /javascript|typescript/.test(result.contentType)
        || /\.(?:[cm]?[jt]sx?)(?:$|\?)/i.test(candidateUrl.pathname + candidateUrl.search)
        || candidateUrl.pathname.startsWith('/@');
      if (!looksLikeModule) continue;
      for (const specifier of importedModuleSpecifiers(result.body)) {
        if (specifier.startsWith('data:') || specifier.startsWith('node:')) continue;
        try {
          const dependency = new URL(specifier, result.candidate);
          if (dependency.origin === origin && !visited.has(dependency.href)) queue.push(dependency.href);
        } catch {}
      }
    }
  }

  if (!succeeded.has(mainEntryUrl)) throw new Error('The WALLET renderer entry module did not finish its cold-start transform.');
  return { fetched, visited: visited.size, elapsedMs: Date.now() - startedAt };
}
