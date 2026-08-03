# Minimal static file server for Lift (no Node/Python required).
# Usage:  powershell -ExecutionPolicy Bypass -File tools\serve.ps1 [-Port 8123]
param(
  [int]$Port = 8123,
  [string]$Root = (Split-Path -Parent $PSScriptRoot)  # project root
)

$mime = @{
  '.html' = 'text/html; charset=utf-8'
  '.css'  = 'text/css; charset=utf-8'
  '.js'   = 'text/javascript; charset=utf-8'
  '.json' = 'application/json'
  '.svg'  = 'image/svg+xml'
  '.png'  = 'image/png'
  '.ico'  = 'image/x-icon'
  '.md'   = 'text/plain; charset=utf-8'
  '.webmanifest' = 'application/manifest+json'
}

$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Host "Lift is running at http://localhost:$Port/  (Ctrl+C to stop)"

$rootFull = (Resolve-Path $Root).Path
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($path)) { $path = 'index.html' }
    $file = Join-Path $rootFull $path
    $fileFull = try { (Resolve-Path $file -ErrorAction Stop).Path } catch { $null }
    # Serve only files inside the project root.
    if ($fileFull -and $fileFull.StartsWith($rootFull) -and (Test-Path $fileFull -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($fileFull)
      $ext = [IO.Path]::GetExtension($fileFull).ToLower()
      if ($mime.ContainsKey($ext)) { $ctx.Response.ContentType = $mime[$ext] }
      $ctx.Response.ContentLength64 = $bytes.Length
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else {
      $ctx.Response.StatusCode = 404
      $msg = [Text.Encoding]::UTF8.GetBytes('404 Not Found')
      $ctx.Response.OutputStream.Write($msg, 0, $msg.Length)
    }
    $ctx.Response.Close()
  }
} finally {
  $listener.Stop()
}
