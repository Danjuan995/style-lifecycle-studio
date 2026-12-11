# Style Lifecycle Studio — 款式生命周期采集与起量预测工作台

本地仓库销售特征工程 + 起量概率预测（`P(t+1)` / `P(t+1..t+7)`）+ 人工生命周期事件采集 + 抖音/行业大盘多源特征融合工作台。

## 安全架构说明
- 本仓库**不包含任何明文数据库或销售原始明细**（`.gitignore` 已严格排除 `data/`、`*.db`、`*.pkl`、`.env`）。
- 外网静态展示版使用 **PBKDF2-SHA256 (200,000 次迭代) + AES-256-GCM + Gzip** 对 Top 100 轻量数据快照加密为 `frontend/public/snapshot.enc.json`，仅在浏览器输入访问口令后于内存中实时解密。

## 本地完整引擎启动（含全量 3,000+ 款与实时重训）
```powershell
.\start.ps1
```
- 后端 API：`http://127.0.0.1:8010`
- 前端页面：`http://127.0.0.1:5178`

## 更新外网加密快照并自动部署
```powershell
$env:SNAPSHOT_PASSCODE = "你的访问口令"
.\.venv\Scripts\python.exe backend\export_snapshot.py 100
node scripts\encrypt-snapshot.mjs
git add frontend/public/snapshot.enc.json
git commit -m "chore: refresh encrypted Top-100 lifecycle snapshot"
git push
```
推送到 `main` 分支后：
- **GitHub Pages** 会自动构建并更新外网访问页面（`.github/workflows/pages.yml`）。
- 若需同步部署到自有服务器/域名（如 `*.danjuan.xyz`），在仓库 **Settings → Secrets → Actions** 中配置 `SERVER_HOST`、`SERVER_USER`、`SERVER_TARGET_DIR`、`SERVER_SSH_KEY`、`SERVER_KNOWN_HOSTS`，然后手动触发 `Deploy to Custom Server` 即可。
