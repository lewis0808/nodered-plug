# Node-RED OPC UA Tag 节点使用文档

## 📖 概述

本文档介绍了四个用于 OPC UA 数据交互的自定义 Node-RED 节点，它们通过 TCP 协议与 C++ OPC UA 插件通信，提供了读取、写入、缓存和订阅等功能。

---

## 🔍 节点对比

| 节点 | 用途 | 连接方式 | 使用场景 | 性能特点 |
|------|------|----------|----------|----------|
| **tagget** | 主动读取节点值 | 临时连接 | 需要实时最新值，按需读取 | 每次访问服务器，数据最新但较慢 |
| **tag_cache** | 读取缓存数据 | 临时连接 | 快速获取所有节点缓存值 | 极快，但数据可能稍有延迟 |
| **tagset** | 写入节点值 | 临时连接 | 单个或批量写入节点值 | 支持单个/批量写入，即写即走 |
| **tag_subscribe** | 订阅节点变化 | 持久连接 | 实时监控关键节点状态 | 自动推送，支持批量合并 |

---

## 1️⃣ tagget - 读取节点

### 功能说明
主动读取一个或多个 OPC UA 节点的当前值，每次触发时建立临时 TCP 连接，读取完成后自动断开。

### 配置参数

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| **名称** | 字符串 | - | 节点显示名称 |
| **TCP Server IP** | 字符串 | 127.0.0.1 | OPC UA 服务器地址 |
| **Port** | 数字 | 4001 | TCP 端口号 |
| **读取节点** | 数组 | [] | 要读取的节点 ID 列表 |
| **解析数值** | 布尔值 | true | 是否自动转换为 JavaScript 类型 |
| **超时时间** | 数字 | 5000 | 请求超时时间（毫秒） |

### 使用方法

#### 配置示例
```
节点 ID 列表：
- ns=1;s=2_Code
- ns=1;s=2_DeviceCode
- ns=1;s=MotorActualSpeed
```

#### 触发方式
连接一个 `inject` 节点到 `tagget` 节点，点击注入按钮即可触发读取。

#### 输出格式

**单个节点：**
```json
{
  "nodeId": "ns=1;s=MotorActualSpeed",
  "value": 25.6,
  "type": "Float",
  "status": "Good",
  "timestamp": 1735308000000
}
```

**多个节点：**
```json
{
  "tags": {
    "ns=1;s=2_Code": {
      "value": "hello",
      "type": "String",
      "status": "Good",
      "timestamp": 1735308000000
    },
    "ns=1;s=MotorActualSpeed": {
      "value": 66.66,
      "type": "Double",
      "status": "Good",
      "timestamp": 1735308000000
    }
  }
}
```

### 典型应用场景
- ✅ 定时轮询读取关键参数
- ✅ 按需获取最新设备状态
- ✅ 触发式数据采集
- ✅ 需要确保数据实时性的场景

---

## 2️⃣ tag_cache - 读取缓存

### 功能说明
从 C++ 插件的内存缓存中快速读取所有已配置节点的值，无需访问 OPC UA 服务器，响应速度极快。

### 配置参数

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| **名称** | 字符串 | - | 节点显示名称 |
| **TCP Server IP** | 字符串 | 127.0.0.1 | OPC UA 服务器地址 |
| **Port** | 数字 | 4001 | TCP 端口号 |
| **超时时间** | 数字 | 10000 | 请求超时时间（毫秒） |
| **解析数值** | 布尔值 | true | 是否自动转换为 JavaScript 类型 |
| **缓冲区大小** | 数字 | 8192 | TCP 缓冲区大小（字节） |
| **最大数据大小** | 数字 | 10485760 | 最大接收数据大小（10MB） |

### 使用方法

#### 配置示例
```
TCP Server IP: 192.168.1.6
Port: 8888
超时时间: 10000
```

