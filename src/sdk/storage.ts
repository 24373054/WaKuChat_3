/**
 * 本地存储模块
 * 用于持久化用户身份、会话信息和消息
 */

import type { UserIdentity, Conversation, StoredMessage } from './types.js';
import { serializeIdentity, deserializeIdentity, keyToHex, hexToKey } from './crypto.js';

// 存储键前缀
const STORAGE_PREFIX = 'wakuchat_';
const IDENTITY_KEY = `${STORAGE_PREFIX}identity`;
const CONVERSATIONS_KEY = `${STORAGE_PREFIX}conversations`;
const MESSAGES_KEY = `${STORAGE_PREFIX}messages`;
const DELETED_MESSAGES_KEY = `${STORAGE_PREFIX}deleted`;
const REVOKED_MESSAGES_KEY = `${STORAGE_PREFIX}revoked`;

/**
 * 存储接口 - 支持浏览器和 Node.js
 */
interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

// 内存存储（用于 Node.js 或测试）
class MemoryStorage implements StorageAdapter {
  private data: Map<string, string> = new Map();
  
  getItem(key: string): string | null {
    return this.data.get(key) ?? null;
  }
  
  setItem(key: string, value: string): void {
    this.data.set(key, value);
  }
  
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

// 获取存储适配器
function getStorage(): StorageAdapter {
  if (typeof window !== 'undefined' && window.localStorage) {
    return window.localStorage;
  }
  return new MemoryStorage();
}

const storage = getStorage();

/**
 * 保存用户身份
 */
export function saveIdentity(identity: UserIdentity): void {
  storage.setItem(IDENTITY_KEY, serializeIdentity(identity));
}

/**
 * 加载用户身份
 */
export function loadIdentity(): UserIdentity | null {
  const data = storage.getItem(IDENTITY_KEY);
  if (!data) return null;
  try {
    return deserializeIdentity(data);
  } catch {
    return null;
  }
}

/**
 * 清除用户身份
 */
export function clearIdentity(): void {
  storage.removeItem(IDENTITY_KEY);
}

/**
 * 保存会话列表
 */
export function saveConversations(conversations: Conversation[]): void {
  const serialized = conversations.map(conv => ({
    ...conv,
    symmetricKey: keyToHex(conv.symmetricKey)
  }));
  storage.setItem(CONVERSATIONS_KEY, JSON.stringify(serialized));
}

/**
 * 加载会话列表
 */
export function loadConversations(): Conversation[] {
  const data = storage.getItem(CONVERSATIONS_KEY);
  if (!data) return [];
  try {
    const parsed = JSON.parse(data);
    return parsed.map((conv: { symmetricKey: string } & Omit<Conversation, 'symmetricKey'>) => ({
      ...conv,
      symmetricKey: hexToKey(conv.symmetricKey)
    }));
  } catch {
    return [];
  }
}

/**
 * 保存消息
 */
export function saveMessages(conversationId: string, messages: StoredMessage[]): void {
  const key = `${MESSAGES_KEY}_${conversationId}`;
  storage.setItem(key, JSON.stringify(messages));
}

/**
 * 加载消息
 */
export function loadMessages(conversationId: string): StoredMessage[] {
  const key = `${MESSAGES_KEY}_${conversationId}`;
  const data = storage.getItem(key);
  if (!data) return [];
  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

/**
 * 标记消息为本地删除
 */
export function markMessageAsDeleted(conversationId: string, messageId: string): void {
  const key = `${DELETED_MESSAGES_KEY}_${conversationId}`;
  const data = storage.getItem(key);
  const deleted: string[] = data ? JSON.parse(data) : [];
  if (!deleted.includes(messageId)) {
    deleted.push(messageId);
    storage.setItem(key, JSON.stringify(deleted));
  }
}

/**
 * 获取本地删除的消息ID列表
 */
export function getDeletedMessageIds(conversationId: string): string[] {
  const key = `${DELETED_MESSAGES_KEY}_${conversationId}`;
  const data = storage.getItem(key);
  if (!data) return [];
  try {
    return JSON.parse(data);
  } catch {
    return [];
  }
}

/**
 * 标记消息为已撤回
 */
export function markMessageAsRevoked(conversationId: string, messageId: string, revokedBy: string, revokedAt: number): void {
  const key = `${REVOKED_MESSAGES_KEY}_${conversationId}`;
  const data = storage.getItem(key);
  const revoked: Record<string, { revokedBy: string; revokedAt: number }> = data ? JSON.parse(data) : {};
  revoked[messageId] = { revokedBy, revokedAt };
  storage.setItem(key, JSON.stringify(revoked));
}

/**
 * 获取已撤回的消息信息
 */
export function getRevokedMessages(conversationId: string): Record<string, { revokedBy: string; revokedAt: number }> {
  const key = `${REVOKED_MESSAGES_KEY}_${conversationId}`;
  const data = storage.getItem(key);
  if (!data) return {};
  try {
    return JSON.parse(data);
  } catch {
    return {};
  }
}

/**
 * 清除所有数据
 */
export function clearAllData(): void {
  // 获取所有 wakuchat 相关的键并删除
  if (typeof window !== 'undefined' && window.localStorage) {
    const keysToRemove: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key && key.startsWith(STORAGE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(key => localStorage.removeItem(key));
  }
}
