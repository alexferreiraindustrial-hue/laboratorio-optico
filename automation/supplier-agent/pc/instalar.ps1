# Instala (ou atualiza) o robo para o usuario atual. Nao precisa de administrador.
param([string]$Destino = (Join-Path $env:LOCALAPPDATA 'LabGoldRobo'), [switch]$SemAtalhos)
$ErrorActionPreference = 'Stop'
$origem = $PSScriptRoot
if (-not [Environment]::Is64BitOperatingSystem -or [Environment]::OSVersion.Version.Major -lt 10) { Write-Host 'Este robo precisa do Windows 10 ou 11 de 64 bits.' -ForegroundColor Red; exit 1 }
$navegador = @("$env:ProgramFiles\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Google\Chrome\Application\chrome.exe", "$env:LOCALAPPDATA\Google\Chrome\Application\chrome.exe", "${env:ProgramFiles(x86)}\Microsoft\Edge\Application\msedge.exe", "$env:ProgramFiles\Microsoft\Edge\Application\msedge.exe") | Where-Object { Test-Path $_ } | Select-Object -First 1
if (-not $navegador) { Write-Host 'Instale o Google Chrome antes de continuar.' -ForegroundColor Red; exit 1 }

# Para somente o robo desta pasta antes de atualizar.
$runtime = Join-Path $Destino 'node.exe'
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like "*$Destino\robo.ps1*" } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Get-Process node -ErrorAction SilentlyContinue | Where-Object { $_.Path -eq $runtime } | Stop-Process -Force
Start-Sleep -Seconds 2

New-Item -ItemType Directory -Force $Destino | Out-Null
$app = Join-Path $Destino 'app'
if (Test-Path $app) { Remove-Item -Recurse -Force $app }
Copy-Item (Join-Path $origem 'app') $app -Recurse
Copy-Item (Join-Path $origem 'node.exe') $runtime -Force
Copy-Item (Join-Path $origem 'robo.ps1') $Destino -Force

# A chave fica so neste PC. O Lab Gold recebe apenas a impressao digital.
$linhas = @()
foreach ($fornecedor in 'essilor-grown', 'zeiss') {
  $pasta = Join-Path $Destino "data\$fornecedor"
  New-Item -ItemType Directory -Force $pasta | Out-Null
  $arquivo = Join-Path $pasta 'worker-token'
  if (-not (Test-Path $arquivo)) {
    $bytes = New-Object byte[] 32
    $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($bytes); $rng.Dispose()
    [IO.File]::WriteAllText($arquivo, (-join ($bytes | ForEach-Object { $_.ToString('x2') })))
  }
  $sha = [Security.Cryptography.SHA256]::Create()
  $hash = -join ($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($arquivo).Trim())) | ForEach-Object { $_.ToString('x2') })
  $sha.Dispose()
  $linhas += "$fornecedor  $hash"
}
[IO.File]::WriteAllLines((Join-Path $Destino 'impressao-digital.txt'), $linhas)

$argumentos = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Destino\robo.ps1`""
if (-not $SemAtalhos) {
  $shell = New-Object -ComObject WScript.Shell
  foreach ($pasta in [Environment]::GetFolderPath('Startup'), [Environment]::GetFolderPath('Desktop')) {
    $atalho = $shell.CreateShortcut((Join-Path $pasta 'Robo Lab Gold.lnk'))
    $atalho.TargetPath = 'powershell.exe'; $atalho.Arguments = $argumentos; $atalho.WorkingDirectory = $Destino; $atalho.WindowStyle = 7
    $atalho.IconLocation = "$navegador,0"; $atalho.Save()
  }
  Start-Process powershell.exe -ArgumentList $argumentos -WindowStyle Hidden
}
Write-Host ''
Write-Host 'Robo instalado. Cadastre estas impressoes digitais no Lab Gold:' -ForegroundColor Green
$linhas | ForEach-Object { Write-Host $_ }
