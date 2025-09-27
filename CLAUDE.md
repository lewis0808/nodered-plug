# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project Overview

Node-RED is a low-code programming tool for event-driven applications. The codebase is organized as a monorepo with multiple Node.js packages under the `@node-red` scope.

## Architecture

The project consists of 6 core modules:

- **node-red** - Main module that integrates all components
- **@node-red/runtime** - Core runtime engine for executing flows
- **@node-red/editor-api** - Express application serving the editor and Admin HTTP API  
- **@node-red/editor-client** - Client-side editor application (JavaScript/CSS)
- **@node-red/registry** - Node registry management
- **@node-red/nodes** - Default core nodes (inject, debug, function, etc.)
- **@node-red/util** - Common utilities shared across modules

All modules are located in `packages/node_modules/` directory.

## Package Structure Details

### `packages/node_modules/@node-red/`
The core Node-RED modules under the `@node-red` scope:

#### **editor-api/**
Express-based web server providing the REST API for the Node-RED editor and admin interface.
- `lib/admin/` - Admin API endpoints (flows, nodes, settings, diagnostics)
- `lib/auth/` - Authentication and authorization (users, tokens, permissions, strategies)
- `lib/editor/` - Editor-specific APIs (UI, themes, projects, credentials, SSH keys)
- Main entry point for all HTTP API functionality

#### **editor-client/**
Complete client-side editor application - the web-based visual flow editor users interact with.
- `src/js/` - JavaScript source files for editor functionality
- `src/sass/` - SCSS stylesheets for editor UI styling  
- `src/images/` - UI icons and graphics
- `src/tours/` - Interactive user onboarding tours
- `public/red/` - Built/compiled editor assets served to browsers
- `locales/` - Internationalization files for editor UI (10 languages)
- `types/` - TypeScript definitions for Node.js and Node-RED APIs

#### **nodes/**
Default set of core nodes that ship with Node-RED installation.
- `core/common/` - Essential nodes (inject, debug, catch, complete, junction, link, comment)
- `core/function/` - Logic and data manipulation (function, switch, change, range, template, delay, trigger, exec, rbe)
- `core/network/` - Network communication (HTTP, MQTT, WebSocket, TCP, UDP, TLS, proxy)
- `core/parsers/` - Data format conversion (JSON, XML, CSV, HTML, YAML)
- `core/sequence/` - Flow control (split, join, sort, batch)
- `core/storage/` - File system operations (file read/write, watch)
- `examples/` - Sample flows demonstrating node usage
- `icons/` - SVG icons used in the node palette

#### **registry/**
Node package management system - handles loading, installing, and managing nodes.
- `lib/registry.js` - Core registry functionality for node management
- `lib/installer.js` - NPM package installation and removal
- `lib/loader.js` - Dynamic loading of node modules
- `lib/library.js` - Flow and configuration library management
- `lib/plugins.js` - Plugin system support
- `lib/externalModules.js` - External module dependency tracking

#### **runtime/**
Core execution engine that runs Node-RED flows.
- `lib/flows/` - Flow execution engine (Flow.js, Group.js, Subflow.js)
- `lib/nodes/` - Node lifecycle management and credentials handling
- `lib/api/` - Internal runtime APIs
- `lib/storage/` - Data persistence layer
- `lib/library/` - Built-in flow examples and templates
- `lib/multiplayer/` - Collaborative editing support
- `lib/telemetry/` - Usage metrics and diagnostics

#### **util/**
Shared utility functions used across all Node-RED modules.
- `lib/events.js` - Event handling utilities
- `lib/i18n.js` - Internationalization support
- `lib/log.js` - Logging framework
- `lib/util.js` - Common helper functions
- `lib/exec.js` - Process execution utilities
- `lib/hooks.js` - Plugin hook system

### `packages/node_modules/node-red/`
Main integration module that orchestrates all other components.
- `red.js` - Primary entry point and application bootstrap
- `lib/red.js` - Core application logic and module coordination  
- `settings.js` - Default configuration settings
- `bin/` - Command-line interface scripts

## Development Commands

