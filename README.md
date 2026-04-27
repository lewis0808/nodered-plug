# Node-RED 多实例管理器

本目录是 Plug Server 内置的 Node-RED 低代码运行环境。它在原生 Node-RED 之上增加了多实例管理能力，用一个管理 API 创建、启动、停止、部署和持久化多个独立的 Node-RED 实例。

每个实例拥有独立端口、`settings.js`、`flows.json` 和日志文件。实例元数据与流程内容持久化到 SQLite，`instances/` 目录作为运行时数据目录使用。

## 功能概览

- 多实例隔离：同一台机器上运行多个 Node-RED 实例。
- 端口自动分配：默认从 `BASE_PORT` 开始递增分配。
- 流程持久化：实例配置和 flows 存储到 `instances/manager.db`。
- 运行时同步：编辑器修改 `flows.json` 后自动同步回数据库。
- 管理 API：通过 REST API 创建、启动、停止、重启、部署实例。
- 日志管理：按实例和日期生成运行日志，支持 API 查询和清理。
- 前端集成：Plug Web 通过 `/node-red/api` 访问管理器，通过 `/node-red/editor/{port}` 代理编辑器。

## 目录结构

```text
node-red/
├── lib/
│   ├── manager.js             # 管理器启动入口
│   ├── api-server.js          # 实例管理 REST API
│   ├── instance-manager.js    # 实例生命周期、flows、日志管理
│   ├── db-persistence.js      # SQLite 持久化
│   └── config-persistence.js  # 旧版配置持久化兼容代码
├── packages/                  # Node-RED monorepo 包
├── public/                    # 管理器静态页面
├── instances/                 # 运行时实例目录，本地/容器中需要持久化
├── docs/                      # 补充文档
├── config.env                 # 本地默认配置
├── Dockerfile                 # 容器镜像定义
└── package.json
```

## 环境要求

- Node.js `>= 18.5`
- npm
- 可用端口：
  - 管理 API：默认 `3000`
  - Node-RED 实例：默认从 `2000` 开始

容器环境使用 `node:20-alpine`。

## 本地启动

进入目录并安装依赖：

```bash
cd node-red
npm install --legacy-peer-deps
```

启动多实例管理器：

```bash
npm run manager
```

启动后可访问：

- 管理器页面：`http://localhost:3000`
- 健康检查：`http://localhost:3000/api/health`
- API 信息：`http://localhost:3000/api/info`

也可以直接启动：

```bash
node lib/manager.js
```

## 配置说明

默认配置位于 `config.env`，环境变量优先级高于文件配置。

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `HOST` | `0.0.0.0` | 管理器和实例监听地址 |
| `API_PORT` | `3000` | 管理 API 端口 |
| `BASE_PORT` | `2000` | Node-RED 实例起始端口 |
| `INSTANCES_DIR` | `./instances` | 实例数据、SQLite、日志目录 |
| `AUTO_SAVE_INTERVAL` | `30000` | 自动保存间隔，单位毫秒 |

本地临时覆盖示例：

```bash
API_PORT=3001 BASE_PORT=4000 npm run manager
```

## Docker 运行

在项目根目录使用 docker compose 启动：

```bash
docker-compose up -d --build node-red
```

compose 中的 `node-red` 服务会：

- 构建 `./node-red/Dockerfile`
- 启动 `node lib/manager.js`
- 将 `node_red_instances` 卷挂载到 `/app/instances`
- 暴露管理 API `3000`
- 暴露实例端口范围 `2000-2300`

完整项目启动：

```bash
docker-compose up -d --build
```

Nginx 会将前端请求转发到 Node-RED：

- `/node-red/api/...` -> 管理器 `/api/...`
- `/node-red/editor/{port}/...` -> 指定端口的 Node-RED 编辑器

## 常用 API

基础地址：

```text
http://localhost:3000/api
```

### 健康检查

```bash
curl http://localhost:3000/api/health
```

### 创建实例

```bash
curl -X POST http://localhost:3000/api/instances \
  -H "Content-Type: application/json" \
  -d '{
    "name": "demo",
    "description": "测试实例"
  }'
```

可选字段：

- `port`：指定实例端口；不传则自动分配。
- `sourceType`：来源类型，默认 `custom`。
- `sourceId`：来源业务 ID。
- `creatorId`：创建人 ID。

