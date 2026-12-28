# API 키를 물어보고 실제 데이터를 받는다. 키는 화면에 보이지 않고 파일에도 저장되지 않는다.
$secure = Read-Host 'API 키를 붙여넣고 Enter (글자는 *로 보입니다)' -AsSecureString
$env:GENRANK_API_KEY = (New-Object Net.NetworkCredential '', $secure).Password
try {
  Write-Host '받는 중입니다. 1분쯤 걸립니다.'
  python (Join-Path $PSScriptRoot 'fetch_genrank.py')
  if ($LASTEXITCODE -eq 0) { Write-Host '성공! 채팅에 "됐어"라고 보내주세요.' } else { Write-Host '실패했습니다. 위 메시지를 채팅에 보내주세요.' }
} finally { Remove-Item Env:GENRANK_API_KEY -ErrorAction SilentlyContinue }