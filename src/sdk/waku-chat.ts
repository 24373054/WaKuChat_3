/**
 * WakuChat SDK 核心类
 * 
 * 功能:
 * - 初始化 Waku 节点（支持 LightPush + Filter 轻节点模式）
 * - 创建/加入单聊和群聊会话
 * - 发送和接收加密消息
 * - 消息撤回和本地删除
 * - 历史消息查询（Store 协议）
 */

import { createLightNode, waitForRemotePeer, Protocols } from '@waku/sdk';
import type { LightNode, IDecodedMessage } from '@waku/sdk';
import { v4 as uuidv4 } from 'uuid';
import type {
  UserIdentity,
  Conversation,
  ConversationType,
  ChatMessage,
  MessageCallback,
  WakuChatConfig,
  SDKEvent,
  SDKEventCallback,
  SendResult,
  HistoryQueryOptions,
  StoredMessage,
  MessageType
} from './types.js';
import {
  generateIdentity,
  generateConversationKey,
  createEncryptedEncoder,
  createEncryptedDecoder,
  generateInviteData,
  parseInviteData,
  setRoutingInfo
} from './crypto.js';
import {
  createContentTopic,
  serializeChatMessage,
  deserializeChatMessage
} from './protocol.js';
import {
  saveIdentity,
  loadIdentity,
  saveConversations,
  loadConversations,
  saveMessages,
  loadMessages,
  markMessageAsDeleted,
  getDeletedMessageIds,
  markMessageAsRevoked,
  getRevokedMessages
} from './storage.js';

// 默认本地网络配置 - 使用 @waku/run 启动的本地节点
const LOCAL_NETWORK_CONFIG = {
  bootstrapPeers: [
    '/ip4/127.0.0.1/tcp/60000/ws/p2p/16Uiu2HAmF6oAsd23RMAnZb3NJgxXrExxBTPMdEoih232iAZkviU2',
    '/ip4/127.0.0.1/tcp/60001/ws/p2p/16Uiu2HAm5aZU47YkiUoARqivbCXwuFPzFFXXiURAorySqAQbL6EQ'
  ],
  clusterId: 0,
  numShards: 8
};

export class WakuChat {
  private node: LightNode | null = null;
  private identity: UserIdentity | null = null;
  private conversations: Map<string, Conversation> = new Map();
  private messageCallbacks: Map<string, Set<MessageCallback>> = new Map();
  private eventListeners: Map<SDKEvent, Set<SDKEventCallback>> = new Map();
  private subscriptions: Map<string, () => Promise<void>> = new Map();
  private processedMessageIds: Set<string> = new Set();
  private config: WakuChatConfig;

  constructor(config: WakuChatConfig = {}) {
    this.config = config;
  }

  /**
   * 初始化 SDK
   */
  async init(displayName?: string): Promise<UserIdentity> {
    // 加载或创建身份
    let identity = loadIdentity();
    if (!identity) {
      if (!displayName) {
        throw new Error('Display name is required for new identity');
      }
      identity = generateIdentity(displayName);
      saveIdentity(identity);
    }
    this.identity = identity;

    // 加载会话
    const conversations = loadConversations();
    conversations.forEach(conv => this.conversations.set(conv.id, conv));

    // 创建 Waku 轻节点
    const useLocal = this.config.useLocalNetwork ?? true;
    const usePublic = this.config.usePublicNetwork ?? false;
    
    let bootstrapPeers: string[] | undefined;
    let clusterId: number;
    let numShards: number;
    
    if (usePublic) {
      // 使用公共 Waku 网络
      bootstrapPeers = undefined; // 使用默认引导节点
      clusterId = 1;
      numShards = 8;
    } else if (useLocal) {
      // 使用本地网络
      bootstrapPeers = this.config.bootstrapPeers ?? LOCAL_NETWORK_CONFIG.bootstrapPeers;
      clusterId = this.config.clusterId ?? LOCAL_NETWORK_CONFIG.clusterId;
      numShards = this.config.numShards ?? LOCAL_NETWORK_CONFIG.numShards;
    } else {
      bootstrapPeers = this.config.bootstrapPeers;
      clusterId = this.config.clusterId ?? 0;
      numShards = this.config.numShards ?? 8;
    }
    
    // 设置路由信息
    setRoutingInfo(clusterId, 0);
    
    this.node = await createLightNode({
      defaultBootstrap: usePublic,
      bootstrapPeers: usePublic ? undefined : bootstrapPeers,
      numPeersToUse: 3, // 增加使用的 peer 数量
      libp2p: {
        filterMultiaddrs: false
      },
      networkConfig: {
        clusterId,
        numShardsInCluster: numShards
      }
    });

    await this.node.start();
    
    // 等待连接到对等节点 - 需要 LightPush、Filter 和 Store 协议
    console.log('Connecting to Waku network...');
    console.log('Ignore WebSocket connection failures');
    console.log('Waku tries to discover peers and some of them are expected to fail');
    try {
      await waitForRemotePeer(this.node, [Protocols.LightPush, Protocols.Filter, Protocols.Store], 30000);
      console.log('Connected to Waku network');
      this.emit('connected', { peerId: this.node.libp2p.peerId.toString() });
    } catch (error) {
      console.warn('Warning: Could not connect to remote peers within timeout.');
      console.warn('Make sure local Waku network is running: npx @waku/run start');
      console.warn('Continuing anyway - messages may fail to send.');
    }

    // 订阅所有已有会话
    for (const conv of this.conversations.values()) {
      await this.subscribeToConversation(conv);
    }

    return identity;
  }