### Building and Testing
- `npm run build` - Full production build (concat, uglify, sass)
- `npm run build-dev` - Development build (no minification)
- `npm run dev` - Development mode with file watching and auto-restart
- `npm test` or `grunt` - Run full test suite with coverage
- `npm run test-core` - Test only core runtime code
- `npm run test-nodes` - Test only core nodes  
- `npm run test-ui` - Run UI tests (requires additional dependencies)

### Individual Grunt Tasks
- `grunt build` - Build editor client assets
- `grunt jshint:editor` - Lint editor JavaScript
- `grunt jshint:tests` - Lint test files
- `grunt simplemocha:all` - Run all unit tests
- `grunt nyc:all` - Run tests with coverage
- `grunt docs` - Generate API documentation

### Running Node-RED
- `npm start` - Start Node-RED with default settings
- `node packages/node_modules/node-red/red.js` - Direct execution

## Code Organization

### Editor Client Structure
The editor is built from source files in `packages/node_modules/@node-red/editor-client/src/`:
- `js/` - JavaScript source files (concatenated into single file)
- `sass/` - SCSS stylesheets compiled to CSS
- `images/`, `icons/` - Static assets
- `vendor/` - Third-party libraries (jQuery, D3, ACE editor, etc.)

### Core Nodes
Located in `packages/node_modules/@node-red/nodes/core/`:
- `common/` - Basic nodes (inject, debug, complete, catch, etc.)
- `function/` - Logic nodes (function, switch, change, template, etc.) 
- `network/` - Network nodes (http, websocket, mqtt, tcp, udp)
- `parsers/` - Data format nodes (JSON, XML, CSV, HTML, YAML)
- `sequence/` - Flow control nodes (split, join, sort, batch)
- `storage/` - File system nodes (file in/out, watch)

### Testing Structure
- Unit tests in `test/unit/` mirror the package structure
- Node tests in `test/nodes/` test core node functionality
- UI tests in `test/editor/` for browser automation testing

## Build Process

The build system uses Grunt and performs these steps:
1. Clean previous build artifacts
2. Lint JavaScript files
3. Concatenate editor source files in specific order
4. Copy static assets and vendor libraries  
5. Compile SASS to minified CSS
6. Uglify/minify JavaScript for production
7. Attach Apache license headers

## Development Standards

- 4-space indentation, no tabs
- Apache license header required in all files
- JSHint for code linting
- Mocha for unit testing with NYC for coverage
- All code must pass linting and tests before merging

## Internationalization

Multi-language support with message files in `locales/` directories:
- Editor UI messages in `@node-red/editor-client/locales/`
- Runtime messages in `@node-red/runtime/locales/`
- Node messages in `@node-red/nodes/locales/`

## Key Dependencies

- **Express** - Web server framework
- **JSONata** - Query/transformation language
- **MQTT.js** - MQTT client
- **WebSocket** - Real-time communication
- **jQuery** - DOM manipulation in editor
- **D3** - Data visualization
- **ACE Editor** - Code editor component

## 完整架构分析和修改指南

### 🏗️ **核心架构概览**

```
node-red/
├── packages/node_modules/     # 核心模块包
│   ├── @node-red/            # 核心功能模块
│   └── node-red/              # 主集成模块
├── test/                      # 测试文件
├── scripts/                   # 构建脚本
└── Gruntfile.js              # 构建配置
```

### 📦 **核心模块详解**

#### 1. **@node-red/editor-client** - 前端编辑器
**负责**：整个Web界面的前端代码
```
src/
├── js/                       # JavaScript源码
│   ├── ui/                   # UI组件
│   │   ├── view.js           # 工作区视图
│   │   ├── tab-help.js       # 帮助标签
│   │   ├── deploy.js         # 部署按钮
│   │   ├── palette.js        # 节点面板
│   │   └── sidebar.js        # 侧边栏
│   ├── settings.js           # 设置管理
│   └── main.js               # 主入口
├── sass/                     # SCSS样式文件
├── images/                   # 图片资源
├── tours/                    # 新手引导
├── locales/                  # 多语言文件
└── templates/
    └── index.mst             # HTML模板
```

