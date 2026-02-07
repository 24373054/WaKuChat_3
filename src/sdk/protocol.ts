/**
 * Waku 协议消息格式定义 (使用 Protobuf)
 * 
 * Topic 规划:
 * - PubSub Topic: /waku/2/default-waku/proto (默认路由层)
 * - Content Topic: /wakuchat/1/{conversationId}/{messageType}/proto
 *   - conversationId: 会话唯一标识
 *   - messageType: text | revoke | system
 */

import protobuf from 'protobufjs';

// 定义 Protobuf 消息结构
const root = new protobuf.Root();

// 聊天消息 Protobuf 定义
root.define('wakuchat').add(
  new protobuf.Type('ChatMessageProto')
    .add(new protobuf.Field('id', 1, 'string'))
    .add(new protobuf.Field('conversationId', 2, 'string'))
    .add(new protobuf.Field('senderId', 3, 'string'))
    .add(new protobuf.Field('senderName', 4, 'string'))
    .add(new protobuf.Field('type', 5, 'string'))
    .add(new protobuf.Field('content', 6, 'string'))
    .add(new protobuf.Field('timestamp', 7, 'int64'))
    .add(new protobuf.Field('signature', 8, 'bytes', 'optional'))
    .add(new protobuf.Field('revokedMessageId', 9, 'string', 'optional'))
    .add(new protobuf.Field('revokedBy', 10, 'string', 'optional'))
    .add(new protobuf.Field('revokedAt', 11, 'int64', 'optional'))
);

// 会话信息 Protobuf 定义
root.define('wakuchat').add(
  new protobuf.Type('ConversationProto')
    .add(new protobuf.Field('id', 1, 'string'))
    .add(new protobuf.Field('type', 2, 'string'))
    .add(new protobuf.Field('name', 3, 'string'))
    .add(new protobuf.Field('participants', 4, 'string', 'repeated'))
    .add(new protobuf.Field('admins', 5, 'string', 'repeated'))
    .add(new protobuf.Field('createdBy', 6, 'string'))
    .add(new protobuf.Field('createdAt', 7, 'int64'))
    .add(new protobuf.Field('symmetricKey', 8, 'bytes'))
);

export const ChatMessageProto = root.lookupType('wakuchat.ChatMessageProto');
export const ConversationProto = root.lookupType('wakuchat.ConversationProto');

/**
 * Content Topic 生成器
 * 格式: /wakuchat/1/{conversationId}/{messageType}/proto
 */
export function createContentTopic(conversationId: string, messageType: string = 'text'): string {
  return `/wakuchat/1/${conversationId}/${messageType}/proto`;
}

/**
 * 从 Content Topic 解析会话ID和消息类型
 */
export function parseContentTopic(contentTopic: string): { conversationId: string; messageType: string } | null {
  const match = contentTopic.match(/^\/wakuchat\/1\/([^/]+)\/([^/]+)\/proto$/);
  if (!match) return null;
  return {
    conversationId: match[1],
    messageType: match[2]
  };
}

/**
 * 序列化聊天消息
 */
export function serializeChatMessage(message: {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  type: string;
  content: string;
  timestamp: number;
  signature?: Uint8Array;
  revokedMessageId?: string;
  revokedBy?: string;
  revokedAt?: number;
}): Uint8Array {
  const payload = {
    id: message.id,
    conversationId: message.conversationId,
    senderId: message.senderId,
    senderName: message.senderName,
    type: message.type,
    content: message.content,
    timestamp: message.timestamp,
    signature: message.signature,
    revokedMessageId: message.revokedMessageId,
    revokedBy: message.revokedBy,
    revokedAt: message.revokedAt
  };
  
  const errMsg = ChatMessageProto.verify(payload);
  if (errMsg) throw new Error(`Invalid message: ${errMsg}`);
  
  return ChatMessageProto.encode(ChatMessageProto.create(payload)).finish();
}

/**
 * 反序列化聊天消息
 */
export function deserializeChatMessage(data: Uint8Array): {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  type: string;
  content: string;
  timestamp: number;
  signature?: Uint8Array;
  revokedMessageId?: string;
  revokedBy?: string;
  revokedAt?: number;
} {
  const decoded = ChatMessageProto.decode(data) as unknown as {
    id: string;
    conversationId: string;
    senderId: string;
    senderName: string;
    type: string;
    content: string;
    timestamp: number | { toNumber(): number };
    signature?: Uint8Array;
    revokedMessageId?: string;
    revokedBy?: string;
    revokedAt?: number | { toNumber(): number };
  };
  
  return {
    id: decoded.id,
    conversationId: decoded.conversationId,
    senderId: decoded.senderId,
    senderName: decoded.senderName,
    type: decoded.type,
    content: decoded.content,
    timestamp: typeof decoded.timestamp === 'object' ? decoded.timestamp.toNumber() : decoded.timestamp,
    signature: decoded.signature,
    revokedMessageId: decoded.revokedMessageId,
    revokedBy: decoded.revokedBy,
    revokedAt: decoded.revokedAt ? (typeof decoded.revokedAt === 'object' ? decoded.revokedAt.toNumber() : decoded.revokedAt) : undefined
  };
}

/**
 * 序列化会话信息
 */
export function serializeConversation(conversation: {
  id: string;
  type: string;
  name: string;
  participants: string[];
  admins: string[];
  createdBy: string;
  createdAt: number;
  symmetricKey: Uint8Array;
}): Uint8Array {
  const errMsg = ConversationProto.verify(conversation);
  if (errMsg) throw new Error(`Invalid conversation: ${errMsg}`);
  
  return ConversationProto.encode(ConversationProto.create(conversation)).finish();
}

/**
 * 反序列化会话信息
 */
export function deserializeConversation(data: Uint8Array): {
  id: string;
  type: string;
  name: string;
  participants: string[];
  admins: string[];
  createdBy: string;
  createdAt: number;
  symmetricKey: Uint8Array;
} {
  const decoded = ConversationProto.decode(data) as unknown as {
    id: string;
    type: string;
    name: string;
    participants: string[];
    admins: string[];
    createdBy: string;
    createdAt: number | { toNumber(): number };
    symmetricKey: Uint8Array;
  };
  
  return {
    id: decoded.id,
    type: decoded.type,
    name: decoded.name,
    participants: decoded.participants,
    admins: decoded.admins,
    createdBy: decoded.createdBy,
    createdAt: typeof decoded.createdAt === 'object' ? decoded.createdAt.toNumber() : decoded.createdAt,
    symmetricKey: decoded.symmetricKey
  };
}
