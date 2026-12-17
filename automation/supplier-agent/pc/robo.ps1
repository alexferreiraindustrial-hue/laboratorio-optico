# Mantem o robo aberto. Se ele cair, abre de novo em 1 minuto.
$env:DEBUG = ''; $env:PWDEBUG = ''
while ($true) {
  $p = Start-Process (Join-Path $PSScriptRoot 'node.exe') -ArgumentList 'src\pc-runtime.mjs', "`"$PSScriptRoot\data`"" -WorkingDirectory (Join-Path $PSScriptRoot 'app') -WindowStyle Hidden -PassThru -Wait
  # 3 = ja existe um robo aberto; 4 = falta instalar.
  if ($p.ExitCode -in 3, 4) { break }
  Start-Sleep -Seconds 60
}