#### 2. **@node-red/editor-api** - 后端API服务器
**负责**：Web服务器和REST API
```
lib/
├── editor/
│   ├── theme.js              # 主题配置(页面标题)
│   ├── ui.js                 # UI路由
│   └── index.js              # 编辑器路由
├── admin/                    # 管理API
└── auth/                     # 认证模块
```

#### 3. **@node-red/runtime** - 运行时引擎
**负责**：流程执行、节点管理
```
lib/
├── flows/                    # 流程执行引擎
├── nodes/                    # 节点管理
├── api/                      # 内部API
└── storage/                  # 数据持久化
```

#### 4. **@node-red/nodes** - 默认节点
**负责**：内置节点实现
```
core/
├── common/                   # 基础节点(inject、debug等)
├── function/                 # 功能节点(function、switch等)
├── network/                  # 网络节点(http、mqtt等)
├── parsers/                  # 解析器节点
├── sequence/                 # 序列节点
└── storage/                  # 存储节点
```

#### 5. **@node-red/registry** - 节点注册管理
**负责**：节点包的加载、安装、管理

#### 6. **@node-red/util** - 共享工具
**负责**：日志、事件、国际化等共享功能

### 🎯 **常见修改场景和位置**

#### **🏷️ 界面文字和标识修改**

| 修改内容 | 文件位置 | 说明 |
|---------|----------|------|
| **页面标题** | `@node-red/editor-api/lib/editor/theme.js` | 浏览器标签页标题 |
| **控制台输出** | `@node-red/editor-client/src/js/settings.js` | 开发者控制台输出 |
| **帮助页面标签** | `@node-red/editor-client/src/js/ui/tab-help.js` | 帮助侧边栏标题 |
| **多语言文本** | `@node-red/editor-client/locales/[lang]/editor.json` | UI文本翻译 |
| **节点描述文本** | `@node-red/nodes/locales/[lang]/messages.json` | 节点相关文本 |

#### **🎨 样式和主题修改**

| 修改内容 | 文件位置 | 说明 |
|---------|----------|------|
| **CSS样式** | `@node-red/editor-client/src/sass/` | SCSS源文件 |
| **编译后样式** | `@node-red/editor-client/public/red/style.min.css` | 生产环境样式 |
| **图片资源** | `@node-red/editor-client/src/images/` | 图标、logo等 |
| **favicon** | `@node-red/editor-api/lib/editor/theme.js` | 浏览器图标 |

#### **⚙️ 功能和行为修改**

| 修改内容 | 文件位置 | 说明 |
|---------|----------|------|
| **工作区行为** | `@node-red/editor-client/src/js/ui/view.js` | 画布操作逻辑 |
| **部署功能** | `@node-red/editor-client/src/js/ui/deploy.js` | 部署按钮行为 |
| **节点面板** | `@node-red/editor-client/src/js/ui/palette.js` | 左侧节点列表 |
| **侧边栏** | `@node-red/editor-client/src/js/ui/sidebar.js` | 右侧信息面板 |

#### **🔧 新增节点**

| 修改内容 | 文件位置 | 说明 |
|---------|----------|------|
| **节点HTML** | `@node-red/nodes/core/[category]/[node].html` | 节点UI配置 |
| **节点逻辑** | `@node-red/nodes/core/[category]/[node].js` | 节点服务端逻辑 |
| **节点图标** | `@node-red/nodes/icons/` | 节点图标文件 |
| **示例流程** | `@node-red/nodes/examples/[category]/` | 示例JSON文件 |

### 🔄 **构建和开发流程**

#### **关键命令**
```bash
npm run build          # 生产构建
npm run build-dev       # 开发构建  
npm run dev            # 开发模式(监听文件变化)
npm start              # 启动Node-RED
npm test               # 运行测试
```

#### **构建系统**
- **Grunt**: 主构建工具 (`Gruntfile.js`)
- **SASS**: 样式编译
- **Uglify**: JavaScript压缩
- **Mustache**: HTML模板引擎

### 📝 **修改最佳实践**