#### 触发方式
连接一个 `inject` 节点到 `tag_cache` 节点即可触发读取。

#### 输出格式
```json
{
  "tags": {
    "ns=1;s=2_Code": {
      "value": "hello2",
      "type": "String",
      "status": "Good",
      "timestamp": 1735308000000
    },
    "ns=1;s=2_DeviceCode": {
      "value": "hello",
      "type": "String",
      "status": "Good",
      "timestamp": 1735308000000
    },
    "ns=1;s=MotorActualSpeed": {
      "value": 66.66,
      "type": "Double",
      "status": "Good",
      "timestamp": 1735308000000
    }
  }
}
```

### 典型应用场景
- ✅ 快速获取所有节点的快照数据
- ✅ 高频率数据读取（减少服务器压力）
- ✅ 仪表盘数据刷新
- ✅ 数据可以容忍短暂延迟的场景

### 注意事项
⚠️ 缓存数据可能有延迟，取决于 C++ 插件的更新频率
⚠️ 返回配置文件中的所有节点，无法指定部分节点

---

## 3️⃣ tagset - 写入节点

### 功能说明
写入一个或多个 OPC UA 节点的值，支持单个写入和批量写入，使用临时 TCP 连接。

### 配置参数

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| **名称** | 字符串 | - | 节点显示名称 |
| **TCP Server IP** | 字符串 | 127.0.0.1 | OPC UA 服务器地址 |
| **Port** | 数字 | 4001 | TCP 端口号 |
| **写入节点** | 数组 | [] | Tag 配置列表（nodeId、默认值、类型） |
| **超时时间** | 数字 | 5000 | 请求超时时间（毫秒） |

### 使用方法

#### 模式 1: 使用配置 Tags + 简单 payload 覆盖值

**配置：**
```
Tag 1:
  - nodeId: ns=1;s=MotorActualSpeed
  - 默认值: （留空）
  - 类型: Double
```

**输入消息：**
```javascript
msg.payload = 32.12321;  // 简单数值
```

**效果：** 写入 `ns=1;s=MotorActualSpeed = 32.12321`

---

#### 模式 2: 使用配置 Tags 的默认值

**配置：**
```
Tag 1:
  - nodeId: ns=1;s=2_Code
  - 默认值: hello2
  - 类型: String

Tag 2:
  - nodeId: ns=1;s=2_DeviceCode
  - 默认值: hello
  - 类型: String

Tag 3:
  - nodeId: ns=1;s=MotorActualSpeed
  - 默认值: 66.66
  - 类型: Double
```

**输入消息：**
```javascript
msg.payload = "";  // 空字符串或空对象
```

**效果：** 使用配置的默认值批量写入 3 个节点

---

#### 模式 3: 完全从消息读取（动态写入）

**不配置任何 Tags**

**单个写入：**
```javascript
msg.payload = {
  nodeId: "ns=1;s=MotorActualSpeed",
  value: 100.5,
  type: "Double"
};
```

**批量写入：**
```javascript
msg.payload = [
  { value: "hello" },
  { value: "ase" },
  { value: "77.77" }
];
```

---

#### 输出格式

**单个写入成功：**
```json
{
  "success": true,
  "nodeId": "ns=1;s=MotorActualSpeed"
}
```

**批量写入成功：**
```json
{
  "success": true,
  "results": [
    { "success": true, "nodeId": "ns=1;s=2_Code" },
    { "success": true, "nodeId": "ns=1;s=2_DeviceCode" },
    { "success": true, "nodeId": "ns=1;s=MotorActualSpeed" }
  ]
}
```

**写入失败：**
```json
{
  "success": false,
  "error": "Connection timeout"
}
```

### 支持的数据类型

