param([Parameter(Mandatory = $true)][string]$Root)
$ErrorActionPreference = 'Stop'
$resolved = (Resolve-Path -LiteralPath $Root).Path
$patterns = 'API_KEY=','SECRET=','PASSWORD=','TOKEN=','Authorization:','Bearer','sk-'
$allowName = '(\.example|example|fixture|placeholder|sample|dummy)'
$allowValue = '(?i)(your[_-]?|changeme|change_me|placeholder|example|dummy|fake|todo|xxx+|<.*>|replace|insert|not[_-]?a[_-]?secret|test[_-]?key|sample)'
$hits = @()
Get-ChildItem -LiteralPath $resolved -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
  $_.Length -lt 2MB -and $_.Extension -match '\.(bat|cmd|ps1|js|mjs|cjs|ts|tsx|jsx|json|html|css|md|txt|env|yml|yaml|ini|toml|xml|config)$'
} | ForEach-Object {
  $rel = $_.FullName.Substring($resolved.Length).TrimStart('\')
  foreach ($line in [System.IO.File]::ReadLines($_.FullName)) {
    foreach ($pattern in $patterns) {
      if ($line -like ('*' + $pattern + '*')) {
        $looksPlaceholder = ($rel -match $allowName) -or ($line -match $allowValue) -or ($line -match '(?i)(export\s+)?[A-Z0-9_]+=\s*(""|''''|$|null|undefined)') -or ($line -match 'sk-\s*(your|xxx|example|placeholder)')
        $looksReal = ($line -match 'sk-[A-Za-z0-9]{16,}') -or ($line -match '(?i)(API_KEY|SECRET|PASSWORD|TOKEN)\s*[:=]\s*[''""][^''""]{12,}[''""]')
        if ($looksReal -and -not $looksPlaceholder) { $hits += $rel; break }
      }
    }
  }
}
if ($hits.Count -gt 0) {
  Write-Host '[ERROR] Possible secret detected.'
  $hits | Select-Object -Unique | ForEach-Object { Write-Host ('        File: ' + $_) }
  exit 2
}
Write-Host '        None'
