# Simula lo que mandará el celular de cobros: un latido, un Yape y un Plin de prueba.
# Pide la clave de envío (la del celular, no la de ver la página). No se guarda en ningún archivo.
param([string]$Url = 'https://polleria-gordo-pruebas.bryamcj.workers.dev')
$ErrorActionPreference = 'Stop'
$seg = Read-Host 'Clave de envío (CLAVE_ENVIO)' -AsSecureString
$clave = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($seg))
$cab = @{ Authorization = "Bearer $clave" }

function Enviar($ruta, $cuerpo) {
  try {
    $r = Invoke-WebRequest -Uri "$Url$ruta" -Method Post -Headers $cab -ContentType 'text/plain; charset=utf-8' -Body ([Text.Encoding]::UTF8.GetBytes($cuerpo)) -UseBasicParsing
    "{0,-12} {1} -> {2}" -f $ruta, $r.StatusCode, $r.Content
  } catch {
    $c = $_.Exception.Response.StatusCode.value__
    "{0,-12} {1} -> {2}" -f $ruta, $c, $_.ErrorDetails.Message
  }
}

Enviar '/api/latido' ''
Enviar '/api/notificacion' 'Yape! PRUEBA CELULAR te envió un pago por S/ 0.10. El cód. de seguridad es: 000'
Enviar '/api/notificacion' 'Recibiste un Plin de S/ 0.20 de PRUEBA CELULAR'
Enviar '/api/notificacion' 'Yapeaste S/ 5 a alguien'   # debe salir «Ignorado» (422): es un pago enviado
Write-Host "`nMarca los pagos 'PRUEBA CELULAR' como «no es de la pollería» en la página."
