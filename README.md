# Kingwork

个人 AI 工作智能体（Web）。目标见 `KINGWORK_V1.md`。

## 当前进度

- ✅ Step 1：网页空壳
- ✅ Step 2：模型与 API 设置 + 测试连接
- ✅ Step 3：对话页真实聊天
- ✅ Step 4：数据连接融合 + 左下角 ERP 登录
- ✅ Step 5：会话 Token 可拉 customers/orders（无独立列表页，只走对话问数）
- ✅ Step 6：对话 tool-calling（erp_get_me / list_customers / list_orders）
- ✅ Step 7：远程 MCP + **多连接器管理**（对标 Lingee 企业自建连接器）
- ✅ Step 8：Lark 国际版中台脚手架（`kingwork-lark-mcp`）

## 启动

### Kingwork

```bash
cd /Users/kingdee/Documents/cursor/kingwork
npm install
npm run dev
```

http://127.0.0.1:5173

### mini_erp（Step 4 需要）

```bash
cd /Users/kingdee/Documents/cursor/mini_erp
source .venv/bin/activate
python -m app.main
```

http://127.0.0.1:8787

## Step 4 怎么验

1. 启动 mini_erp（`8787`）
2. **设置 → 数据连接**：只保存 / 测试 ERP 融合地址（系统级）
3. 点 **左下角头像** → 选 sales1 · 华东 → 登录
4. 侧栏显示当前 ERP 用户；换 sales2 再登录即换人

本地键：

- `kingwork.erpConnection`：ERP Base URL（融合）
- `kingwork.erpSession`：左下角登录会话
- `kingwork.mcpConnectors`：多 MCP 连接器列表（会从旧键 `kingwork.mcpConnection` 自动迁移）

## 业务数据约定

不提供独立「业务数据」页；客户/订单只通过 **新任务对话** 用 ERP 工具查询（会话 Token + 服务端数据权限）。

## Step 6 怎么验

1. 配置模型 API，并启动 mini_erp
2. 左下角登录 **sales1** → 新任务问：「我有哪些客户？」
3. 对话中应出现工具调用条（`erp_list_customers`），回复仅为华东客户
4. 退出改登 **sales2**，同句再问 → 应为华南，与 sales1 不同
5. 未登录时提问 → 提示先登录

## 连接器管理（对标 Lingee）

企业 Lingee 做法：登记一台已部署的 MCP（Streamable HTTP + Bearer/Headers）→ 测试拉工具 → 智能体调用。  
Kingwork 个人版同构，无审批流。

### 登记 kingwork-mcp（样板）

1. **设置 → 连接器管理** →「添加 kingwork-mcp 模板」
2. Token 从 `kingwork-mcp/.env` 的 `MCP_AUTH_TOKEN` 复制
3. **测试连接并保存** → 应看到 `ping` / `echo`
4. 勾选启用（或点「测通并启用」）
5. 对话问：「ping 一下远程 MCP」→ 工具名形如 `mcp_kingwork_ping`

远端默认：`http://124.221.158.110:3100/mcp`

### 登记 Lark 国际（多用户中台）

**不要**把 Lark AppSecret / UAT 填进 Kingwork。全员共用一条连接器（URL + `MCP_AUTH_TOKEN`）；每人用 ERP 登录后绑定自己的 Lark。

仓库：[`../kingwork-lark-mcp`](../kingwork-lark-mcp)

1. 按中台文档在 **open.larksuite.com** 建应用、开权限、配回调、发布  
2. 启动 multi_user 中台（例：`http://124.221.158.110:3200` 或本机 `:3200`）  
3. Kingwork 左下角登录 ERP → **设置 → 连接器管理 → 添加 Lark 模板**  
   - URL：`http://…:3200/mcp`（默认模板已指向公网样例）  
   - Bearer：中台共享 `MCP_AUTH_TOKEN`（不是个人 UAT）  
4. 在连接器或用户菜单 **绑定 Lark**（打开 OAuth 弹窗）→ 状态变为「已绑定」  
5. **测通并启用** → 对话调用 `mcp_lark_…`；未绑定会提示绑定，不会静默失败  

协议要点：连接器勾选「按登录用户绑定」后，每次 MCP 请求自动带 `X-Kingwork-User-Id: <ErpSession.identity.id>`。换账号后视野随用户变。未绑定返回 HTTP 403，`error` 为 `user_not_bound`（现有 Lark 中台的 `lark_not_bound` 同样会弹出绑定）。钉钉、企微等新中台沿用这套 `/oauth/*`，在连接器里勾选即可，不必再改 Kingwork。

开发期 Vite 代理：

- `/kingwork-mcp-proxy` → 转发 MCP initialize / tools/list / tools/call  
- `/kingwork-oauth-proxy` → 转发中台 `/oauth/status|start|unbind`（携带 Bearer，`start` 用 `redirect:manual` 取 Location 再 `window.open`）。旧路径 `/kingwork-lark-oauth-proxy` 仍可用。

运维：[OPS.md](../kingwork-lark-mcp/docs/OPS.md)

## 下一步

越权 403 按 ID 工具；Lark 中台生产 HTTPS 与公网部署。
