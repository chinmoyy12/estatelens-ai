$ErrorActionPreference = "Stop"

$apiProc = Start-Process -FilePath ".\.venv\Scripts\python.exe" -ArgumentList "-m", "uvicorn", "apps.api.app.main:app", "--host", "127.0.0.1", "--port", "8000" -PassThru -WindowStyle Hidden
$webProc = Start-Process -FilePath "node" -ArgumentList "node_modules\vite\bin\vite.js", "preview", "--port", "5173", "--host", "127.0.0.1" -WorkingDirectory "apps\web" -PassThru -WindowStyle Hidden

try {
    $ready = $false
    for ($i = 0; $i -lt 45; $i++) {
        try {
            $resp = Invoke-WebRequest -Uri "http://127.0.0.1:8000/health" -UseBasicParsing -TimeoutSec 2
            $webResp = Invoke-WebRequest -Uri "http://127.0.0.1:5173/" -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200 -and $webResp.StatusCode -eq 200) {
                $ready = $true
                break
            }
        } catch {
            Start-Sleep -Seconds 1
        }
    }
    if (-not $ready) {
        throw "Backend or Web server failed to become ready within 45s"
    }
    Write-Host "API and Web preview servers are live. Running Playwright E2E + Chrome Extension suite..."
    node tests/e2e/run_e2e.mjs
    if ($LASTEXITCODE -ne 0) {
        throw "Playwright E2E suite failed with exit code $LASTEXITCODE"
    }
}
finally {
    if ($apiProc -and -not $apiProc.HasExited) { Stop-Process -Id $apiProc.Id -Force -ErrorAction SilentlyContinue }
    if ($webProc -and -not $webProc.HasExited) { Stop-Process -Id $webProc.Id -Force -ErrorAction SilentlyContinue }
}
