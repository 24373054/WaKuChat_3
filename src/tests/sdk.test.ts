/**
 * WakuChat SDK 单元测试
 */

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  generateIdentity,
  generateConversationKey,
  keyToHex,
  hexToKey,
  serializeIdentity,
  deserializeIdentity,
  generateInviteData,
  parseInviteData
} from '../sdk/crypto.js';
import {
  createContentTopic,
  parseContentTopic,
  serializeChatMessage,
  deserializeChatMessage
} from '../sdk/protocol.js';

describe('Crypto Module', () => {
  describe('generateIdentity', () => {
    it('should generate a valid identity with all required fields', () => {
      const identity = generateIdentity('TestUser');
      
      expect(identity.id).toBeDefined();
      expect(identity.displayName).toBe('TestUser');
      expect(identity.publicKey).toBeInstanceOf(Uint8Array);
      expect(identity.privateKey).toBeInstanceOf(Uint8Array);
      expect(identity.createdAt).toBeLessThanOrEqual(Date.now());
    });

    it('should generate unique identities', () => {
      const identity1 = generateIdentity('User1');
      const identity2 = generateIdentity('User2');
      
      expect(identity1.id).not.toBe(identity2.id);
      expect(keyToHex(identity1.privateKey)).not.toBe(keyToHex(identity2.privateKey));
    });
  });

  describe('generateConversationKey', () => {
    it('should generate a symmetric key', () => {
      const key = generateConversationKey();
      
      expect(key).toBeInstanceOf(Uint8Array);
      expect(key.length).toBeGreaterThan(0);
    });

    it('should generate unique keys', () => {
      const key1 = generateConversationKey();
      const key2 = generateConversationKey();
      
      expect(keyToHex(key1)).not.toBe(keyToHex(key2));
    });
  });

  describe('keyToHex / hexToKey', () => {
    it('should convert key to hex and back', () => {
      const original = generateConversationKey();
      const hex = keyToHex(original);
      const restored = hexToKey(hex);
      
      expect(keyToHex(restored)).toBe(keyToHex(original));
    });
  });

  describe('serializeIdentity / deserializeIdentity', () => {
    it('should serialize and deserialize identity', () => {
      const original = generateIdentity('TestUser');
      const serialized = serializeIdentity(original);
      const restored = deserializeIdentity(serialized);
      
      expect(restored.id).toBe(original.id);
      expect(restored.displayName).toBe(original.displayName);
      expect(keyToHex(restored.publicKey)).toBe(keyToHex(original.publicKey));
      expect(keyToHex(restored.privateKey)).toBe(keyToHex(original.privateKey));
    });
  });

  describe('generateInviteData / parseInviteData', () => {
    it('should generate and parse invite data', () => {
      const conversationId = 'test-conv-123';
      const key = generateConversationKey();
      
      const inviteData = generateInviteData(conversationId, key);
      const parsed = parseInviteData(inviteData);
      
      expect(parsed.conversationId).toBe(conversationId);
      expect(keyToHex(parsed.symmetricKey)).toBe(keyToHex(key));
    });
  });
});

describe('Protocol Module', () => {
  describe('createContentTopic', () => {
    it('should create valid content topic', () => {
      const topic = createContentTopic('conv-123', 'text');
      
      expect(topic).toBe('/wakuchat/1/conv-123/text/proto');
    });

    it('should default to text message type', () => {
      const topic = createContentTopic('conv-123');
      
      expect(topic).toBe('/wakuchat/1/conv-123/text/proto');
    });
  });

  describe('parseContentTopic', () => {
    it('should parse valid content topic', () => {
      const topic = '/wakuchat/1/conv-123/text/proto';
      const parsed = parseContentTopic(topic);
      
      expect(parsed).not.toBeNull();
      expect(parsed!.conversationId).toBe('conv-123');
      expect(parsed!.messageType).toBe('text');
    });

    it('should return null for invalid topic', () => {
      const parsed = parseContentTopic('/invalid/topic');
      
      expect(parsed).toBeNull();
    });
  });

  describe('serializeChatMessage / deserializeChatMessage', () => {
    it('should serialize and deserialize text message', () => {
      const original = {
        id: 'msg-123',
        conversationId: 'conv-456',
        senderId: 'user-789',
        senderName: 'TestUser',
        type: 'text',
        content: 'Hello, World!',
        timestamp: Date.now()
      };
      
      const serialized = serializeChatMessage(original);
      const restored = deserializeChatMessage(serialized);
      
      expect(restored.id).toBe(original.id);
      expect(restored.conversationId).toBe(original.conversationId);
      expect(restored.senderId).toBe(original.senderId);
      expect(restored.senderName).toBe(original.senderName);
      expect(restored.type).toBe(original.type);
      expect(restored.content).toBe(original.content);
      expect(restored.timestamp).toBe(original.timestamp);
    });

    it('should serialize and deserialize revoke message', () => {
      const original = {
        id: 'revoke-123',
        conversationId: 'conv-456',
        senderId: 'user-789',
        senderName: 'TestUser',
        type: 'revoke',
        content: '',
        timestamp: Date.now(),
        revokedMessageId: 'msg-to-revoke',
        revokedBy: 'user-789',
        revokedAt: Date.now()
      };
      
      const serialized = serializeChatMessage(original);
      const restored = deserializeChatMessage(serialized);
      
      expect(restored.type).toBe('revoke');
      expect(restored.revokedMessageId).toBe(original.revokedMessageId);
      expect(restored.revokedBy).toBe(original.revokedBy);
    });
  });
});

