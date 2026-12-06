# Crea una instalación nueva en Cloudflare para un negocio: base de datos, página, claves y despliegue.
# Cada pollería tiene la suya (enlace, base de datos y claves propios). El código es el mismo.
#
#   .\nube\instalar.ps1 -Negocio D:\mis-negocios\elgordo -Nombre polleria-elgordo
#   .\nube\instalar.ps1 -Negocio D:\mis-negocios\elgordo -Nombre polleria-elgordo -SoloPreparar   # solo genera archivos, sin tocar Cloudflare
#
# Requisitos: Node.js, y haber iniciado sesión en Cloudflare con `wrangler login`.
param(
  [Parameter(Mandatory)][string]$Negocio,        # carpeta con negocio.json y el logo (fuera del repositorio)
  [Parameter(Mandatory)][string]$Nombre,         # nombre del Worker: minúsculas, números y guiones
  [string]$Salida,                               # dónde se guarda la instalación (por defecto, junto al repositorio)
  [string]$Wrangler = '',                        # ruta a wrangler.js si no está en el PATH
  [string]$AccountId = '',                       # solo si tu cuenta de Cloudflare tiene varias
  [switch]$SoloPreparar
)
$ErrorActionPreference = 'Stop'
$repo = Split-Path $PSScriptRoot -Parent
if ($Nombre -notmatch '^[a-z0-9][a-z0-9-]{2,40}$') { throw 'El nombre debe tener minúsculas, números y guiones (3 a 41 caracteres).' }
if (-not (Test-Path (Join-Path $Negocio 'negocio.json'))) { throw "No encuentro negocio.json en $Negocio" }
if (-not $Salida) { $Salida = Join-Path (Split-Path $repo -Parent) "instalaciones\$Nombre" }
$Negocio = (Resolve-Path $Negocio).Path
New-Item -ItemType Directory -Force (Join-Path $Salida 'public') | Out-Null
$Salida = (Resolve-Path $Salida).Path
$fw = { param($p) $p.Replace('\', '/') }

function wr { $entrada = @($input); if ($Wrangler) { $entrada | node $Wrangler @args } else { $entrada | npx --yes wrangler @args } }
function Nueva-Clave {
  $a = 'abcdefghjkmnpqrstuvwxyz23456789'; $b = New-Object byte[] 20
  [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($b)
  -join ($b | ForEach-Object { $a[$_ % $a.Length] })
}

# 1. Base de datos
$dbId = '00000000-0000-0000-0000-000000000000'
if (-not $SoloPreparar) {
  Write-Host "1/5 Creando la base de datos $Nombre ..."
  $env:CLOUDFLARE_ACCOUNT_ID = $AccountId
  $salidaDb = wr d1 create $Nombre 2>&1 | Out-String
  if ($salidaDb -notmatch '"?database_id"?\s*[:=]\s*"([0-9a-f-]{36})"') { throw "No pude leer el id de la base de datos:`n$salidaDb" }
  $dbId = $Matches[1]
}

# 2. Archivos de la instalación
Write-Host '2/5 Escribiendo la configuración ...'
$cfg = [ordered]@{
  name = $Nombre; compatibility_date = '2026-05-01'; main = 'entrada.js'; preview_urls = $false
  d1_databases = @(@{ binding = 'DB'; database_name = $Nombre; database_id = $dbId })
}
if ($AccountId) { $cfg.account_id = $AccountId }
$cfg | ConvertTo-Json -Depth 5 | Set-Content -Encoding UTF8 (Join-Path $Salida 'wrangler.jsonc')
@"
import crearReceptor from '$(& $fw (Join-Path $repo 'nube/worker.js'))';
import crearMotor from '$(& $fw (Join-Path $repo 'app/motor.js'))';
import negocio from '$(& $fw (Join-Path $Negocio 'negocio.json'))';
import html from './public/index.html';
export default crearReceptor({ carta: negocio.carta, html, crearMotor });
"@ | Set-Content -Encoding UTF8 (Join-Path $Salida 'entrada.js')

# 3. Página
Write-Host '3/5 Armando la página ...'
node (Join-Path $repo 'construir.js') $Negocio (Join-Path $Salida 'public') nube | Out-Null

if ($SoloPreparar) { Write-Host "Listo (sin tocar Cloudflare). Archivos en: $Salida"; return }

# 4. Despliegue
Write-Host '4/5 Publicando ...'
Push-Location $Salida
try {
  $dep = wr deploy 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { throw "Falló el despliegue:`n$dep" }
  $url = ([regex]::Match($dep, 'https://\S+\.workers\.dev')).Value

  # 5. Claves
  Write-Host '5/5 Guardando las claves ...'
  $claves = [ordered]@{ CLAVE_VER = (Nueva-Clave); CLAVE_ENVIO = (Nueva-Clave) }
  foreach ($n in $claves.Keys) {
    # Se entrega desde un archivo sin salto de línea: por tubería, PowerShell agrega uno y la clave no coincidiría.
    $tmp = New-TemporaryFile
    try {
      [IO.File]::WriteAllText($tmp.FullName, $claves[$n])
      $cmd = if ($Wrangler) { "node `"$Wrangler`"" } else { 'npx --yes wrangler' }
      cmd /c "$cmd secret put $n < `"$($tmp.FullName)`"" | Out-Null
      if ($LASTEXITCODE -ne 0) { throw "No se pudo guardar $n" }
    } finally { Remove-Item $tmp -Force }
  }
} finally { Pop-Location }

Write-Host ''
Write-Host "Instalación lista: $url"
Write-Host 'Guarda estas claves en un gestor de contraseñas. Se muestran UNA sola vez; no las pegues en chats.'
Write-Host "  Enlace secreto para VER la página (sin usuario ni clave): $url/?k=$($claves.CLAVE_VER)"
Write-Host "  Clave de ENVÍO (solo para el celular de cobros): $($claves.CLAVE_ENVIO)"
Write-Host ''
Write-Host 'Siguiente: conectar el celular (docs/CELULAR_ANDROID.md) y, si quieres historial, la hoja de Google (hoja/Code.gs).'
