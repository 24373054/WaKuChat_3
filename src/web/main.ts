/**
 * WakuChat Web Demo
 * 网页聊天客户端
 */

import { WakuChat } from '../sdk/index.js';
import type { ChatMessage, Conversation, UserIdentity } from '../sdk/types.js';

class ChatApp {
  private chat: WakuChat;
  private currentConversation: Conversation | null = null;
  private identity: UserIdentity | null = null;
  private usePublicNetwork: boolean = true; // 默认使用公共网络

  // DOM 元素
  private loginScreen!: HTMLElement;
  private mainScreen!: HTMLElement;
  private usernameInput!: HTMLInputElement;
  private loginBtn!: HTMLButtonElement;
  private loginStatus!: HTMLElement;
  private currentUserSpan!: HTMLElement;
  private statusDot!: HTMLElement;
  private statusText!: HTMLElement;
  private conversationList!: HTMLElement;
  private chatArea!: HTMLElement;
  private welcomeScreen!: HTMLElement;
  private createModal!: HTMLElement;
  private joinModal!: HTMLElement;
  private inviteModal!: HTMLElement;

  constructor() {
    // 从 URL 参数读取网络配置
    const params = new URLSearchParams(window.location.search);
    this.usePublicNetwork = params.get('local') !== 'true';
    
    this.chat = new WakuChat({ 
      useLocalNetwork: !this.usePublicNetwork,
      usePublicNetwork: this.usePublicNetwork
    });
    this.initElements();
    this.bindEvents();
  }

  private initElements(): void {
    this.loginScreen = document.getElementById('login-screen')!;
    this.mainScreen = document.getElementById('main-screen')!;
    this.usernameInput = document.getElementById('username-input') as HTMLInputElement;
    this.loginBtn = document.getElementById('login-btn') as HTMLButtonElement;
    this.loginStatus = document.getElementById('login-status')!;
    this.currentUserSpan = document.getElementById('current-user')!;
    this.statusDot = document.getElementById('status-dot')!;
    this.statusText = document.getElementById('status-text')!;
    this.conversationList = document.getElementById('conversation-list')!;
    this.chatArea = document.getElementById('chat-area')!;
    this.welcomeScreen = document.getElementById('welcome-screen')!;
    this.createModal = document.getElementById('create-modal')!;
    this.joinModal = document.getElementById('join-modal')!;
    this.inviteModal = document.getElementById('invite-modal')!;
  }

