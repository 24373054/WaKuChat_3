/**
 * 加密模块
 * 
 * 安全方案说明:
 * 1. 身份密钥: 使用 ECDSA secp256k1 密钥对，用于签名和身份验证
 * 2. 会话密钥: 使用 AES-256-GCM 对称加密，每个会话有独立的密钥
 * 3. 消息加密: 使用 @waku/message-encryption 的对称加密
 * 4. 消息签名: 发送者使用私钥签名，接收者可验证消息来源
 * 
 * 密钥交换策略:
 * - 单聊: 创建会话时生成对称密钥，通过安全渠道（如二维码、链接）分享
 * - 群聊: 群主生成对称密钥，邀请成员时分享密钥
 */

import { 
  generatePrivateKey, 
  getPublicKey,
  generateSymmetricKey 
} from '@waku/message-encryption';
import { createEncoder as createSymmetricEncoder, createDecoder as createSymmetricDecoder } from '@waku/message-encryption/symmetric';
import type { UserIdentity } from './types.js';
import { v4 as uuidv4 } from 'uuid';

/**
 * 生成新的用户身份
 */
export function generateIdentity(displayName: string): UserIdentity {
  const privateKey = generatePrivateKey();
  const publicKey = getPublicKey(privateKey);
  
  return {
    id: uuidv4(),
    publicKey,
    privateKey,
    displayName,
    createdAt: Date.now()
  };
}

/**
 * 生成会话对称密钥
 */
export function generateConversationKey(): Uint8Array {
  return generateSymmetricKey();
}

import type { IRoutingInfo } from '@waku/interfaces';

// 默认路由信息 - clusterId=0 用于本地网络
// 静态分片的 pubsubTopic 格式: /waku/2/rs/{clusterId}/{shardId}
let currentRoutingInfo: IRoutingInfo = {
  clusterId: 0,
  shardId: 0,
  pubsubTopic: '/waku/2/rs/0/0'
};

/**
 * 设置路由信息（用于切换网络）
 */
export function setRoutingInfo(clusterId: number, shardId: number = 0): void {
  currentRoutingInfo = {
    clusterId,
    shardId,
    pubsubTopic: `/waku/2/rs/${clusterId}/${shardId}`
  };
}

/**
 * 创建加密消息编码器
 */
export function createEncryptedEncoder(contentTopic: string, symmetricKey: Uint8Array, sigPrivKey?: Uint8Array): ReturnType<typeof createSymmetricEncoder> {
  return createSymmetricEncoder({
    contentTopic,
    routingInfo: currentRoutingInfo,
    symKey: symmetricKey,
    sigPrivKey
  });
}

/**
 * 创建加密消息解码器
 */
export function createEncryptedDecoder(contentTopic: string, symmetricKey: Uint8Array): ReturnType<typeof createSymmetricDecoder> {
  return createSymmetricDecoder(contentTopic, currentRoutingInfo, symmetricKey);
}

/**
 * 将密钥转换为十六进制字符串（用于存储/分享）
 */
export function keyToHex(key: Uint8Array): string {
  return Array.from(key).map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * 从十六进制字符串恢复密钥
 */
export function hexToKey(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2);
  for (let i = 0; i < hex.length; i += 2) {
    bytes[i / 2] = parseInt(hex.substr(i, 2), 16);
  }
  return bytes;
}

/**
 * 序列化用户身份（用于本地存储）
 */
export function serializeIdentity(identity: UserIdentity): string {
  return JSON.stringify({
    id: identity.id,
    publicKey: keyToHex(identity.publicKey),
    privateKey: keyToHex(identity.privateKey),
    displayName: identity.displayName,
    createdAt: identity.createdAt
  });
}

/**
 * 反序列化用户身份
 */
export function deserializeIdentity(data: string): UserIdentity {
  const parsed = JSON.parse(data);
  return {
    id: parsed.id,
    publicKey: hexToKey(parsed.publicKey),
    privateKey: hexToKey(parsed.privateKey),
    displayName: parsed.displayName,
    createdAt: parsed.createdAt
  };
}

/**
 * 生成会话邀请链接/数据
 * 包含会话ID和对称密钥，用于邀请其他用户加入
 */
export function generateInviteData(conversationId: string, symmetricKey: Uint8Array): string {
  return JSON.stringify({
    conversationId,
    key: keyToHex(symmetricKey)
  });
}

/**
 * 解析会话邀请数据
 */
export function parseInviteData(inviteData: string): { conversationId: string; symmetricKey: Uint8Array } {
  const parsed = JSON.parse(inviteData);
  return {
    conversationId: parsed.conversationId,
    symmetricKey: hexToKey(parsed.key)
  };
}
