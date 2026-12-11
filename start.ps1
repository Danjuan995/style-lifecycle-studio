# 一键启动款式生命周期采集与起量预测工作台
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
Write-Host "Starting Backend API on http://127.0.0.1:8010 ..." -ForegroundColor Cyan
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\backend'; & '$Root\.venv\Scripts\python.exe' -m uvicorn main:app --host 127.0.0.1 --port 8010"

Write-Host "Starting Frontend Dev Server on http://127.0.0.1:5178 ..." -ForegroundColor Green
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$Root\frontend'; npm.cmd run dev"
