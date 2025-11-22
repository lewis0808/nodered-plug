Node-RED 完整架构图（5大组件）
┌─────────────────────────────────────────────────────────────────┐
│                                                                 │
│                    node-red (主入口包)                          │
│                                                                 │
│  ┌───────────────────────────────────────────────────────┐     │
│  │  red.js (启动脚本)                                     │     │
│  │  ├─ 解析命令行参数                                     │     │
│  │  ├─ 创建 HTTP 服务器                                   │     │
│  │  ├─ 初始化所有组件                                     │     │
│  │  └─ 启动应用                                          │     │
│  └───────────────────────────────────────────────────────┘     │
│                                                                 │
│  ┌───────────────────────────────────────────────────────┐     │
│  │  lib/red.js (核心模块)                                │     │
│  │                                                        │     │
│  │  module.exports = {                                   │     │
│  │    init: function() {                                 │     │
│  │      runtime.init(...)     ◄──┐                       │     │
│  │      api.init(...)         ◄──┼──┐                    │     │
│  │      // 设置 coreNodesDir ◄──┼──┼──┐                 │     │
│  │    },                          │  │  │                │     │
│  │    start: function() {         │  │  │                │     │
│  │      runtime.start()           │  │  │                │     │
│  │      api.start()               │  │  │                │     │
│  │    }                           │  │  │                │     │
│  │  }                             │  │  │                │     │
│  └────────────────────────────────┼──┼──┼────────────────┘     │
│                                   │  │  │                      │
└───────────────────────────────────┼──┼──┼──────────────────────┘
                                    │  │  │
        ┌───────────────────────────┘  │  │
        │                              │  │
        ▼                              │  │
┌──────────────────┐                   │  │
│ @node-red/       │                   │  │
│ runtime          │                   │  │
│                  │                   │  │
│ • 流程执行引擎    │                   │  │
│ • 消息路由       │                   │  │
│ • 节点实例管理    │                   │  │
│ • 上下文存储     │                   │  │
│ • 事件系统       │                   │  │
└──────────────────┘                   │  │
                                       │  │
        ┌──────────────────────────────┘  │
        │                                 │
        ▼                                 │
┌──────────────────┐                      │
│ @node-red/       │                      │
│ editor-api       │                      │
│                  │                      │
│ • REST API       │                      │
│ • WebSocket      │                      │
│ • 认证授权       │                      │
│ • 静态资源服务    │                      │
└──────┬───────────┘                      │
       │                                  │
       │ 提供                              │
       ▼                                  │
┌──────────────────┐                      │
│ @node-red/       │                      │
│ editor-client    │                      │
│                  │                      │
│ • 前端界面       │                      │
│ • 可视化编辑器    │                      │
└──────────────────┘                      │
                                          │
        ┌─────────────────────────────────┘
        │
        ▼
┌──────────────────┐
│ @node-red/       │
│ nodes            │
│                  │
│ • 核心节点库     │
│ • inject         │
│ • debug          │
│ • function       │
│ • http           │
│ • mqtt           │
│ • ...            │
└──────────────────┘

@node-red 四大组件关系图
┌─────────────────────────────────────────────────────────────┐
│                      Node-RED 架构                           │
└─────────────────────────────────────────────────────────────┘

浏览器端                          服务器端
┌──────────────┐                ┌──────────────┐
│              │                │              │
│ 1️⃣ editor-   │◄──HTTP/WS────►│ 2️⃣ editor-   │
│   client     │                │   api        │
│              │                │              │
│ (前端界面)    │                │ (后端API)    │
│              │                │              │
│ • 可视化编辑器 │                │ • RESTful API│
│ • 拖拽节点    │                │ • WebSocket  │
│ • 配置表单    │                │ • 认证授权   │
│              │                │              │
└──────┬───────┘                └──────┬───────┘
       │                               │
       │ 使用节点的                     │ 注册节点
       │ HTML定义                       │ JS定义
       │                               │
       ▼                               ▼
┌──────────────────────────────────────────────┐
│                                              │
│         3️⃣ @node-red/nodes                   │
│                                              │
│         (节点定义库)                          │
│                                              │
│  ┌────────────┬────────────┬────────────┐   │
│  │ inject     │ function   │ http-req   │   │
│  ├────────────┼────────────┼────────────┤   │
│  │ .html      │ .html      │ .html      │   │
│  │ .js        │ .js        │ .js        │   │
│  └────────────┴────────────┴────────────┘   │
│                                              │
│  ┌────────────┬────────────┬────────────┐   │
│  │ mqtt       │ debug      │ switch     │   │
│  ├────────────┼────────────┼────────────┤   │
│  │ .html      │ .html      │ .html      │   │
│  │ .js        │ .js        │ .js        │   │
│  └────────────┴────────────┴────────────┘   │
│                                              │
└──────────────┬───────────────────────────────┘
               │
               │ 节点运行时
               │ 执行逻辑
               ▼