  /**
   * 获取当前用户身份
   */
  getIdentity(): UserIdentity | null {
    return this.identity;
  }

  /**
   * 获取所有会话
   */
  getConversations(): Conversation[] {
    return Array.from(this.conversations.values());
  }

  /**
   * 获取指定会话
   */
  getConversation(conversationId: string): Conversation | undefined {
    return this.conversations.get(conversationId);
  }

  /**
   * 创建单聊会话
   */
  async createDirectChat(participantId: string, name?: string): Promise<{ conversation: Conversation; inviteData: string }> {
    if (!this.identity) throw new Error('SDK not initialized');

    const conversation: Conversation = {
      id: uuidv4(),
      type: 'direct',
      name: name || `Chat with ${participantId}`,
      participants: [this.identity.id, participantId],
      admins: [this.identity.id],
      createdBy: this.identity.id,
      createdAt: Date.now(),
      symmetricKey: generateConversationKey()
    };

    this.conversations.set(conversation.id, conversation);
    this.saveConversationsToStorage();
    await this.subscribeToConversation(conversation);

    const inviteData = generateInviteData(conversation.id, conversation.symmetricKey);
    this.emit('conversation:created', conversation);

    return { conversation, inviteData };
  }

  /**
   * 创建群聊会话
   */
  async createGroupChat(name: string, participantIds: string[] = []): Promise<{ conversation: Conversation; inviteData: string }> {
    if (!this.identity) throw new Error('SDK not initialized');

    const conversation: Conversation = {
      id: uuidv4(),
      type: 'group',
      name,
      participants: [this.identity.id, ...participantIds],
      admins: [this.identity.id],
      createdBy: this.identity.id,
      createdAt: Date.now(),
      symmetricKey: generateConversationKey()
    };

    this.conversations.set(conversation.id, conversation);
    this.saveConversationsToStorage();
    await this.subscribeToConversation(conversation);

    const inviteData = generateInviteData(conversation.id, conversation.symmetricKey);
    this.emit('conversation:created', conversation);

    return { conversation, inviteData };
  }

  /**
   * 通过邀请数据加入会话
   */
  async joinConversation(inviteData: string, conversationName?: string): Promise<Conversation> {
    if (!this.identity) throw new Error('SDK not initialized');

    const { conversationId, symmetricKey } = parseInviteData(inviteData);

    // 检查是否已加入
    if (this.conversations.has(conversationId)) {
      return this.conversations.get(conversationId)!;
    }

    const conversation: Conversation = {
      id: conversationId,
      type: 'group', // 默认为群聊，实际类型由创建者决定
      name: conversationName || `Conversation ${conversationId.slice(0, 8)}`,
      participants: [this.identity.id],
      admins: [],
      createdBy: '',
      createdAt: Date.now(),
      symmetricKey
    };

    this.conversations.set(conversation.id, conversation);
    this.saveConversationsToStorage();
    await this.subscribeToConversation(conversation);

    this.emit('conversation:joined', conversation);
    return conversation;
  }