  private bindEvents(): void {
    // 登录
    this.loginBtn.addEventListener('click', () => this.login());
    this.usernameInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.login();
    });

    // 创建会话
    document.getElementById('create-chat-btn')!.addEventListener('click', () => {
      this.createModal.classList.remove('hidden');
    });
    document.getElementById('cancel-create')!.addEventListener('click', () => {
      this.createModal.classList.add('hidden');
    });
    document.getElementById('confirm-create')!.addEventListener('click', () => this.createConversation());

    // 加入会话
    document.getElementById('join-chat-btn')!.addEventListener('click', () => {
      this.joinModal.classList.remove('hidden');
    });
    document.getElementById('cancel-join')!.addEventListener('click', () => {
      this.joinModal.classList.add('hidden');
    });
    document.getElementById('confirm-join')!.addEventListener('click', () => this.joinConversation());

    // 邀请模态框
    document.getElementById('copy-invite')!.addEventListener('click', () => this.copyInviteData());
    document.getElementById('close-invite')!.addEventListener('click', () => {
      this.inviteModal.classList.add('hidden');
    });

    // SDK 事件
    this.chat.on('connected', () => {
      this.statusDot.className = 'status-dot connected';
      this.statusText.textContent = '已连接';
    });

    this.chat.on('disconnected', () => {
      this.statusDot.className = 'status-dot disconnected';
      this.statusText.textContent = '已断开';
    });

    this.chat.on('message', (data) => {
      const msg = data as ChatMessage;
      if (this.currentConversation && msg.conversationId === this.currentConversation.id) {
        this.appendMessage(msg);
      }
      this.updateConversationList();
    });

    this.chat.on('revoke', (data) => {
      const { conversationId, messageId } = data as { conversationId: string; messageId: string };
      if (this.currentConversation && conversationId === this.currentConversation.id) {
        this.updateMessageAsRevoked(messageId);
      }
    });
  }

  private async login(): Promise<void> {
    const username = this.usernameInput.value.trim();
    if (!username) {
      this.loginStatus.textContent = '请输入昵称';
      return;
    }

    this.loginBtn.disabled = true;
    const networkType = this.usePublicNetwork ? '公共 Waku 网络' : '本地网络';
    this.loginStatus.textContent = `正在连接到${networkType}...`;

    try {
      this.identity = await this.chat.init(username);
      this.currentUserSpan.textContent = this.identity.displayName;
      
      this.loginScreen.classList.add('hidden');
      this.mainScreen.classList.remove('hidden');
      
      this.updateConversationList();
    } catch (error) {
      this.loginStatus.textContent = `连接失败: ${error}`;
      this.loginBtn.disabled = false;
    }
  }

  private async createConversation(): Promise<void> {
    const type = (document.getElementById('chat-type') as HTMLSelectElement).value;
    const name = (document.getElementById('chat-name') as HTMLInputElement).value.trim();

    if (!name) {
      alert('请输入会话名称');
      return;
    }

    try {
      let result;
      if (type === 'direct') {
        result = await this.chat.createDirectChat('', name);
      } else {
        result = await this.chat.createGroupChat(name);
      }

      this.createModal.classList.add('hidden');
      (document.getElementById('chat-name') as HTMLInputElement).value = '';

      // 显示邀请数据
      document.getElementById('invite-data-display')!.textContent = result.inviteData;
      this.inviteModal.classList.remove('hidden');

      this.updateConversationList();
      this.selectConversation(result.conversation.id);
    } catch (error) {
      alert(`创建失败: ${error}`);
    }
  }

  private async joinConversation(): Promise<void> {
    const inviteData = (document.getElementById('invite-data-input') as HTMLTextAreaElement).value.trim();
    const name = (document.getElementById('join-chat-name') as HTMLInputElement).value.trim();

    if (!inviteData) {
      alert('请粘贴邀请数据');
      return;
    }

    try {
      const conversation = await this.chat.joinConversation(inviteData, name || undefined);
      
      this.joinModal.classList.add('hidden');
      (document.getElementById('invite-data-input') as HTMLTextAreaElement).value = '';
      (document.getElementById('join-chat-name') as HTMLInputElement).value = '';

      this.updateConversationList();
      this.selectConversation(conversation.id);
    } catch (error) {
      alert(`加入失败: ${error}`);
    }
  }

  private copyInviteData(): void {
    const data = document.getElementById('invite-data-display')!.textContent || '';
    navigator.clipboard.writeText(data).then(() => {
      const btn = document.getElementById('copy-invite')!;
      btn.textContent = '已复制!';
      setTimeout(() => {
        btn.textContent = '复制';
      }, 2000);
    });
  }

  private updateConversationList(): void {
    const conversations = this.chat.getConversations();
    
    this.conversationList.innerHTML = conversations.map(conv => `
      <div class="conversation-item ${this.currentConversation?.id === conv.id ? 'active' : ''}" 
           data-id="${conv.id}">
        <div class="name">${conv.type === 'direct' ? '💬' : '👥'} ${conv.name}</div>
        <div class="type">${conv.type === 'direct' ? '单聊' : '群聊'}</div>
      </div>
    `).join('');

    // 绑定点击事件
    this.conversationList.querySelectorAll('.conversation-item').forEach(item => {
      item.addEventListener('click', () => {
        const id = item.getAttribute('data-id')!;
        this.selectConversation(id);
      });
    });
  }

  private selectConversation(conversationId: string): void {
    const conversation = this.chat.getConversation(conversationId);
    if (!conversation) return;

    this.currentConversation = conversation;
    this.updateConversationList();
    this.renderChatArea();
  }

  private renderChatArea(): void {
    if (!this.currentConversation) {
      this.chatArea.innerHTML = `
        <div class="welcome-screen">
          <h2>👋 欢迎使用 WakuChat</h2>
          <p>选择一个会话开始聊天，或创建新的会话</p>
        </div>
      `;
      return;
    }

    const conv = this.currentConversation;
    const messages = this.chat.getMessages(conv.id);

    this.chatArea.innerHTML = `
      <div class="chat-header">
        <h2>${conv.type === 'direct' ? '💬' : '👥'} ${conv.name}</h2>
        <div class="chat-header-actions">
          <button class="btn-secondary" id="show-invite-btn">邀请</button>
          <button class="btn-secondary" id="fetch-history-btn">历史</button>
        </div>
      </div>
      <div class="messages-container" id="messages-container">
        ${messages.map(msg => this.renderMessage(msg)).join('')}
      </div>
      <div class="chat-input-area">
        <input type="text" id="message-input" placeholder="输入消息..." />
        <button id="send-btn">发送</button>
      </div>
    `;

    // 绑定事件
    const messageInput = document.getElementById('message-input') as HTMLInputElement;
    const sendBtn = document.getElementById('send-btn')!;

    sendBtn.addEventListener('click', () => this.sendMessage());
    messageInput.addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.sendMessage();
    });

    document.getElementById('show-invite-btn')!.addEventListener('click', () => {
      if (this.currentConversation) {
        const inviteData = JSON.stringify({
          conversationId: this.currentConversation.id,
          key: Array.from(this.currentConversation.symmetricKey).map(b => b.toString(16).padStart(2, '0')).join('')
        });
        document.getElementById('invite-data-display')!.textContent = inviteData;
        this.inviteModal.classList.remove('hidden');
      }
    });

    document.getElementById('fetch-history-btn')!.addEventListener('click', () => this.fetchHistory());

    // 滚动到底部
    this.scrollToBottom();

    // 绑定消息操作
    this.bindMessageActions();
  }

  private renderMessage(msg: ChatMessage): string {
    const isSent = msg.senderId === this.identity?.id;
    const time = new Date(msg.timestamp).toLocaleTimeString();
    const isRevoked = msg.status === 'revoked';

    return `
      <div class="message ${isSent ? 'sent' : 'received'} ${isRevoked ? 'revoked' : ''}" data-id="${msg.id}">
        ${!isSent ? `<div class="message-sender">${msg.senderName}</div>` : ''}
        <div class="message-bubble">
          ${isRevoked ? '[消息已撤回]' : msg.content}
        </div>
        <div class="message-time">${time}</div>
        ${!isRevoked ? `
          <div class="message-actions">
            ${isSent ? `<button class="revoke-btn" data-id="${msg.id}">撤回</button>` : ''}
            <button class="delete-btn" data-id="${msg.id}">删除</button>
          </div>
        ` : ''}
      </div>
    `;
  }

  private bindMessageActions(): void {
    document.querySelectorAll('.revoke-btn').forEach(btn => {
      btn.addEventListener('click', async (e) => {
        const msgId = (e.target as HTMLElement).getAttribute('data-id')!;
        await this.revokeMessage(msgId);
      });
    });

    document.querySelectorAll('.delete-btn').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const msgId = (e.target as HTMLElement).getAttribute('data-id')!;
        this.deleteMessage(msgId);
      });
    });
  }

  private async sendMessage(): Promise<void> {
    if (!this.currentConversation) return;

    const input = document.getElementById('message-input') as HTMLInputElement;
    const content = input.value.trim();
    if (!content) return;

    input.value = '';
    input.disabled = true;

    const result = await this.chat.sendMessage(this.currentConversation.id, content);
    
    input.disabled = false;
    input.focus();

    if (result.success) {
      // 添加发送的消息到界面
      const msg: ChatMessage = {
        id: result.messageId!,
        conversationId: this.currentConversation.id,
        senderId: this.identity!.id,
        senderName: this.identity!.displayName,
        type: 'text',
        content,
        timestamp: Date.now(),
        status: 'sent'
      };
      this.appendMessage(msg);
    } else {
      alert(`发送失败: ${result.error}`);
    }
  }

  private appendMessage(msg: ChatMessage): void {
    const container = document.getElementById('messages-container');
    if (!container) return;

    // 检查是否已存在
    if (container.querySelector(`[data-id="${msg.id}"]`)) return;

    container.insertAdjacentHTML('beforeend', this.renderMessage(msg));
    this.bindMessageActions();
    this.scrollToBottom();
  }

  private updateMessageAsRevoked(messageId: string): void {
    const msgEl = document.querySelector(`.message[data-id="${messageId}"]`);
    if (msgEl) {
      msgEl.classList.add('revoked');
      const bubble = msgEl.querySelector('.message-bubble');
      if (bubble) {
        bubble.textContent = '[消息已撤回]';
      }
      const actions = msgEl.querySelector('.message-actions');
      if (actions) {
        actions.remove();
      }
    }
  }

  private async revokeMessage(messageId: string): Promise<void> {
    if (!this.currentConversation) return;

    const result = await this.chat.revokeMessage(this.currentConversation.id, messageId);
    if (result.success) {
      this.updateMessageAsRevoked(messageId);
    } else {
      alert(`撤回失败: ${result.error}`);
    }
  }

  private deleteMessage(messageId: string): void {
    if (!this.currentConversation) return;

    this.chat.deleteMessageLocally(this.currentConversation.id, messageId);
    
    const msgEl = document.querySelector(`.message[data-id="${messageId}"]`);
    if (msgEl) {
      msgEl.remove();
    }
  }

  private async fetchHistory(): Promise<void> {
    if (!this.currentConversation) return;

    try {
      const history = await this.chat.queryHistory(this.currentConversation.id, { limit: 50 });
      
      const container = document.getElementById('messages-container');
      if (container) {
        container.innerHTML = history.map(msg => this.renderMessage(msg)).join('');
        this.bindMessageActions();
        this.scrollToBottom();
      }
    } catch (error) {
      alert(`获取历史失败: ${error}`);
    }
  }

  private scrollToBottom(): void {
    const container = document.getElementById('messages-container');
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  }
}

// 启动应用
new ChatApp();
