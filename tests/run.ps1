# 모든 테스트를 동시에 실행: powershell -ExecutionPolicy Bypass -File tests\run.ps1
[Console]::OutputEncoding = [Text.Encoding]::UTF8
$p = Split-Path $PSScriptRoot; $t = Join-Path $env:TEMP 'six-judges-test'; if (Test-Path $t) { Remove-Item $t -Recurse -Force }; New-Item -ItemType Directory -Force $t | Out-Null # 예전 파일이 캐시에 남지 않게 새로 시작
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'; $u = 'http://127.0.0.1:8790'
$srv = Start-Process python -ArgumentList "`"$p\tests\serve.py`" 8790" -PassThru -WindowStyle Hidden
try {
  $up = $false
  foreach ($i in 1..40) { try { Invoke-WebRequest "$u/site/index.html" -UseBasicParsing -TimeoutSec 1 | Out-Null; $up = $true; break } catch { Start-Sleep -Milliseconds 250 } }
  if (-not $up) { throw 'server did not start' }
  $jobs = @(Start-Process python -ArgumentList "`"$p\tests\test_fetch.py`"" -RedirectStandardError "$t\py.txt" -RedirectStandardOutput "$t\pyout.txt" -PassThru -WindowStyle Hidden)
  foreach ($n in 'rules','sim','ui') {
    $jobs += Start-Process $chrome -ArgumentList '--headless=new','--disable-gpu','--no-first-run',"--user-data-dir=$t\$n",'--virtual-time-budget=30000','--dump-dom',"$u/tests/test.html?part=$n" -RedirectStandardOutput "$t\$n.txt" -RedirectStandardError "$t\$n.err" -PassThru -WindowStyle Hidden
  }
  foreach ($w in 'mid:800,1100','end:500,1600') {
    $n, $size = $w.Split(':')
    $jobs += Start-Process $chrome -ArgumentList '--headless=new','--disable-gpu','--no-first-run',"--user-data-dir=$t\$n",'--virtual-time-budget=20000',"--window-size=$size","--screenshot=$t\$n.png","$u/tests/test.html?part=$n" -RedirectStandardError "$t\$n.err" -PassThru -WindowStyle Hidden
  }
  $jobs | Wait-Process -Timeout 70 -ErrorAction SilentlyContinue
  $jobs | Where-Object { -not $_.HasExited } | ForEach-Object { "TIMEOUT $($_.Id)"; Stop-Process -Id $_.Id -Force }
} finally { Stop-Process -Id $srv.Id -Force }
Get-Content "$t\py.txt" -Encoding utf8
foreach ($n in 'rules','sim','ui') {
  $d = Get-Content "$t\$n.txt" -Raw -Encoding utf8
  if ($d -match '(?s)<pre id="out">(.*?)</pre>') { "[$n]"; $matches[1] } else { "[$n] FAIL no output"; Get-Content "$t\$n.err" }
}
