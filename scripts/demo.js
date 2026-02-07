/**
 * WakuChat 自动演示脚本
 * 演示单聊、群聊、撤回功能
 */

import { WakuChat } from '../dist/sdk/index.js';

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

async function demo() {
  console.log('🚀 WakuChat Demo Starting...\n');
  console.log('=' .repeat(50));

  // 创建三个用户
  const alice = new WakuChat({ useLocalNetwork: true });
  const bob = new WakuChat({ useLocalNetwork: true });
  const charlie = new WakuChat({ useLocalNetwork: true });

  try {
    // 初始化用户
    console.log('\n📝 Initializing users...');
    const aliceId = await alice.init('Alice');
    const bobId = await bob.init('Bob');
    const charlieId = await charlie.init('Charlie');
    
    console.log(`  ✓ Alice: ${aliceId.id.slice(0, 8)}`);
    console.log(`  ✓ Bob: ${bobId.id.slice(0, 8)}`);
    console.log(`  ✓ Charlie: ${charlieId.id.slice(0, 8)}`);

    await sleep(3000); // 等待连接

    // ========== 单聊演示 ==========
    console.log('\n' + '=' .repeat(50));
    console.log('💬 DEMO 1: Direct Chat (Alice <-> Bob)');
    console.log('=' .repeat(50));

    // Alice 创建单聊
    console.log('\n1. Alice creates direct chat...');
    const { conversation: directChat, inviteData: directInvite } = 
      await alice.createDirectChat(bobId.id, 'Alice-Bob Chat');
    console.log(`   ✓ Created: ${directChat.name}`);

    // Bob 加入
    console.log('\n2. Bob joins the chat...');
    await bob.joinConversation(directInvite, 'Chat with Alice');
    console.log('   ✓ Bob joined');

    // 设置消息监听
    let bobReceivedMsg = null;
    bob.subscribe(directChat.id, (msg) => {
      if (msg.senderId !== bobId.id) {
        console.log(`   📨 Bob received: "${msg.content}" from ${msg.senderName}`);
        bobReceivedMsg = msg;
      }
    });

    let aliceReceivedMsg = null;
    alice.subscribe(directChat.id, (msg) => {
      if (msg.senderId !== aliceId.id) {
        console.log(`   📨 Alice received: "${msg.content}" from ${msg.senderName}`);
        aliceReceivedMsg = msg;
      }
    });

    await sleep(2000);

    // Alice 发送消息
    console.log('\n3. Alice sends message...');
    const aliceMsg = await alice.sendMessage(directChat.id, 'Hello Bob! 👋');
    console.log(`   ✓ Sent (${aliceMsg.messageId?.slice(0, 8)})`);

    await sleep(3000);

    // Bob 回复
    console.log('\n4. Bob replies...');
    const bobMsg = await bob.sendMessage(directChat.id, 'Hi Alice! Nice to meet you! 😊');
    console.log(`   ✓ Sent (${bobMsg.messageId?.slice(0, 8)})`);

    await sleep(3000);

    // ========== 群聊演示 ==========
    console.log('\n' + '=' .repeat(50));
    console.log('👥 DEMO 2: Group Chat (Alice, Bob, Charlie)');
    console.log('=' .repeat(50));

    // Alice 创建群聊
    console.log('\n1. Alice creates group chat...');
    const { conversation: groupChat, inviteData: groupInvite } = 
      await alice.createGroupChat('WakuChat Team');
    console.log(`   ✓ Created: ${groupChat.name}`);

    // Bob 和 Charlie 加入
    console.log('\n2. Bob and Charlie join...');
    await bob.joinConversation(groupInvite, 'WakuChat Team');
    await charlie.joinConversation(groupInvite, 'WakuChat Team');
    console.log('   ✓ Bob joined');
    console.log('   ✓ Charlie joined');

    // 设置群聊消息监听
    const groupMessages = [];
    
    bob.subscribe(groupChat.id, (msg) => {
      if (msg.senderId !== bobId.id) {
        console.log(`   📨 Bob received: "${msg.content}" from ${msg.senderName}`);
        groupMessages.push({ receiver: 'Bob', msg });
      }
    });

    charlie.subscribe(groupChat.id, (msg) => {
      if (msg.senderId !== charlieId.id) {
        console.log(`   📨 Charlie received: "${msg.content}" from ${msg.senderName}`);
        groupMessages.push({ receiver: 'Charlie', msg });
      }
    });

    alice.subscribe(groupChat.id, (msg) => {
      if (msg.senderId !== aliceId.id) {
        console.log(`   📨 Alice received: "${msg.content}" from ${msg.senderName}`);
        groupMessages.push({ receiver: 'Alice', msg });
      }
    });

    await sleep(2000);

    // 群聊消息
    console.log('\n3. Group chat messages...');
    
    await alice.sendMessage(groupChat.id, 'Welcome everyone to WakuChat! 🎉');
    await sleep(2000);
    
    await bob.sendMessage(groupChat.id, 'Thanks Alice! This is awesome! 🚀');
    await sleep(2000);
    
    const charlieResult = await charlie.sendMessage(groupChat.id, 'Hello team! Excited to be here! 💪');
    await sleep(3000);

    // ========== 撤回演示 ==========
    console.log('\n' + '=' .repeat(50));
    console.log('🔄 DEMO 3: Message Revoke');
    console.log('=' .repeat(50));

    // Charlie 发送一条消息然后撤回
    console.log('\n1. Charlie sends a message...');
    const toRevoke = await charlie.sendMessage(groupChat.id, 'Oops, wrong message! 😅');
    console.log(`   ✓ Sent (${toRevoke.messageId?.slice(0, 8)})`);

    await sleep(3000);

    console.log('\n2. Charlie revokes the message...');
    const revokeResult = await charlie.revokeMessage(groupChat.id, toRevoke.messageId);
    if (revokeResult.success) {
      console.log('   ✓ Message revoked successfully');
    } else {
      console.log(`   ✗ Revoke failed: ${revokeResult.error}`);
    }

    await sleep(3000);

    // 验证撤回状态
    console.log('\n3. Verifying revoke status...');
    const aliceMessages = alice.getMessages(groupChat.id);
    const revokedMsg = aliceMessages.find(m => m.id === toRevoke.messageId);
    if (revokedMsg) {
      console.log(`   Alice sees: "${revokedMsg.content}" (status: ${revokedMsg.status})`);
    }

    // ========== 本地删除演示 ==========
    console.log('\n' + '=' .repeat(50));
    console.log('🗑️ DEMO 4: Local Delete');
    console.log('=' .repeat(50));

    console.log('\n1. Bob deletes a message locally...');
    const bobMessages = bob.getMessages(groupChat.id);
    if (bobMessages.length > 0) {
      const msgToDelete = bobMessages[0];
      bob.deleteMessageLocally(groupChat.id, msgToDelete.id);
      console.log(`   ✓ Deleted message ${msgToDelete.id.slice(0, 8)} locally`);
      
      const afterDelete = bob.getMessages(groupChat.id);
      console.log(`   Bob's message count: ${bobMessages.length} -> ${afterDelete.length}`);
      console.log('   (Other users still see the message)');
    }

    // ========== 总结 ==========
    console.log('\n' + '=' .repeat(50));
    console.log('✅ DEMO COMPLETE');
    console.log('=' .repeat(50));
    console.log('\nSummary:');
    console.log('  • Direct chat: Alice <-> Bob ✓');
    console.log('  • Group chat: Alice, Bob, Charlie ✓');
    console.log('  • Message revoke: Charlie revoked message ✓');
    console.log('  • Local delete: Bob deleted locally ✓');

  } catch (error) {
    console.error('\n❌ Demo error:', error);
  } finally {
    // 清理
    console.log('\n🧹 Cleaning up...');
    await alice.close();
    await bob.close();
    await charlie.close();
    console.log('   ✓ All connections closed');
    console.log('\n👋 Demo finished!\n');
  }
}

demo().catch(console.error);
