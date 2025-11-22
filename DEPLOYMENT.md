# Node-RED Manager 客户部署指南

## 一、必需文件清单

### 1. 核心代码文件
```
node-red/
├── lib/                          # 必需 - Manager 核心代码
│   ├── manager.js               # 主入口
│   ├── api-server.js            # API 服务器
│   ├── instance-manager.js      # 实例管理器
│   └── config-persistence.js    # 配置持久化
│
├── packages/                     # 必需 - Node-RED 核心包
│   └── node_modules/
│       ├── node-red/            # 主入口包
│       ├── @node-red/runtime/   # 运行时引擎
│       ├── @node-red/editor-api/# 后端 API
│       ├── @node-red/editor-client/  # 前端（已构建）
│       ├── @node-red/nodes/     # 核心节点
│       └── @node-red/util/      # 工具函数
│
├── node_modules/                 # 必需 - Manager 依赖
│   ├── express/
│   ├── fs-extra/
│   ├── dotenv/
│   └── ... (所有 dependencies)
│
├── config.env                    # 必需 - 环境配置
├── package.json                  # 必需 - 项目配置
└── package-lock.json             # 推荐 - 锁定依赖版本
```

### 2. 配置文件
```
├── config.env                    # 环境变量配置
└── instances/                    # 实例目录（可选，运行时创建）
    └── manager-config.json       # 自动生成
```

### 3. 文档文件（可选）
```
├── README.md                     # 使用说明
├── API.md                        # API 文档
└── CLAUDE.md                     # 开发文档
```

---

## 二、不需要的文件（可删除）

### 开发工具
```
❌ .git/                          # Git 仓库
❌ .gitignore                     # Git 忽略文件
❌ .gitattributes                 # Git 属性
```

### 测试文件
```
❌ test/                          # 测试代码
❌ Gruntfile.js                   # 构建工具
❌ nodemon.json                   # 开发热重载
❌ jsdoc.json                     # 文档生成
```

### 开发依赖
```
❌ node_modules/grunt*            # 构建工具
❌ node_modules/mocha/            # 测试框架
❌ node_modules/sinon/            # Mock 工具
❌ ... (所有 devDependencies)
```

### 文档和示例
```
❌ docs/                          # API 文档源码
❌ scripts/                       # 构建脚本
❌ CHANGELOG.md                   # 更新日志
❌ SECURITY.md                    # 安全政策
```

---

## 三、部署步骤

### 方式 1: 完整打包部署（推荐）

#### 步骤 1: 准备生产构建
```bash
cd /home/lewis/Desktop/work/Plug/node-red

# 1. 清理开发文件
rm -rf .git test docs scripts

# 2. 确保已构建前端资源
npm run build

# 3. 仅安装生产依赖
npm ci --omit=dev
```

#### 步骤 2: 打包
```bash
# 创建压缩包
tar -czf node-red-manager-production.tar.gz \
  lib/ \
  packages/ \
  node_modules/ \
  config.env \
  package.json \
  package-lock.json \
  README.md

# 或使用 zip
zip -r node-red-manager-production.zip \
  lib/ \
  packages/ \
  node_modules/ \
  config.env \
  package.json \
  package-lock.json \
  README.md
```

#### 步骤 3: 客户端部署
```bash
# 1. 解压
tar -xzf node-red-manager-production.tar.gz -C /opt/node-red-manager/

# 2. 配置环境
cd /opt/node-red-manager/
cp config.env.example config.env
nano config.env  # 修改配置

# 3. 启动服务
npm run manager
```

---

### 方式 2: 容器化部署（Docker）

创建 `Dockerfile`:

```dockerfile
FROM node:18-alpine

WORKDIR /app

# 复制必要文件
COPY package*.json ./
COPY lib/ ./lib/
COPY packages/ ./packages/
COPY config.env ./

# 仅安装生产依赖
RUN npm ci --omit=dev

# 暴露端口
EXPOSE 3000

# 启动命令
CMD ["npm", "run", "manager"]
```

构建和运行:
```bash
# 构建镜像
docker build -t node-red-manager:latest .

# 运行容器
docker run -d \
  -p 3000:3000 \
  -v /data/node-red-instances:/app/instances \
  --name node-red-manager \
  node-red-manager:latest
```

---

### 方式 3: 系统服务部署（Systemd）

创建服务文件 `/etc/systemd/system/node-red-manager.service`:

```ini
[Unit]
Description=Node-RED Manager Service
After=network.target

[Service]
Type=simple
User=nodered
WorkingDirectory=/opt/node-red-manager
ExecStart=/usr/bin/npm run manager
Restart=on-failure
RestartSec=10
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

启动服务:
```bash
sudo systemctl daemon-reload
sudo systemctl enable node-red-manager
sudo systemctl start node-red-manager
sudo systemctl status node-red-manager
```

---

## 四、文件大小估算

```
生产环境文件大小（已优化）:
├── packages/         ~180 MB  (Node-RED 核心)
├── node_modules/     ~200 MB  (生产依赖，去除 devDependencies)
├── lib/              ~60 KB   (Manager 代码)
├── config 等         ~10 KB
└── 总计: ~380 MB
```

---

## 五、配置说明

### config.env 配置项
```bash
# API 服务器配置
HOST=127.0.0.1          # 监听地址
API_PORT=3000           # API 端口