  /**
   * 离开会话
   */
  async leaveConversation(conversationId: string): Promise<void> {
    const conversation = this.conversations.get(conversationId);
    if (!conversation) return;

    // 取消订阅
    const unsubscribe = this.subscriptions.get(conversationId);
    if (unsubscribe) {
      await unsubscribe();
      this.subscriptions.delete(conversationId);
    }

    this.conversations.delete(conversationId);
    this.messageCallbacks.delete(conversationId);
    this.saveConversationsToStorage();

    this.emit('conversation:left', { conversationId });
  }

  /**
   * 发送消息
   */
  async sendMessage(conversationId: string, content: string): Promise<SendResult> {
    if (!this.identity || !this.node) {
      return { success: false, error: 'SDK not initialized' };
    }

    const conversation = this.conversations.get(conversationId);
    if (!conversation) {
      return { success: false, error: 'Conversation not found' };
    }

    const messageId = uuidv4();
    const message: ChatMessage = {
      id: messageId,
      conversationId,
      senderId: this.identity.id,
      senderName: this.identity.displayName,
      type: 'text',
      content,
      timestamp: Date.now(),
      status: 'sending'
    };

    // 重试逻辑
    const maxRetries = 3;
    let lastError = '';
    
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
      try {
        const contentTopic = createContentTopic(conversationId, 'text');
        const encoder = createEncryptedEncoder(contentTopic, conversation.symmetricKey, this.identity.privateKey);
        const payload = serializeChatMessage(message);

        const result = await this.node.lightPush.send(encoder, { payload });
        
        // 检查发送结果 - 只要有一个成功就算成功
        const hasSuccess = result.successes && result.successes.length > 0;
        const hasFailure = result.failures && result.failures.length > 0;
        
        if (hasSuccess) {
          // 有成功的发送（忽略部分失败）
          message.status = 'sent';
          this.storeMessage(conversationId, message);
          return { success: true, messageId };
        }
        
        if (hasFailure) {
          lastError = result.failures.map((f) => String(f.error) || 'Unknown error').join(', ');
          
          // 如果是 "No peer available"，尝试等待新的 peer
          if (lastError.includes('No peer available') && attempt < maxRetries) {
            console.log(`Retry ${attempt}/${maxRetries}: waiting for peers...`);
            await new Promise(resolve => setTimeout(resolve, 2000));
            continue;
          }
        }
      } catch (error) {
        lastError = String(error);
        if (attempt < maxRetries) {
          console.log(`Retry ${attempt}/${maxRetries}: ${lastError}`);
          await new Promise(resolve => setTimeout(resolve, 1000));
          continue;
        }
      }
    }

