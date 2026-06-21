# MarketMind 项目交接文档

版本：V2.0  
更新时间：2026-06-19  
适用对象：后续长期开发、联调、排障、功能延续

## 1. 项目概述

MarketMind 是一个“市场结构分析平台”，核心不是价格预测，而是识别：

- 谁在赚钱
- 谁在亏损
- 谁在承压
- 谁即将被迫行动

项目当前已经进入“真实数据驱动”阶段，原则上不再使用 mock / demo / fallback 行情。

## 2. 当前已完成内容

### 前端

- `apps/web` 已完成基础页面框架
- 已实现顶部导航、左侧边栏、主工作区、右侧洞察栏
- 已完成实时 K 线卡片的基础布局
- 已完成币种切换：
  - BTCUSDT
  - ETHUSDT
  - SOLUSDT
- 已完成周期切换：
  - 1m
  - 15m
  - 1h
  - 4h
  - 1d
- 已完成实时连接状态展示
- 已完成 K 线悬浮交互基础版本
- 已加入页面版本号标识，便于识别是否是新构建

### 后端

- `apps/api` 已存在 FastAPI 服务
- 已有 Binance Client
- 已有 Binance Stream Runner
- 已有实时 hub
- 已有市场、分析、复盘、回测等路由基础

### 文档

- 已建立 `DOC/` 目录
- 已将项目相关文档集中在 `DOC/`
- 已生成开发文档、项目管理文档、项目交接文档

## 3. 当前真实数据方案

### 数据原则

- 唯一数据源：Binance REST + Binance WebSocket
- 禁止：
  - 本地随机数据
  - mock 数据
  - demo 数据
  - sample 数据
  - fallback 模拟行情

### 当前实现思路

前端不再直接依赖 Binance 直连，而是：

1. 浏览器请求本机前端
2. 前端同源路由转发到后端
3. 后端再去请求 Binance
4. 前端展示真实数据

这样做的目的：

- 减少浏览器对外部域名直连的不稳定性
- 保持真实数据源不变
- 后续便于统一做缓存、重试和日志

## 4. 当前架构

### 前端

- `apps/web/src/app/page.tsx`
- `apps/web/src/app/analysis/page.tsx`
- `apps/web/src/components/realtime-kline-chart.tsx`
- `apps/web/src/lib/api.ts`
- `apps/web/src/app/globals.css`

### 后端

- `apps/api/src/marketmind_api/main.py`
- `apps/api/src/marketmind_api/core/config.py`
- `apps/api/src/marketmind_api/services/binance.py`
- `apps/api/src/marketmind_api/services/binance_stream.py`
- `apps/api/src/marketmind_api/services/realtime_hub.py`
- `apps/api/src/marketmind_api/routes/realtime.py`
- `apps/api/src/marketmind_api/routes/binance.py`

### 新增前端同源代理

- `apps/web/src/app/api/binance/klines/route.ts`

## 5. 关键配置

### 后端环境

- `ENABLE_BINANCE_STREAMS=true`
- `websockets` 已加入依赖
- Binance REST / WebSocket 地址默认使用官方地址

### 启动要求

后端必须先启动，否则前端会显示“连接失败”。

建议顺序：

1. 启动 PostgreSQL / Redis
2. 启动 `apps/api`
3. 启动 `apps/web`

### 当前验证结果

- 后端 `/api/health` 可返回正常结果
- 后端 `/api/binance/klines` 可返回真实 Binance 历史数据
- `apps/web` 构建已通过

## 6. 当前问题与现状

### 6.1 最大问题

谷歌浏览器中，K 线图仍可能出现：

- “正在连接”
- “Failed to fetch”
- 历史数据查询失败

这意味着：

- 页面本身已加载
- 但 K 线数据链路在 Chrome 环境里没有稳定恢复

### 6.2 已做过的排查

- 直接 Binance 直连
- 本机 API 代理
- Next 同源代理
- Build 版本号防缓存

### 6.3 当前判断

问题更偏向于：

- 浏览器缓存
- 运行中的旧包
- 页面刷新后未真正切换到最新构建
- Chrome 对当前实时链路的稳定性不佳

但从源码和服务端验证看：

- 代码已经切到真实 Binance 数据
- 服务端代理路由已可返回真实 K 线

## 7. 当前 K 线交互状态

已做：

- 鼠标悬浮高亮蜡烛
- 鼠标十字线
- 鼠标价格线
- 右侧价格刻度
- 量柱显示

已尝试做但需要继续验证：

- 悬浮框样式进一步简化
- 右侧价格轴在各种布局下不被遮挡
- 浏览器缓存失效后效果是否与源码一致

## 8. 运行命令

### 前端

```bash
cd apps/web
npm run build
npm run dev
```

### 后端

```bash
cd apps/api
uvicorn marketmind_api.main:app --host 127.0.0.1 --port 8000 --app-dir src
```

### 初始化建议

```bash
python -m marketmind_api.scripts.setup_local --bootstrap-latest
python -m marketmind_api.scripts.setup_local --start-time 2026-06-01T00:00:00+00:00 --end-time 2026-06-19T00:00:00+00:00
```

## 9. 接手时优先检查项

1. 后端 `8000` 是否正常启动
2. `http://127.0.0.1:8000/api/binance/klines?symbol=BTCUSDT&interval=15m&limit=1` 是否返回真实数据
3. `http://localhost:3000/api/binance/klines?symbol=BTCUSDT&interval=15m&limit=1` 是否能同源返回
4. Chrome 是否拿到最新构建
5. 页面头部 `Build` 版本号是否变化

## 10. 推荐后续开发顺序

### 第一优先级

- 彻底稳定 Chrome 中的 K 线真实数据显示
- 确认前端只依赖同源代理，不再直接碰外部域名

### 第二优先级

- 继续优化 K 线交互
- 压缩悬浮框信息
- 让右侧价格轴更像交易所

### 第三优先级

- 扩展市场结构洞察
- 补齐 Agent 联动
- 补齐策略、回测、模拟交易、复盘中心

## 11. 结论

当前项目的核心方向已经明确：

- 数据源必须是真实 Binance
- 前端布局已进入可持续迭代状态
- 后端代理层已经具备真实数据能力

但在 Chrome 中，K 线显示链路仍未稳定闭环，后续接手时应优先解决这一点，再继续做视觉与交互细化。
