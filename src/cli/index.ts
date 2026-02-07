#!/usr/bin/env node
/**
 * WakuChat CLI Demo
 * 命令行聊天客户端
 */

import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import { WakuChat } from '../sdk/index.js';
import type { ChatMessage, Conversation } from '../sdk/types.js';

const program = new Command();

program
  .name('wakuchat')
  .description('WakuChat CLI - Encrypted P2P Chat')
  .version('1.0.0')
  .option('-u, --user <name>', 'User display name')
  .option('-l, --local', 'Use local network (default)', true)
  .option('-p, --public', 'Use public Waku network');

program.parse();

const options = program.opts();

class ChatCLI {
  private chat: WakuChat;
  private currentConversation: Conversation | null = null;
  private running = true;

  constructor() {
    const usePublic = options.public === true;
    this.chat = new WakuChat({ 
      useLocalNetwork: !usePublic,
      usePublicNetwork: usePublic
    });
  }

  async start(): Promise<void> {
    console.log(chalk.cyan('\n🚀 WakuChat CLI Starting...\n'));

    // 获取用户名
    let userName = options.user;
    if (!userName) {
      const answer = await inquirer.prompt([{
        type: 'input',
        name: 'name',
        message: 'Enter your display name:',
        validate: (input: string) => input.length > 0 || 'Name is required'
      }]);
      userName = answer.name;
    }

    // 初始化 SDK
    try {
      const identity = await this.chat.init(userName);
      console.log(chalk.green(`✓ Logged in as: ${identity.displayName}`));
      console.log(chalk.gray(`  User ID: ${identity.id}`));
    } catch (error) {
      console.error(chalk.red('Failed to initialize:', error));
      process.exit(1);
    }

    // 设置事件监听
    this.setupEventListeners();

    // 主循环
    await this.mainLoop();
  }

  private setupEventListeners(): void {
    this.chat.on('message', (data) => {
      const msg = data as ChatMessage;
      if (this.currentConversation && msg.conversationId === this.currentConversation.id) {
        if (msg.senderId !== this.chat.getIdentity()?.id) {
          this.printMessage(msg);
        }
      }
    });

    this.chat.on('revoke', (data) => {
      const { conversationId, messageId, revokedBy } = data as { conversationId: string; messageId: string; revokedBy: string };
      if (this.currentConversation && conversationId === this.currentConversation.id) {
        console.log(chalk.yellow(`\n⚠ Message ${messageId.slice(0, 8)} was revoked by ${revokedBy.slice(0, 8)}`));
      }
    });

    this.chat.on('connected', () => {
      console.log(chalk.green('✓ Connected to Waku network'));
    });

    this.chat.on('disconnected', () => {
      console.log(chalk.yellow('⚠ Disconnected from Waku network'));
    });
  }

  private async mainLoop(): Promise<void> {
    while (this.running) {
      const action = await this.showMainMenu();
      await this.handleAction(action);
    }
  }

  private async showMainMenu(): Promise<string> {
    const conversations = this.chat.getConversations();
    
    const choices = [
      { name: '📝 Create Direct Chat', value: 'create_direct' },
      { name: '👥 Create Group Chat', value: 'create_group' },
      { name: '🔗 Join via Invite', value: 'join' },
      new inquirer.Separator(),
      ...conversations.map(c => ({
        name: `${c.type === 'direct' ? '💬' : '👥'} ${c.name}`,
        value: `chat:${c.id}`
      })),
      new inquirer.Separator(),
      { name: '🚪 Exit', value: 'exit' }
    ];

    const { action } = await inquirer.prompt([{
      type: 'list',
      name: 'action',
      message: 'What would you like to do?',
      choices
    }]);

    return action;
  }

  private async handleAction(action: string): Promise<void> {
    if (action === 'exit') {
      await this.exit();
      return;
    }

    if (action === 'create_direct') {
      await this.createDirectChat();
      return;
    }

    if (action === 'create_group') {
      await this.createGroupChat();
      return;
    }

    if (action === 'join') {
      await this.joinConversation();
      return;
    }

    if (action.startsWith('chat:')) {
      const conversationId = action.replace('chat:', '');
      await this.enterChat(conversationId);
      return;
    }
  }