| OPC UA 类型 | type 字段值 | 示例值 |
|-------------|-------------|--------|
| Boolean | `"Boolean"` | `true`, `false` |
| 整数类型 | `"Int32"`, `"UInt32"`, `"Int16"`, `"UInt16"` | `100`, `-50` |
| 长整型 | `"Int64"`, `"UInt64"` | `"9223372036854775807"` |
| 浮点型 | `"Float"`, `"Double"` | `25.6`, `100.123` |
| 字符串 | `"String"` | `"Hello World"` |

### 典型应用场景
- ✅ 控制设备参数设置
- ✅ 批量配置多个节点
- ✅ 基于计算结果写入控制指令
- ✅ 用户输入值写入 PLC

---

## 4️⃣ tag_subscribe - 订阅节点

### 功能说明
订阅一个或多个 OPC UA 节点，当节点值发生变化时，C++ 插件会自动推送更新数据。支持批量合并输出。

### 配置参数

| 参数 | 类型 | 默认值 | 说明 |
|------|------|--------|------|
| **名称** | 字符串 | - | 节点显示名称 |
| **TCP Server IP** | 字符串 | 127.0.0.1 | OPC UA 服务器地址 |
| **Port** | 数字 | 4001 | TCP 端口号 |
| **订阅节点** | 数组 | [] | 要订阅的节点 ID 列表 |
| **解析数值** | 布尔值 | true | 是否自动转换为 JavaScript 类型 |
| **自动重连** | 布尔值 | true | 连接断开后是否自动重连 |
| **重连间隔** | 数字 | 5000 | 自动重连间隔时间（毫秒） |
| **批量窗口** | 数字 | 100 | 批量合并时间窗口（毫秒） |

### 使用方法

#### 配置示例
```
订阅节点：
- ns=1;s=2_Code
- ns=1;s=2_DeviceCode
- ns=1;s=MotorActualSpeed

批量窗口: 100  (100ms 内的多个变化会合并为数组输出)
```

#### 自动运行
节点部署后自动连接并开始订阅，无需手动触发。

#### 输出格式

**单个变化（100ms 内只有一个节点变化）：**
```json
{
  "payload": {
    "nodeId": "ns=1;s=MotorActualSpeed",
    "value": 25.6,
    "type": "Float",
    "status": "Good",
    "timestamp": 1735308000000
  },
  "topic": "ns=1;s=MotorActualSpeed"
}
```

**批量变化（100ms 内有多个节点变化）：**
```json
{
  "payload": [
    {
      "nodeId": "ns=1;s=2_Code",
      "value": "hello",
      "type": "String",
      "status": "Good",
      "timestamp": 1735308000000
    },
    {
      "nodeId": "ns=1;s=2_DeviceCode",
      "value": "world",
      "type": "String",
      "status": "Good",
      "timestamp": 1735308000001
    },
    {
      "nodeId": "ns=1;s=MotorActualSpeed",
      "value": 66.66,
      "type": "Double",
      "status": "Good",
      "timestamp": 1735308000002
    }
  ],
  "topic": "subscription-batch"
}
```

### 动态订阅管理

#### 添加订阅
```javascript
msg.payload = {
  action: "subscribe",
  nodeIds: ["ns=1;s=NewNode1", "ns=1;s=NewNode2"]
};
```

#### 取消订阅
```javascript
msg.payload = {
  action: "unsubscribe",
  nodeIds: ["ns=1;s=OldNode"]
};
```

### 批量窗口说明

**批量窗口 = 100ms（默认）**

```
时间轴示意：
0ms     - 收到节点 A 变化 → 启动 100ms 定时器
50ms    - 收到节点 B 变化 → 重置定时器到 150ms
80ms    - 收到节点 C 变化 → 重置定时器到 180ms
180ms   - 定时器到期 → 输出数组 [A, B, C]
```

**批量窗口 = 500ms（自定义）**

```
适用于变化较频繁的场景，减少输出次数
```

### 典型应用场景
- ✅ 实时监控关键设备状态
- ✅ 报警触发（温度、压力超限）
- ✅ 数据变化日志记录
- ✅ 实时图表更新（减少刷新次数）
- ✅ 生产线状态监控