# Node-RED 实例配置
BASE_PORT=2000          # 实例起始端口
INSTANCES_DIR=./instances  # 实例存储目录

# 性能配置
AUTO_SAVE_INTERVAL=30000   # 自动保存间隔（毫秒）
```

---

## 六、依赖要求

### 系统要求
- **Node.js**: >= 18.5
- **操作系统**: Linux / macOS / Windows
- **内存**: 最低 512MB，推荐 2GB+
- **磁盘**: 最低 1GB 可用空间

### 网络端口
- **3000**: Manager API 端口
- **2000-2999**: Node-RED 实例端口范围（可配置）

---

## 七、验证部署

```bash
# 1. 检查服务状态
curl http://localhost:3000/health

# 2. 获取实例列表
curl http://localhost:3000/api/instances

# 3. 创建测试实例
curl -X POST http://localhost:3000/api/instances \
  -H "Content-Type: application/json" \
  -d '{"name":"test-engine","description":"测试引擎"}'

# 4. 访问 Node-RED 编辑器
# 浏览器打开: http://localhost:2000
```

---

## 八、故障排查

### 常见问题

1. **端口被占用**
   ```bash
   # 检查端口占用
   lsof -i:3000
   # 修改 config.env 中的 API_PORT
   ```

2. **权限问题**
   ```bash
   # 确保有写入权限
   chmod -R 755 /opt/node-red-manager
   chown -R nodered:nodered /opt/node-red-manager
   ```

3. **Node.js 版本不匹配**
   ```bash
   # 检查版本
   node --version
   # 升级到 Node.js 18+
   ```

4. **缺少依赖**
   ```bash
   # 重新安装依赖
   npm ci --omit=dev
   ```

---

## 九、更新升级

```bash
# 1. 备份当前版本
cp -r /opt/node-red-manager /opt/node-red-manager.backup

# 2. 停止服务
sudo systemctl stop node-red-manager

# 3. 解压新版本（覆盖除 instances/ 和 config.env 外的所有文件）
tar -xzf node-red-manager-v2.0.0.tar.gz \
  --exclude=instances \
  --exclude=config.env \
  -C /opt/node-red-manager/

# 4. 启动服务
sudo systemctl start node-red-manager
```

---

## 十、安全建议

1. **修改默认配置**
   - 修改 API_PORT 避免使用默认端口
   - 配置防火墙规则

2. **设置访问控制**
   - 使用反向代理（Nginx）
   - 配置 SSL/TLS 证书
   - 添加身份认证

3. **定期备份**
   - 备份 instances/ 目录
   - 备份 config.env 文件
   - 导出重要流程配置

4. **监控日志**
   - 定期检查服务日志
   - 监控实例运行状态
   - 设置告警通知

---

## 附录: 快速部署脚本

```bash
#!/bin/bash
# deploy.sh - 快速部署脚本

set -e

echo "Node-RED Manager 部署脚本"
echo "=========================="

# 检查 Node.js 版本
NODE_VERSION=$(node -v | cut -d'v' -f2 | cut -d'.' -f1)
if [ "$NODE_VERSION" -lt 18 ]; then
    echo "错误: 需要 Node.js 18 或更高版本"
    exit 1
fi

# 创建部署目录
DEPLOY_DIR="/opt/node-red-manager"
sudo mkdir -p $DEPLOY_DIR
sudo chown -R $USER:$USER $DEPLOY_DIR

# 解压文件
echo "解压部署包..."
tar -xzf node-red-manager-production.tar.gz -C $DEPLOY_DIR

# 进入目录
cd $DEPLOY_DIR

# 配置环境
if [ ! -f config.env ]; then
    echo "创建配置文件..."
    cat > config.env <<EOF
HOST=127.0.0.1
API_PORT=3000
BASE_PORT=2000
INSTANCES_DIR=./instances
AUTO_SAVE_INTERVAL=30000
EOF
fi

# 安装依赖（如果需要）
if [ ! -d node_modules ]; then
    echo "安装依赖..."
    npm ci --omit=dev
fi

# 创建 systemd 服务
echo "配置系统服务..."
sudo tee /etc/systemd/system/node-red-manager.service > /dev/null <<EOF
[Unit]
Description=Node-RED Manager Service
After=network.target

[Service]
Type=simple
User=$USER
WorkingDirectory=$DEPLOY_DIR
ExecStart=/usr/bin/npm run manager
Restart=on-failure
RestartSec=10
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
EOF

# 启动服务
sudo systemctl daemon-reload
sudo systemctl enable node-red-manager
sudo systemctl start node-red-manager

echo "部署完成！"
echo "服务状态: sudo systemctl status node-red-manager"
echo "访问地址: http://localhost:3000"
```

使用方法:
```bash
chmod +x deploy.sh
./deploy.sh
```