  private async createDirectChat(): Promise<void> {
    const { participantId, name } = await inquirer.prompt([
      {
        type: 'input',
        name: 'participantId',
        message: 'Enter participant User ID:',
        validate: (input: string) => input.length > 0 || 'User ID is required'
      },
      {
        type: 'input',
        name: 'name',
        message: 'Chat name (optional):'
      }
    ]);

    const { conversation, inviteData } = await this.chat.createDirectChat(participantId, name || undefined);
    
    console.log(chalk.green(`\n✓ Direct chat created: ${conversation.name}`));
    console.log(chalk.cyan('\n📋 Share this invite data with the other user:'));
    console.log(chalk.white(inviteData));
    console.log('');
  }

  private async createGroupChat(): Promise<void> {
    const { name } = await inquirer.prompt([{
      type: 'input',
      name: 'name',
      message: 'Group name:',
      validate: (input: string) => input.length > 0 || 'Name is required'
    }]);

    const { conversation, inviteData } = await this.chat.createGroupChat(name);
    
    console.log(chalk.green(`\n✓ Group chat created: ${conversation.name}`));
    console.log(chalk.cyan('\n📋 Share this invite data with others:'));
    console.log(chalk.white(inviteData));
    console.log('');
  }

  private async joinConversation(): Promise<void> {
    const { inviteData, name } = await inquirer.prompt([
      {
        type: 'input',
        name: 'inviteData',
        message: 'Paste invite data:',
        validate: (input: string) => {
          try {
            JSON.parse(input);
            return true;
          } catch {
            return 'Invalid invite data';
          }
        }
      },
      {
        type: 'input',
        name: 'name',
        message: 'Conversation name (optional):'
      }
    ]);

    try {
      const conversation = await this.chat.joinConversation(inviteData, name || undefined);
      console.log(chalk.green(`\n✓ Joined conversation: ${conversation.name}`));
    } catch (error) {
      console.error(chalk.red('Failed to join:', error));
    }
  }

  private async enterChat(conversationId: string): Promise<void> {
    const conversation = this.chat.getConversation(conversationId);
    if (!conversation) {
      console.log(chalk.red('Conversation not found'));
      return;
    }

    this.currentConversation = conversation;
    console.log(chalk.cyan(`\n📨 Entering: ${conversation.name}`));
    console.log(chalk.gray('Commands:'));
    console.log(chalk.gray('  /back     - 返回主菜单'));
    console.log(chalk.gray('  /revoke <id> - 撤回消息'));
    console.log(chalk.gray('  /delete <id> - 本地删除'));
    console.log(chalk.gray('  /history  - 查看历史消息'));
    console.log(chalk.gray('  /info     - 会话信息\n'));

    // 显示最近消息
    const messages = this.chat.getMessages(conversationId);
    if (messages.length > 0) {
      console.log(chalk.gray('--- Recent Messages ---'));
      messages.slice(-10).forEach(msg => this.printMessage(msg));
      console.log(chalk.gray('--- End ---\n'));
    }

    // 订阅新消息
    const unsubscribe = this.chat.subscribe(conversationId, (msg) => {
      if (msg.senderId !== this.chat.getIdentity()?.id) {
        this.printMessage(msg);
      }
    });

    // 聊天循环
    let inChat = true;
    while (inChat) {
      const { input } = await inquirer.prompt([{
        type: 'input',
        name: 'input',
        message: chalk.green('>'),
        prefix: ''
      }]);

      if (input.startsWith('/')) {
        const result = await this.handleCommand(input);
        if (result === 'back') {
          inChat = false;
        }
      } else if (input.trim()) {
        const result = await this.chat.sendMessage(conversationId, input);
        if (result.success) {
          console.log(chalk.gray(`  ✓ Sent (${result.messageId?.slice(0, 8)})`));
        } else {
          console.log(chalk.red(`  ✗ Failed: ${result.error}`));
        }
      }
    }

    unsubscribe();
    this.currentConversation = null;
  }