### 注意事项
⚠️ 订阅节点会保持 TCP 长连接，请勿订阅过多节点
⚠️ 批量窗口设置过大会导致数据延迟，过小会产生大量小消息
⚠️ 断线后会自动重连，无需手动处理

---

## 🔧 TCP 协议说明

所有节点都使用 **JSON + 换行符** 的协议与 C++ OPC UA 插件通信。

### 请求格式

| Action | 说明 | 请求示例 |
|--------|------|----------|
| `read` | 单个读取 | `{"action":"read","nodeId":"ns=1;s=Code"}\n` |
| `read_batch` | 批量读取 | `{"action":"read_batch","nodeIds":["ns=1;s=Code","ns=1;s=Speed"]}\n` |
| `read_cache` | 读取缓存 | `{"action":"read_cache"}\n` |
| `write` | 单个写入 | `{"action":"write","nodeId":"ns=1;s=Code","value":"100","type":"Int32"}\n` |
| `write_batch` | 批量写入 | `{"action":"write_batch","requests":[{...}]}\n` |
| `subscribe` | 订阅节点 | `{"action":"subscribe","tags":["ns=1;s=Code"]}\n` |

### 响应格式

**成功响应：**
```json
{
  "success": true,
  "nodeId": "ns=1;s=Code",
  "value": "100",
  "type": "Int32"
}
```

**失败响应：**
```json
{
  "success": false,
  "error": "Node not found"
}
```

**推送数据（订阅）：**
```json
{
  "nodeId": "ns=1;s=Code",
  "value": "100",
  "type": "Int32",
  "timestamp": 1735308000000,
  "status": "Good"
}
```

---

## 📊 实际应用示例

### 示例 1: 定时读取设备温度

```
[inject: 每5秒] → [tagget: ns=1;s=Temperature] → [debug]
```

### 示例 2: 快速获取所有缓存数据

```
[inject: 手动触发] → [tag_cache] → [function: 处理数据] → [dashboard]
```

### 示例 3: 用户输入控制电机速度

```
[dashboard input] → [function: 构造payload] → [tagset: ns=1;s=MotorSpeed] → [debug]
```

**function 节点代码：**
```javascript
msg.payload = {
  nodeId: "ns=1;s=MotorSpeed",
  value: msg.payload,
  type: "Double"
};
return msg;
```

### 示例 4: 监控设备状态变化并记录

```
[tag_subscribe: ns=1;s=DeviceStatus] → [switch: 判断状态] → [database: 记录异常]
```

### 示例 5: 批量配置多个参数

```
[inject: 初始化参数] → [function: 构造批量数据] → [tagset: 批量写入] → [debug]
```

**function 节点代码：**
```javascript
msg.payload = [
  { value: "AUTO" },      // 对应配置的第1个Tag
  { value: "100" },       // 对应配置的第2个Tag
  { value: "50.5" }       // 对应配置的第3个Tag
];
return msg;
```

---

## ⚡ 性能优化建议

### 1. 选择合适的节点
- **实时性要求高** → 使用 `tagget`
- **高频读取** → 使用 `tag_cache`
- **监控变化** → 使用 `tag_subscribe`
- **批量操作** → 使用 `tagset` 批量写入

### 2. 订阅节点优化
- 只订阅真正需要监控的节点
- 根据变化频率调整批量窗口（100ms - 1000ms）
- 避免订阅变化非常频繁的节点（如高速计数器）

### 3. 批量操作优化
- 尽量使用批量读/写（减少 TCP 连接次数）
- tagset 配置多个 Tags 时自动使用批量写入

### 4. 超时设置
- `tagget/tagset`: 5000ms（网络稳定）
- `tag_cache`: 10000ms（数据量大）
- `tag_subscribe`: 30000ms（长连接心跳）

