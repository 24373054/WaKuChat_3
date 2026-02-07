/**
 * WakuChat 配置
 */

// 本地网络配置 (使用 @waku/run)
export const LOCAL_NETWORK = {
  bootstrapPeers: [
    '/ip4/127.0.0.1/tcp/60000/ws/p2p/16Uiu2HAmF6oAsd23RMAnZb3NJgxXrExxBTPMdEoih232iAZkviU2',
    '/ip4/127.0.0.1/tcp/60001/ws/p2p/16Uiu2HAm5aZU47YkiUoARqivbCXwuFPzFFXXiURAorySqAQbL6EQ'
  ],
  clusterId: 0,
  numShards: 8
};

// 公共测试网络配置 (The Waku Network)
export const PUBLIC_NETWORK = {
  // 使用默认引导节点
  useDefaultBootstrap: true,
  clusterId: 1,
  numShards: 8
};