┌──────────────────────────────────────────────┐
│                                              │
│         4️⃣ @node-red/runtime                 │
│                                              │
│         (运行时引擎)                          │
│                                              │
│  • 流程执行                                   │
│  • 消息路由                                   │
│  • 节点实例管理                               │
│  • 上下文存储                                 │
│                                              │
└──────────────────────────────────────────────┘
详细工作流程
1. 启动时（节点注册）
// @node-red/runtime 启动时
// 1. 扫描 @node-red/nodes 目录
const nodes = require('@node-red/nodes');

// 2. 注册每个节点的后端逻辑
RED.nodes.registerType('inject', InjectNode);  // 来自 20-inject.js

// 3. editor-api 提供节点的 HTML 定义
app.get('/nodes/inject', (req, res) => {
  // 返回 20-inject.html 的内容
});
2. 编辑器加载时
// @node-red/editor-client 启动时
// 1. 从 editor-api 获取所有节点的 HTML 定义
$.get('/nodes/inject', function(html) {
  // 2. 加载节点的前端定义（来自 20-inject.html）
  RED.nodes.registerType('inject', {
    category: 'common',
    color: '#a6bbcf',
    icon: 'inject.svg',
    // ... 配置界面定义
  });
});

// 3. 在节点面板中显示该节点
3. 用户操作时
用户拖拽 inject 节点到画布
        ↓
editor-client 显示配置界面
(使用 20-inject.html 中的表单定义)
        ↓
用户配置并保存
        ↓
editor-client 通过 editor-api
POST /flows 保存到 flows.json
        ↓
runtime 加载流程，创建节点实例
(使用 20-inject.js 中的运行时逻辑)
        ↓
节点开始执行


节点目录结构
├── common/          # 通用节点
│   ├── 20-inject.js/html      # 手动触发
│   ├── 21-debug.js/html       # 调试输出
│   ├── 60-link.js/html        # 连接节点
│   └── 90-comment.js/html     # 注释
│
├── function/        # 逻辑处理节点
│   ├── 10-function.js/html    # Function 节点（写 JS 代码）
│   ├── 10-switch.js/html      # Switch 条件分支
│   ├── 15-change.js/html      # 修改消息
│   └── 89-delay.js/html       # 延迟
│
├── network/         # 网络节点
│   ├── 10-http.js/html        # HTTP 请求
│   ├── 21-websocket.js/html   # WebSocket
│   ├── 31-tcpin.js/html       # TCP
│   └── 05-mqtt.js/html        # MQTT
│
├── parsers/         # 数据解析节点
│   ├── 70-CSV.js/html         # CSV 解析
│   ├── 70-JSON.js/html        # JSON 解析
│   └── 70-XML.js/html         # XML 解析
│
├── sequence/        # 序列处理节点
│   ├── 17-split.js/html       # 拆分消息
│   └── 17-join.js/html        # 合并消息
│
└── storage/         # 存储节点
    └── 50-file.js/html        # 文件读写
第三方节点
除了核心节点，还可以安装第三方节点：
# 安装 OPC UA 节点（你项目中已集成）
npm install node-red-contrib-iiot-opcua

# 节点会被安装到
node_modules/node-red-contrib-iiot-opcua/
├── opcuaCompact.js
├── opcuaCompact.html
├── opcuaRead.js
├── opcuaRead.html
└── ...
完整的数据流转
1. 开发者编写节点
   ├── xxx.js    → 定义运行时逻辑
   └── xxx.html  → 定义编辑器界面

2. 节点注册到 runtime
   └── RED.nodes.registerType('node-name', NodeFunction)

3. editor-api 暴露节点定义
   └── GET /nodes/node-name → 返回 xxx.html

4. editor-client 加载节点
   ├── 在面板显示节点
   └── 提供配置界面

5. 用户使用节点
   ├── 拖拽到画布
   ├── 配置参数
   └── 部署流程

6. runtime 执行节点
   └── 调用 xxx.js 中定义的逻辑
类比你的项目
Node-RED 组件	类比到你的项目
@node-red/nodes	Django 的 app（如 app_mqtt, app_webservice）
inject.js	Django 的 views.py（后端逻辑）
inject.html	Vue 组件（前端界面）
RED.nodes.registerType()	Django 的 URL 路由注册
总结：
@node-red/nodes = 节点的"代码库"，包含所有可用的节点
editor-client = 使用 nodes 的 .html 来显示节点
runtime = 使用 nodes 的 .js 来执行节点
editor-api = 连接前后端，提供节点定义的 HTTP 接口