describe('Chat Scenarios', () => {
  describe('Direct Chat (1:1)', () => {
    it('should support creating direct chat with invite data', () => {
      const user1 = generateIdentity('Alice');
      const user2 = generateIdentity('Bob');
      const conversationKey = generateConversationKey();
      
      // User1 creates invite
      const inviteData = generateInviteData('direct-chat-123', conversationKey);
      
      // User2 parses invite
      const parsed = parseInviteData(inviteData);
      
      expect(parsed.conversationId).toBe('direct-chat-123');
      expect(keyToHex(parsed.symmetricKey)).toBe(keyToHex(conversationKey));
    });
  });

  describe('Group Chat (N:N)', () => {
    it('should support multiple participants with same key', () => {
      const users = [
        generateIdentity('Alice'),
        generateIdentity('Bob'),
        generateIdentity('Charlie')
      ];
      
      const conversationKey = generateConversationKey();
      const inviteData = generateInviteData('group-chat-123', conversationKey);
      
      // All users should be able to parse the same invite
      users.forEach(user => {
        const parsed = parseInviteData(inviteData);
        expect(parsed.conversationId).toBe('group-chat-123');
        expect(keyToHex(parsed.symmetricKey)).toBe(keyToHex(conversationKey));
      });
    });
  });

  describe('Message Revoke', () => {
    it('should create valid revoke message with original message reference', () => {
      const originalMsgId = 'original-msg-123';
      const revokeMsg = {
        id: 'revoke-msg-456',
        conversationId: 'conv-789',
        senderId: 'user-abc',
        senderName: 'Alice',
        type: 'revoke',
        content: '',
        timestamp: Date.now(),
        revokedMessageId: originalMsgId,
        revokedBy: 'user-abc',
        revokedAt: Date.now()
      };
      
      const serialized = serializeChatMessage(revokeMsg);
      const restored = deserializeChatMessage(serialized);
      
      expect(restored.type).toBe('revoke');
      expect(restored.revokedMessageId).toBe(originalMsgId);
      expect(restored.revokedBy).toBe('user-abc');
    });

    it('should allow admin to revoke others messages', () => {
      // 模拟管理员撤回他人消息
      const adminId = 'admin-user';
      const originalSenderId = 'regular-user';
      const originalMsgId = 'msg-to-revoke';
      
      const revokeMsg = {
        id: 'revoke-msg',
        conversationId: 'conv-123',
        senderId: adminId,
        senderName: 'Admin',
        type: 'revoke',
        content: '',
        timestamp: Date.now(),
        revokedMessageId: originalMsgId,
        revokedBy: adminId,
        revokedAt: Date.now()
      };
      
      const serialized = serializeChatMessage(revokeMsg);
      const restored = deserializeChatMessage(serialized);
      
      // 撤回者是管理员，不是原发送者
      expect(restored.revokedBy).toBe(adminId);
      expect(restored.revokedBy).not.toBe(originalSenderId);
    });
  });

  describe('Message Deduplication', () => {
    it('should generate unique message IDs', () => {
      const ids = new Set<string>();
      
      for (let i = 0; i < 100; i++) {
        const msg = {
          id: `msg-${Date.now()}-${Math.random()}`,
          conversationId: 'conv-123',
          senderId: 'user-456',
          senderName: 'Test',
          type: 'text',
          content: `Message ${i}`,
          timestamp: Date.now()
        };
        ids.add(msg.id);
      }
      
      expect(ids.size).toBe(100);
    });
  });
});
