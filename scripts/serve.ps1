# Menyalakan ulang server uji lokal di latar belakang, dan tetap hidup setelah jendela ini ditutup:
#   npm run serve          aplikasi (.env)       npm run serve:demo     mode demo (.env.demo)
# Hanya menghentikan proses yang memang server aplikasi ini; port yang dipakai program lain dibiarkan.
param([ValidateSet('app', 'demo')][string]$Which = 'app')
$ErrorActionPreference = 'Stop'
Set-Location (Split-Path $PSScriptRoot)

$envFile = if ($Which -eq 'demo') { '.env.demo' } else { '.env' }
$log = if ($Which -eq 'demo') { 'demo.log' } else { 'server.log' }
if (-not (Test-Path 'build/server/index.js')) { throw 'Belum ada hasil build. Jalankan dulu: npm run build' }
$listen = (Select-String -Path $envFile -Pattern '^LISTEN=(.+)$').Matches[0].Groups[1].Value.Split(',')
$ports = $listen | ForEach-Object { [int]($_.Trim() -replace '.*:', '') }

$owners = Get-NetTCPConnection -State Listen -LocalPort $ports -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique
foreach ($id in $owners) {
  $command = (Get-CimInstance Win32_Process -Filter "ProcessId=$id").CommandLine
  if ($command -notmatch 'build/server/index\.js') { throw "Port $($ports -join ', ') dipakai program lain (PID $id). Tidak ada yang dihentikan." }
}
foreach ($id in $owners) {
  Stop-Process -Id $id -Confirm:$false
  Wait-Process -Id $id -Timeout 10 -ErrorAction SilentlyContinue
}

# Lewat WMI supaya server tidak mewarisi jendela atau pipa keluaran perintah ini, jadi `npm run serve` selalu selesai.
$node = (Get-Command node).Source
$startup = New-CimInstance -ClassName Win32_ProcessStartup -ClientOnly -Property @{ ShowWindow = [uint16]0 }
$created = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
  CommandLine               = "cmd.exe /d /s /c `"`"$node`" --env-file=$envFile build/server/index.js > $log 2>&1`""
  CurrentDirectory          = (Get-Location).Path
  ProcessStartupInformation = $startup
}
if ($created.ReturnValue -ne 0) { throw "Server tidak bisa dinyalakan (kode $($created.ReturnValue))." }

$url = "http://$($listen[0].Trim())"
foreach ($try in 1..40) {
  Start-Sleep -Milliseconds 250
  if (-not (Get-Process -Id $created.ProcessId -ErrorAction SilentlyContinue)) { Get-Content $log; throw 'Server berhenti saat dinyalakan.' }
  try { Invoke-RestMethod "$url/api/status" -TimeoutSec 2 | Out-Null; break } catch { if ($try -eq 40) { throw 'Server belum menjawab.' } }
}
Get-Content $log
Write-Output "Server menyala. Log: $log"