### 查询实例

```bash
curl http://localhost:3000/api/instances
curl http://localhost:3000/api/instances/demo
```

### 启停实例

```bash
curl -X POST http://localhost:3000/api/instances/demo/start
curl -X POST http://localhost:3000/api/instances/demo/stop
curl -X POST http://localhost:3000/api/instances/demo/restart
```

实例启动后编辑器地址通常为：

```text
http://localhost:{实例端口}
```

在完整 Plug Web + Nginx 环境中使用：

```text
/node-red/editor/{实例端口}/
```

### 更新或删除实例

```bash
curl -X PUT http://localhost:3000/api/instances/demo \
  -H "Content-Type: application/json" \
  -d '{"description":"新的描述"}'

curl -X DELETE "http://localhost:3000/api/instances/demo?deleteFiles=true"
```

`deleteFiles=true` 会同时删除实例目录。

### flows 管理

读取实例 flows：

```bash
curl http://localhost:3000/api/instances/demo/flows
```

写入实例 flows：

```bash
curl -X PUT http://localhost:3000/api/instances/demo/flows \
  -H "Content-Type: application/json" \
  -d '{"flows":[]}'
```

保存运行中编辑器的当前 flows 到 SQLite：

```bash
curl -X POST http://localhost:3000/api/instances/demo/save
```

将 SQLite 中保存的 flows 部署到运行中的实例：

```bash
curl -X POST http://localhost:3000/api/instances/demo/deploy
```

### 日志

```bash
curl http://localhost:3000/api/instances/demo/logs
curl "http://localhost:3000/api/instances/demo/logs/content?lines=200"

curl -X POST http://localhost:3000/api/instances/demo/logs/clean \
  -H "Content-Type: application/json" \
  -d '{"keepDays":7}'
```

## 数据持久化

实例数据默认写入 `instances/`：

- `instances/manager.db`：实例元数据和 flows 主存储。
- `instances/{name}/settings.js`：实例启动配置，每次启动会重新生成。
- `instances/{name}/flows.json`：运行时 flows 缓存，会和数据库同步。
- `instances/logs/{name}_{date}.log`：实例运行日志。

注意：数据库是 flows 的主要持久化来源。实例启动时会从数据库恢复 `flows.json`，部署或保存后再同步回数据库。

## 开发命令

```bash
npm run manager    # 启动多实例管理器
npm start          # 启动原生 Node-RED 入口
npm run build      # 构建 Node-RED
npm run dev        # 开发构建/监听
npm test           # 运行测试
```

## 开发注意事项

- 不要把 `instances/`、`node_modules/`、日志和备份文件提交到仓库。
- 新增内置节点时，优先查看 `packages/node_modules/@node-red/nodes`。
- 管理器实例名需要唯一；前端当前会为用户实例名自动添加用户前缀。
- 修改端口后，已运行实例需要重启才能按新端口启动。
- 若部署在 Docker 中，需要确保实例端口范围被容器和反向代理覆盖。

## 常见问题

### 管理 API 无法访问

检查管理器是否启动、`API_PORT` 是否被占用：

```bash
curl http://localhost:3000/api/health
```

### 实例启动失败

优先检查：

- 实例端口是否被占用。
- `packages/node_modules/node-red/red.js` 是否存在。
- `instances/logs/` 下对应实例日志。

### flows 修改后没有生效

如果实例已经运行，调用部署接口：

```bash
curl -X POST http://localhost:3000/api/instances/{name}/deploy
```

如果是在编辑器中修改后希望保存到数据库，调用保存接口：

```bash
curl -X POST http://localhost:3000/api/instances/{name}/save
```

### Docker 中编辑器资源加载异常

确认通过 Nginx 的 `/node-red/editor/{port}/` 访问，而不是直接拼接静态资源路径。Nginx 配置会注入 `<base>` 标签来修正 Node-RED 编辑器的相对路径。

## 更多文档

- `docs/manager.md`：多实例管理器详细说明。
- `docs/API.md`：Node-RED 原生 API 说明。
- `docs/project_struct.md`：Node-RED 项目结构说明。
- `docs/node_develop.md`：节点开发说明。
