# WakuChat 设计文档

## 1. 概述

WakuChat 是基于 Waku 协议的去中心化加密聊天 SDK，支持单聊、群聊、消息撤回和删除功能。

## 2. 架构设计

### 2.1 整体架构

```
┌─────────────────────────────────────────────────────────────┐
│                      应用层 (CLI / Web)                      │
├─────────────────────────────────────────────────────────────┤
│                      WakuChat SDK                            │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │   Crypto    │  │  Protocol   │  │      Storage        │  │
│  │  (加密模块)  │  │ (协议模块)   │  │    (存储模块)        │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
├─────────────────────────────────────────────────────────────┤
│                    @waku/sdk (轻节点)                        │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │ Light Push  │  │   Filter    │  │       Store         │  │
│  │  (发送消息)  │  │ (接收消息)   │  │    (历史消息)        │  │
│  └─────────────┘  └─────────────┘  └─────────────────────┘  │
├─────────────────────────────────────────────────────────────┤
│                    Waku P2P 网络                             │
└─────────────────────────────────────────────────────────────┘
```

### 2.2 模块说明

| 模块 | 职责 |
|------|------|
| WakuChat | SDK 核心类，管理节点、会话、消息 |
| Crypto | 身份生成、密钥管理、加密解密 |
| Protocol | 消息格式定义、序列化、Topic 管理 |
| Storage | 本地持久化存储 |

## 3. Topic 规划

### 3.1 PubSub Topic vs Content Topic

Waku 使用两层 Topic 结构：

| Topic 类型 | 作用 | 本项目使用 |
|-----------|------|-----------|
| **PubSub Topic** | 路由层，决定消息在哪些节点间传播 | 默认 `/waku/2/default-waku/proto` |
| **Content Topic** | 应用层，标识消息类型和目标 | `/wakuchat/1/{conversationId}/{messageType}/proto` |

### 3.2 Content Topic 设计

格式：`/wakuchat/1/{conversationId}/{messageType}/proto`

- `wakuchat`: 应用标识
- `1`: 协议版本
- `conversationId`: 会话唯一标识 (UUID)
- `messageType`: 消息类型 (`text` | `revoke` | `system`)
- `proto`: 编码格式 (Protobuf)

**示例：**
- 文本消息：`/wakuchat/1/abc123/text/proto`
- 撤回消息：`/wakuchat/1/abc123/revoke/proto`

### 3.3 为什么这样设计

1. **按会话隔离**：每个会话有独立的 Content Topic，便于订阅管理
2. **按类型分离**：文本和控制消息分开，便于处理逻辑
3. **版本控制**：协议版本号便于后续升级

## 4. 节点模式选择

### 4.1 选择 LightPush + Filter（轻节点）

本项目选择轻节点模式，原因：

| 特性 | Relay (全节点) | LightPush + Filter (轻节点) |
|------|---------------|---------------------------|
| 资源消耗 | 高（需要转发所有消息） | 低（只处理相关消息） |
| 网络要求 | 需要稳定连接 | 支持间歇连接 |
| 适用场景 | 服务器、基础设施 | 浏览器、移动端 |
| 隐私性 | 更好（参与转发） | 依赖服务节点 |

**选择理由：**
- 浏览器环境资源有限
- 用户设备可能随时离线
- 简化客户端实现

### 4.2 协议使用

| 协议 | 用途 |
|------|------|
| **Light Push** | 发送消息到网络 |
| **Filter** | 订阅并接收特定 Topic 的消息 |
| **Store** | 查询历史消息 |

## 5. 消息格式

### 5.1 Protobuf 定义

```protobuf
message ChatMessageProto {
  string id = 1;              // 消息唯一标识
  string conversationId = 2;  // 会话ID
  string senderId = 3;        // 发送者ID
  string senderName = 4;      // 发送者昵称
  string type = 5;            // 消息类型: text | revoke | system
  string content = 6;         // 消息内容
  int64 timestamp = 7;        // 时间戳
  bytes signature = 8;        // 签名（可选）
  string revokedMessageId = 9;  // 被撤回的消息ID（撤回消息专用）
  string revokedBy = 10;        // 撤回者ID
  int64 revokedAt = 11;         // 撤回时间
}
```

### 5.2 消息唯一标识

使用 UUID v4 作为消息 ID：
- 全局唯一，无需中心化分配
- 可用于去重和撤回引用
- Waku SDK 也提供 `messageHash`，但自定义 ID 更灵活

## 6. 安全方案

### 6.1 加密层次

```
┌─────────────────────────────────────────┐
│         应用层加密 (本项目实现)           │
│   对称加密 (AES-256-GCM) + 消息签名       │
├─────────────────────────────────────────┤
│         传输层加密 (Waku 提供)            │
│        libp2p noise 加密                 │
└─────────────────────────────────────────┘
```

### 6.2 加密方案

使用 `@waku/message-encryption` 的对称加密：

| 组件 | 算法 | 用途 |
|------|------|------|
| 会话密钥 | AES-256-GCM | 加密消息内容 |
| 身份密钥 | ECDSA secp256k1 | 签名验证 |

