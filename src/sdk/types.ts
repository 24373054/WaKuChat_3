/**
 * WakuChat SDK 类型定义
 */

// 用户身份
export interface UserIdentity {
  id: string;
  publicKey: Uint8Array;
  privateKey: Uint8Array;
  displayName: string;
  createdAt: number;
}

// 会话类型
export type ConversationType = 'direct' | 'group';

// 会话信息
export interface Conversation {
  id: string;
  type: ConversationType;
  name: string;
  participants: string[]; // 参与者 userId 列表
  admins: string[]; // 管理员 userId 列表
  createdBy: string;
  createdAt: number;
  symmetricKey: Uint8Array; // 会话加密密钥
}

// 消息类型
export type MessageType = 'text' | 'revoke' | 'system';

// 消息状态
export type MessageStatus = 'sending' | 'sent' | 'delivered' | 'failed' | 'revoked';

// 聊天消息
export interface ChatMessage {
  id: string;
  conversationId: string;
  senderId: string;
  senderName: string;
  type: MessageType;
  content: string;
  timestamp: number;
  signature?: Uint8Array;
  status: MessageStatus;
  // 撤回相关
  revokedMessageId?: string; // 如果是撤回消息，指向被撤回的消息ID
  revokedBy?: string; // 撤回者ID
  revokedAt?: number; // 撤回时间
}

// 消息回调
export type MessageCallback = (message: ChatMessage) => void;

// SDK 配置
export interface WakuChatConfig {
  bootstrapPeers?: string[];
  clusterId?: number;
  numShards?: number;
  useLocalNetwork?: boolean;
  usePublicNetwork?: boolean; // 使用公共 Waku 网络
}

// SDK 事件
export type SDKEvent = 
  | 'connected'
  | 'disconnected'
  | 'message'
  | 'revoke'
  | 'error'
  | 'conversation:created'
  | 'conversation:joined'
  | 'conversation:left';

export type SDKEventCallback = (data: unknown) => void;

// 发送消息结果
export interface SendResult {
  success: boolean;
  messageId?: string;
  error?: string;
}

// 历史消息查询选项
export interface HistoryQueryOptions {
  limit?: number;
  startTime?: number;
  endTime?: number;
  timeout?: number; // 查询超时时间（毫秒），默认 10000
}

// 本地存储的消息（包含本地删除状态）
export interface StoredMessage extends ChatMessage {
  locallyDeleted?: boolean;
}
