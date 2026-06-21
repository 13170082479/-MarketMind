# MarketMind 项目交接说明

更新时间：2026-06-21

## 当前状态

- 前端构建已恢复，`npm run build` 可以通过。
- 本地一键启动已可用，根目录启动器是 `launch-marketmind.cmd`。
- 桌面快捷方式生成器已准备好，但当前受限环境不能直接写入桌面；需要在本机环境运行一次生成器。
- 交互页面已从明显乱码和坏值中恢复，`/analysis` 页面文案已整理为“市场结构分析平台”。

## 已完成的修复

- 修复了 `apps/web/src/components/realtime-kline-chart.tsx` 的坏值、乱码和时间戳判断问题。
- 修复了 `apps/web/src/components/trade-terminal.tsx` 的 JSX 断裂和残留乱码问题。
- 将 Binance K 线接口的上游失败降级为可用空响应，避免前端直接报 502。
- 处理了 `paper/state` 在本地 SQLite 只读场景下的写入异常，避免页面被 500 错误刷屏。
- 新增本地启动脚本：
  - `launch-marketmind.cmd`
  - `apps/api/scripts/run-api-prod.cmd`
  - `apps/web/scripts/run-web-prod.cmd`
- 新增桌面快捷方式生成脚本：
  - `create-desktop-launcher.cmd`
  - `create-desktop-launcher.ps1`

## 本地启动方式

### 方式一：直接启动

```powershell
cd D:\AI_project\PRD
.\launch-marketmind.cmd
```

### 方式二：桌面快捷方式

先运行：

```powershell
cd D:\AI_project\PRD
.\create-desktop-launcher.cmd
```

成功后桌面会生成 `MarketMind.lnk`，之后可直接双击启动。

## 验证结果

- `http://127.0.0.1:8000/api/health` 返回 `200`
- `http://127.0.0.1:8000/api/paper/state?market_id=2` 返回 `200`
- `http://localhost:3000/` 返回 `200`

## 已知约束

- `DOC/MarketMind_交接文档_整理版.md` 在当前会话里无法写入，系统返回权限拒绝。
- 如果后续搬动项目目录，或更改启动器路径，需要重新生成桌面快捷方式。
- 目前一键启动面向本地桌面使用，默认使用生产启动方式，不依赖开发态热更新。

## 后续建议

1. 继续清理后端里其他可能触发只读 SQLite 的写点。
2. 视需要把桌面快捷方式做成更正式的图标和名称。
3. 如果未来改成可安装的本地程序，再考虑 Electron 或打包器方案。
