# WakuChat

基于 [Waku](https://waku.org/) 去中心化协议的端到端加密聊天 SDK。

## 功能

- 单聊 / 群聊
- AES-256-GCM 端到端加密
- 消息撤回 / 本地删除
- 历史消息查询
- 公共 Waku 网络（无需服务器）
- CLI 和 Web 客户端

## 快速开始

```bash
# 安装
npm install

# 编译
npm run build

# CLI（打开两个终端）
npm run cli -- --public --user Alice
npm run cli -- --public --user Bob

# Web
npm run web
# 访问 http://localhost:5173
```

## CLI 命令

| 命令 | 说明 |
|------|------|
| `/back` | 返回主菜单 |
| `/revoke <id>` | 撤回消息 |
| `/delete <id>` | 本地删除 |
| `/history` | 查看历史 |
| `/info` | 会话信息 |

## 使用流程

1. Alice 创建会话，获取邀请数据
2. Bob 粘贴邀请数据加入
3. 双方开始聊天

## SDK 使用

```typescript
import { WakuChat } from './sdk';

const chat = new WakuChat({ usePublicNetwork: true });
await chat.init('Alice');

// 创建群聊
const { conversation, inviteData } = await chat.createGroupChat('Group');

// 发送消息
await chat.sendMessage(conversation.id, 'Hello!');

// 监听消息
chat.on('message', (msg) => {
  console.log(`${msg.senderName}: ${msg.content}`);
});

// 撤回
await chat.revokeMessage(conversation.id, messageId);

// 历史
const history = await chat.queryHistory(conversation.id);

await chat.close();
```

## 项目结构

```
src/
├── sdk/          # 核心 SDK
├── cli/          # CLI 客户端
├── web/          # Web 客户端
└── tests/        # 测试
```

## 技术栈

- Waku SDK (@waku/sdk, @waku/message-encryption)
- TypeScript
- Vite
- Vitest

## 测试

```bash
npm test
```

## 文档

- [设计文档](docs/design.md)

## License

MIT