    message.status = 'failed';
    return { success: false, messageId, error: `Send failed: ${lastError}` };
  }

  /**
   * 撤回消息
   * 
   * 撤回机制说明:
   * 1. 发送一个 "revoke" 类型的控制消息
   * 2. 控制消息包含被撤回的 messageId
   * 3. 只有原发送者或管理员可以撤回消息
   * 4. 其他客户端收到后将对应消息标记为"已撤回"
   * 
   * 重要边界说明:
   * - 去中心化网络无法真正删除已传播的消息
   * - 撤回只是一种"逻辑删除"，依赖客户端配合
   * - 已经接收并缓存消息的节点可能仍保留原始数据
   * - Store 节点可能仍然存储原始消息
   */
  async revokeMessage(conversationId: string, messageId: string): Promise<SendResult> {
    if (!this.identity || !this.node) {
      return { success: false, error: 'SDK not initialized' };
    }

    const conversation = this.conversations.get(conversationId);
    if (!conversation) {
      return { success: false, error: 'Conversation not found' };
    }

    // 验证撤回权限：只有原发送者或管理员可以撤回
    const messages = loadMessages(conversationId);
    const targetMessage = messages.find(m => m.id === messageId);
    
    if (targetMessage) {
      const isOwner = targetMessage.senderId === this.identity.id;
      const isAdmin = conversation.admins.includes(this.identity.id);
      
      if (!isOwner && !isAdmin) {
        return { success: false, error: 'No permission to revoke this message' };
      }
    }

    const revokeMessageId = uuidv4();
    const revokeMessage: ChatMessage = {
      id: revokeMessageId,
      conversationId,
      senderId: this.identity.id,
      senderName: this.identity.displayName,
      type: 'revoke',
      content: '',
      timestamp: Date.now(),
      status: 'sending',
      revokedMessageId: messageId,
      revokedBy: this.identity.id,
      revokedAt: Date.now()
    };

    try {
      const contentTopic = createContentTopic(conversationId, 'revoke');
      const encoder = createEncryptedEncoder(contentTopic, conversation.symmetricKey, this.identity.privateKey);
      const payload = serializeChatMessage(revokeMessage);

      const result = await this.node.lightPush.send(encoder, { payload });
      
      // 只要有一个成功就算成功
      const hasSuccess = result.successes && result.successes.length > 0;
      const hasFailure = result.failures && result.failures.length > 0;
      
      if (hasFailure && !hasSuccess) {
        return { success: false, error: 'Failed to send revoke message' };
      }

      // 本地标记为已撤回
      markMessageAsRevoked(conversationId, messageId, this.identity.id, Date.now());
      this.emit('revoke', { conversationId, messageId, revokedBy: this.identity.id });

      return { success: true, messageId: revokeMessageId };
    } catch (error) {
      return { success: false, error: String(error) };
    }
  }

  /**
   * 本地删除消息
   * 只影响当前设备，不影响其他用户
   */
  deleteMessageLocally(conversationId: string, messageId: string): void {
    markMessageAsDeleted(conversationId, messageId);
  }

  /**
   * 获取会话消息（过滤已删除和已撤回的消息）
   */
  getMessages(conversationId: string): ChatMessage[] {
    const messages = loadMessages(conversationId);
    const deletedIds = getDeletedMessageIds(conversationId);
    const revokedInfo = getRevokedMessages(conversationId);

    return messages
      .filter(m => !deletedIds.includes(m.id))
      .map(m => {
        if (revokedInfo[m.id]) {
          return {
            ...m,
            status: 'revoked' as const,
            content: '[消息已撤回]',
            revokedBy: revokedInfo[m.id].revokedBy,
            revokedAt: revokedInfo[m.id].revokedAt
          };
        }
        return m;
      });
  }

  /**
   * 查询历史消息（优先本地缓存，Store 协议作为补充）
   */
  async queryHistory(conversationId: string, options: HistoryQueryOptions = {}): Promise<ChatMessage[]> {
    if (!this.node) throw new Error('SDK not initialized');

    const conversation = this.conversations.get(conversationId);
    if (!conversation) throw new Error('Conversation not found');

    // 首先获取本地缓存的消息
    const localMessages = this.getMessages(conversationId);
    
    // 尝试从 Store 获取更多历史消息
    const contentTopic = createContentTopic(conversationId, 'text');
    const decoder = createEncryptedDecoder(contentTopic, conversation.symmetricKey);

    const storeMessages: ChatMessage[] = [];
    const timeout = options.timeout ?? 8000; // 默认 8 秒超时
    
    try {
      // 使用 Promise.race 添加超时
      const queryPromise = (async () => {
        for await (const messagePromises of this.node!.store.queryGenerator([decoder] as any)) {
          for (const promise of messagePromises) {
            const msg = await promise;
            if (msg?.payload) {
              try {
                const decoded = deserializeChatMessage(msg.payload);
                storeMessages.push({
                  ...decoded,
                  type: decoded.type as MessageType,
                  status: 'delivered'
                });
              } catch {
                // 忽略解码失败的消息
              }
            }
          }
          
          if (options.limit && storeMessages.length >= options.limit) {
            break;
          }
        }
      })();

      const timeoutPromise = new Promise<void>((_, reject) => {
        setTimeout(() => reject(new Error('Query timeout')), timeout);
      });

      await Promise.race([queryPromise, timeoutPromise]);
    } catch (error) {
      if (String(error).includes('timeout')) {
        console.warn('Store query timed out, using local cache');
      } else {
        console.warn('Failed to query Store:', error);
      }
    }

    // 合并本地消息和 Store 消息，去重
    const allMessages = new Map<string, ChatMessage>();
    
    // 先添加本地消息
    for (const msg of localMessages) {
      allMessages.set(msg.id, msg);
    }
    
    // 再添加 Store 消息（不覆盖本地已有的）
    for (const msg of storeMessages) {
      if (!allMessages.has(msg.id)) {
        allMessages.set(msg.id, msg);
      }
    }

    // 转为数组并排序
    let messages = Array.from(allMessages.values());
    messages.sort((a, b) => a.timestamp - b.timestamp);

    // 应用时间过滤
    if (options.startTime) {
      messages = messages.filter(m => m.timestamp >= options.startTime!);
    }
    if (options.endTime) {
      messages = messages.filter(m => m.timestamp <= options.endTime!);
    }
    if (options.limit) {
      messages = messages.slice(-options.limit);
    }

    return messages;
  }

  /**
   * 订阅消息
   */
  subscribe(conversationId: string, callback: MessageCallback): () => void {
    if (!this.messageCallbacks.has(conversationId)) {
      this.messageCallbacks.set(conversationId, new Set());
    }
    this.messageCallbacks.get(conversationId)!.add(callback);

    return () => {
      this.messageCallbacks.get(conversationId)?.delete(callback);
    };
  }

  /**
   * 添加事件监听器
   */
  on(event: SDKEvent, callback: SDKEventCallback): () => void {
    if (!this.eventListeners.has(event)) {
      this.eventListeners.set(event, new Set());
    }
    this.eventListeners.get(event)!.add(callback);

    return () => {
      this.eventListeners.get(event)?.delete(callback);
    };
  }

  /**
   * 关闭 SDK
   */
  async close(): Promise<void> {
    // 取消所有订阅
    for (const unsubscribe of this.subscriptions.values()) {
      await unsubscribe();
    }
    this.subscriptions.clear();

    // 停止节点
    if (this.node) {
      await this.node.stop();
      this.node = null;
    }

    this.emit('disconnected', {});
  }

  // 私有方法

  private async subscribeToConversation(conversation: Conversation): Promise<void> {
    if (!this.node) return;

    // 订阅文本消息
    const textTopic = createContentTopic(conversation.id, 'text');
    const textDecoder = createEncryptedDecoder(textTopic, conversation.symmetricKey);

    // 订阅撤回消息
    const revokeTopic = createContentTopic(conversation.id, 'revoke');
    const revokeDecoder = createEncryptedDecoder(revokeTopic, conversation.symmetricKey);

    const callback = (msg: IDecodedMessage) => {
      if (!msg.payload) return;

      try {
        const decoded = deserializeChatMessage(msg.payload);
        
        // 去重
        if (this.processedMessageIds.has(decoded.id)) {
          return;
        }
        this.processedMessageIds.add(decoded.id);

        if (decoded.type === 'revoke' && decoded.revokedMessageId) {
          // 处理撤回消息
          markMessageAsRevoked(
            conversation.id,
            decoded.revokedMessageId,
            decoded.revokedBy || decoded.senderId,
            decoded.revokedAt || Date.now()
          );
          this.emit('revoke', {
            conversationId: conversation.id,
            messageId: decoded.revokedMessageId,
            revokedBy: decoded.revokedBy || decoded.senderId
          });
        } else {
          // 处理普通消息
          const message: ChatMessage = {
            ...decoded,
            type: decoded.type as MessageType,
            status: 'delivered'
          };

          // 存储消息
          this.storeMessage(conversation.id, message);

          // 通知回调
          const callbacks = this.messageCallbacks.get(conversation.id);
          if (callbacks) {
            callbacks.forEach(cb => cb(message));
          }

          this.emit('message', message);
        }
      } catch (error) {
        console.error('Failed to process message:', error);
      }
    };

    await this.node.filter.subscribe([textDecoder, revokeDecoder] as any, callback);
    
    // 存储取消订阅函数
    const unsubscribe = async () => {
      await this.node!.filter.unsubscribe([textDecoder, revokeDecoder] as any);
    };
    this.subscriptions.set(conversation.id, unsubscribe);
  }

  private storeMessage(conversationId: string, message: ChatMessage): void {
    const messages = loadMessages(conversationId);
    
    // 检查是否已存在
    if (!messages.find(m => m.id === message.id)) {
      messages.push(message as StoredMessage);
      saveMessages(conversationId, messages);
    }
  }

  private saveConversationsToStorage(): void {
    saveConversations(Array.from(this.conversations.values()));
  }

  private emit(event: SDKEvent, data: unknown): void {
    const listeners = this.eventListeners.get(event);
    if (listeners) {
      listeners.forEach(cb => cb(data));
    }
  }
}