#### **1. 文本修改优先级**
1. **@node-red/editor-api/lib/editor/theme.js** - 页面标题
2. **@node-red/editor-client/src/js/ui/*.js** - 界面逻辑中的文本
3. **@node-red/editor-client/locales/** - 多语言文本

#### **2. 样式修改优先级**  
1. **src/sass/** - 修改SCSS源文件
2. 运行 `npm run build-dev` 重新编译
3. 避免直接修改 `public/` 下的编译文件

#### **3. 开发建议**
- 使用 `npm run dev` 进行开发，自动重载
- 修改后需要重启服务器才能看到后端更改
- 前端更改通常可以刷新页面查看

### 🎯 **重要文件说明**

#### **模板文件**
- `@node-red/editor-client/templates/index.mst` - 主HTML模板，使用Mustache语法渲染

#### **主题系统**
- `@node-red/editor-api/lib/editor/theme.js` - 控制页面标题、图标、样式等核心视觉元素
- 支持通过 `settings.js` 配置文件进行自定义主题配置

#### **前端入口**
- `@node-red/editor-client/src/js/main.js` - 前端应用主入口
- `@node-red/editor-client/src/js/settings.js` - 前端设置和初始化逻辑



# 需求开发
现在呢，我已经写了一个利用C++的插件，以他来订阅OPCUA从而抛弃原来的IIOT-OPCUA插件，然后在将数据广播出去，当节点数据发生变化的时候，他会以json的格式：
```json
    {
    "nodeId": "ns=2;i=1001",
    "value": "25.6",
    "type": "Float",
    "timestamp": 1735308000000,
    "status": "Good"
    }
```
- 字段详细说明：

| 字段        | 类型   | 说明                       | 示例                                    |
| ----------- | ------ | -------------------------- | --------------------------------------- |
| `nodeId`    | string | OPC UA 节点标识符          | `"ns=2;i=1001"`, `"ns=1;s=Temperature"` |
| `value`     | string | 节点值（统一转换为字符串） | `"25.6"`, `"true"`, `"Hello"`           |
| `type`      | string | OPC UA 数据类型            | `"Float"`, `"Boolean"`, `"String"`      |
| `timestamp` | number | Unix 时间戳（毫秒）        | `1735308000000`                         |
| `status`    | string | 节点状态                   | `"Good"`, `"Bad"`, `"Uncertain"`        |

- 支持的数据类型转换：

| OPC UA 类型  | type 字段值     | value 示例               | JS 解析建议         |
| ------------ | --------------- | ------------------------ | ------------------- |
| UA_BOOLEAN   | `"Boolean"`     | `"true"`, `"false"`      | `value === "true"`  |
| UA_SBYTE     | `"SByte"`       | `"-128"`                 | `parseInt(value)`   |
| UA_BYTE      | `"Byte"`        | `"255"`                  | `parseInt(value)`   |
| UA_INT16     | `"Int16"`       | `"-32768"`               | `parseInt(value)`   |
| UA_UINT16    | `"UInt16"`      | `"65535"`                | `parseInt(value)`   |
| UA_INT32     | `"Int32"`       | `"-2147483648"`          | `parseInt(value)`   |
| UA_UINT32    | `"UInt32"`      | `"4294967295"`           | `parseInt(value)`   |
| UA_INT64     | `"Int64"`       | `"-9223372036854775808"` | `BigInt(value)`     |
| UA_UINT64    | `"UInt64"`      | `"18446744073709551615"` | `BigInt(value)`     |
| UA_FLOAT     | `"Float"`       | `"25.600000"`            | `parseFloat(value)` |
| UA_DOUBLE    | `"Double"`      | `"25.6000000000"`        | `parseFloat(value)` |
| UA_STRING    | `"String"`      | `"Hello World"`          | `value`             |
| 不支持的类型 | `"Unsupported"` | `"[Unsupported Type]"`   | -                   |

开发说明：
- 请你开发一个Tagget节点：
    - 第一页：能够填写节点需要的nodeId（可以填写多个）
    - 第二页：连接TCP服务器的IP和端口号

- /home/lewis/Desktop/work/Plug/node-red/packages/node_modules/@node-red/nodes/core/common在这个路径下开发