### 6.3 密钥管理

```
用户身份
├── privateKey (ECDSA) - 签名消息
└── publicKey (ECDSA) - 验证签名

会话密钥
└── symmetricKey (AES-256) - 加密/解密消息
```

### 6.4 密钥交换策略

1. **创建会话**：创建者生成对称密钥
2. **邀请加入**：通过安全渠道分享邀请数据（包含会话ID和密钥）
3. **加入会话**：解析邀请数据获取密钥

**邀请数据格式：**
```json
{
  "conversationId": "uuid-xxx",
  "key": "hex-encoded-symmetric-key"
}
```

> 注意：实际生产环境应使用更安全的密钥交换方式（如 ECDH）

## 7. 撤回与删除机制

### 7.1 核心概念

| 操作 | 范围 | 实现方式 |
|------|------|---------|
| **本地删除** | 仅当前设备 | 本地标记，不发送网络消息 |
| **撤回** | 所有参与者 | 发送控制消息，各端配合隐藏 |

### 7.2 撤回机制详解

#### 撤回流程

```
1. 用户A发送消息 msg-123
   └─> 广播到网络，其他用户收到并显示

2. 用户A撤回消息
   └─> 发送撤回控制消息 {
         type: "revoke",
         revokedMessageId: "msg-123",
         revokedBy: "userA",
         revokedAt: timestamp
       }

3. 其他用户收到撤回消息
   └─> 本地标记 msg-123 为已撤回
   └─> UI 显示 "[消息已撤回]"
```

#### 权限控制

- **原发送者**：可以撤回自己的消息
- **管理员**：可以撤回群内任何人的消息

#### 验证机制

撤回消息包含签名，接收方可验证：
1. 撤回者身份
2. 撤回者是否有权限（原发送者或管理员）

### 7.3 去中心化网络的现实边界

**重要说明：**

在去中心化网络中，撤回只是一种"逻辑删除"，存在以下限制：

| 限制 | 说明 |
|------|------|
| **无法强制删除** | 已传播的消息无法从所有节点删除 |
| **依赖客户端配合** | 只有遵守协议的客户端才会隐藏撤回消息 |
| **Store 节点可能保留** | 历史消息可能仍存储在 Store 节点 |
| **离线用户** | 撤回前已接收消息的离线用户，上线后可能仍看到原消息 |

**设计决策：**

1. 撤回消息使用独立 Content Topic，确保传播
2. 本地存储撤回状态，即使重启也能正确显示
3. 查询历史时，同时查询撤回消息并合并状态

## 8. 可靠性保障

### 8.1 消息去重

基于消息 ID 去重：
- 维护已处理消息 ID 集合
- 收到重复消息时忽略

### 8.2 重试机制

发送失败时：
- 返回失败状态
- 由应用层决定是否重试

### 8.3 ACK 机制

当前版本未实现 ACK，可扩展：
- 发送方等待确认
- 超时重发

## 9. API 设计

### 9.1 核心 API

```typescript
class WakuChat {
  // 初始化
  async init(displayName?: string): Promise<UserIdentity>
  
  // 会话管理
  async createDirectChat(participantId: string, name?: string): Promise<{conversation, inviteData}>
  async createGroupChat(name: string): Promise<{conversation, inviteData}>
  async joinConversation(inviteData: string): Promise<Conversation>
  async leaveConversation(conversationId: string): Promise<void>
  
  // 消息
  async sendMessage(conversationId: string, content: string): Promise<SendResult>
  async revokeMessage(conversationId: string, messageId: string): Promise<SendResult>
  deleteMessageLocally(conversationId: string, messageId: string): void
  
  // 历史
  async queryHistory(conversationId: string, options?: HistoryQueryOptions): Promise<ChatMessage[]>
  
  // 订阅
  subscribe(conversationId: string, callback: MessageCallback): () => void
  on(event: SDKEvent, callback: SDKEventCallback): () => void
  
  // 关闭
  async close(): Promise<void>
}
```

## 10. 测试策略

### 10.1 单元测试

- 加密模块：密钥生成、序列化
- 协议模块：消息编解码、Topic 解析
- 存储模块：数据持久化

### 10.2 集成测试

- 单聊互发
- 群聊广播
- 撤回同步

### 10.3 演示场景

1. **2人单聊**：Alice 和 Bob 互发消息
2. **3人群聊**：Alice、Bob、Charlie 群聊
3. **撤回演示**：发送后撤回，验证各端显示

## 11. 部署与运行

### 11.1 本地测试网络

使用 `@waku/run` 启动本地 Waku 节点：

```bash
npx @waku/run start
```

### 11.2 启动应用

```bash
# CLI
npm run cli:user1  # 终端1
npm run cli:user2  # 终端2

# Web
npm run web
```

## 12. 未来扩展

- [ ] ECDH 密钥交换
- [ ] 端到端加密群聊（每个成员独立密钥）
- [ ] 消息已读回执
- [ ] 文件传输
- [ ] 离线消息推送