  private async handleCommand(input: string): Promise<string | void> {
    const parts = input.slice(1).split(' ');
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    switch (cmd) {
      case 'back':
        return 'back';

      case 'revoke':
        if (!args[0]) {
          console.log(chalk.yellow('Usage: /revoke <messageId>'));
          return;
        }
        await this.revokeMessage(args[0]);
        break;

      case 'delete':
        if (!args[0]) {
          console.log(chalk.yellow('Usage: /delete <messageId>'));
          return;
        }
        this.deleteMessage(args[0]);
        break;

      case 'history':
        await this.showHistory();
        break;

      case 'info':
        this.showConversationInfo();
        break;

      default:
        console.log(chalk.yellow('Unknown command. Available: /back, /revoke, /delete, /history, /info'));
    }
  }

  private async revokeMessage(messageId: string): Promise<void> {
    if (!this.currentConversation) return;

    // 支持短ID匹配
    const messages = this.chat.getMessages(this.currentConversation.id);
    const targetMsg = messages.find(m => m.id.startsWith(messageId));
    
    if (!targetMsg) {
      console.log(chalk.red('Message not found'));
      return;
    }

    const result = await this.chat.revokeMessage(this.currentConversation.id, targetMsg.id);
    if (result.success) {
      console.log(chalk.green(`✓ Message revoked`));
    } else {
      console.log(chalk.red(`✗ Failed: ${result.error}`));
    }
  }

  private deleteMessage(messageId: string): void {
    if (!this.currentConversation) return;

    const messages = this.chat.getMessages(this.currentConversation.id);
    const targetMsg = messages.find(m => m.id.startsWith(messageId));
    
    if (!targetMsg) {
      console.log(chalk.red('Message not found'));
      return;
    }

    this.chat.deleteMessageLocally(this.currentConversation.id, targetMsg.id);
    console.log(chalk.green('✓ Message deleted locally'));
  }

  private async showHistory(): Promise<void> {
    if (!this.currentConversation) return;

    console.log(chalk.cyan('\n📜 Fetching history from Store nodes...'));
    
    try {
      const history = await this.chat.queryHistory(this.currentConversation.id, { limit: 50 });
      
      if (history.length === 0) {
        console.log(chalk.gray('No history found'));
      } else {
        console.log(chalk.gray(`--- History (${history.length} messages) ---`));
        history.forEach(msg => this.printMessage(msg));
        console.log(chalk.gray('--- End ---'));
      }
    } catch (error) {
      console.log(chalk.red('Failed to fetch history:', error));
    }
    console.log('');
  }

  private showConversationInfo(): void {
    if (!this.currentConversation) return;

    const conv = this.currentConversation;
    console.log(chalk.cyan('\n📋 Conversation Info:'));
    console.log(`  ID: ${conv.id}`);
    console.log(`  Name: ${conv.name}`);
    console.log(`  Type: ${conv.type}`);
    console.log(`  Participants: ${conv.participants.length}`);
    console.log(`  Admins: ${conv.admins.join(', ') || 'None'}`);
    console.log(`  Created: ${new Date(conv.createdAt).toLocaleString()}`);
    console.log('');
  }

  private printMessage(msg: ChatMessage): void {
    const time = new Date(msg.timestamp).toLocaleTimeString();
    const idShort = msg.id.slice(0, 8);
    
    if (msg.status === 'revoked') {
      console.log(chalk.gray(`[${time}] ${msg.senderName}: [消息已撤回] (${idShort})`));
    } else {
      const isMe = msg.senderId === this.chat.getIdentity()?.id;
      const nameColor = isMe ? chalk.blue : chalk.magenta;
      console.log(`[${time}] ${nameColor(msg.senderName)}: ${msg.content} ${chalk.gray(`(${idShort})`)}`);
    }
  }

  private async exit(): Promise<void> {
    console.log(chalk.cyan('\n👋 Goodbye!\n'));
    this.running = false;
    await this.chat.close();
    process.exit(0);
  }
}

// 启动 CLI
const cli = new ChatCLI();
cli.start().catch(console.error);
