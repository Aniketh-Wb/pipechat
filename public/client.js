const socket = io();

const joinScreen      = document.getElementById('join-screen');
const chatScreen      = document.getElementById('chat-screen');
const usernameInput   = document.getElementById('username-input');
const roomInput       = document.getElementById('room-input');
const joinBtn         = document.getElementById('join-btn');
const messagesDiv     = document.getElementById('messages');
const messageInput    = document.getElementById('message-input');
const sendBtn         = document.getElementById('send-btn');
const roomName        = document.getElementById('room-name');
const headerRoom      = document.getElementById('header-room');
const onlineCount     = document.getElementById('online-count');
const typingIndicator = document.getElementById('typing-indicator');
const replyBar        = document.getElementById('reply-bar');
const replyPreview    = document.getElementById('reply-preview');
const cancelReply     = document.getElementById('cancel-reply');
const emojiBtn        = document.getElementById('emoji-btn');
const emojiPicker     = document.getElementById('emoji-picker');

let username    = '';
let room        = '';
let typingTimeout;
let replyTo     = null; // { msgId, username, text }
let editingMsgId = null;

// ── Emojis ──
const EMOJIS = [
  '😀','😂','😍','😎','😭','😅','🤔','😏',
  '👍','👎','🔥','❤️','💯','🎉','👀','🙌',
  '😤','🤯','😴','🥳','😇','🤝','💀','⚡',
  '🚀','💻','🛠️','📦','🔧','⌨️','🖥️','📡'
];

EMOJIS.forEach(emoji => {
  const btn = document.createElement('button');
  btn.textContent = emoji;
  btn.className = 'emoji-item';
  btn.addEventListener('click', () => {
    messageInput.value += emoji;
    messageInput.focus();
    emojiPicker.classList.add('hidden');
  });
  emojiPicker.appendChild(btn);
});

emojiBtn.addEventListener('click', (e) => {
  e.stopPropagation();
  emojiPicker.classList.toggle('hidden');
});

document.addEventListener('click', () => {
  emojiPicker.classList.add('hidden');
});

emojiPicker.addEventListener('click', e => e.stopPropagation());

// ── Join room ──
joinBtn.addEventListener('click', () => {
  username = usernameInput.value.trim();
  room     = roomInput.value.trim().replace('#', '');
  if (!username || !room) return alert('Please enter your name and a room.');

  socket.emit('join-room', { username, room });
  joinScreen.classList.add('hidden');
  chatScreen.classList.remove('hidden');
  roomName.textContent  = '#' + room;
  headerRoom.textContent = '#' + room;
});

// ── Send / Edit message ──
function sendMessage() {
  const text = messageInput.value.trim();
  if (!text) return;

  // If editing
  if (editingMsgId) {
    socket.emit('edit-message', { msgId: editingMsgId, newText: text });
    editingMsgId = null;
    messageInput.value = '';
    sendBtn.textContent = 'Send';
    messageInput.placeholder = 'Send a message...';
    return;
  }

  const msgId = Date.now() + '-' + Math.random().toString(36).slice(2);
  socket.emit('send-message', { text, replyTo, msgId });
  messageInput.value = '';
  socket.emit('typing-stop');

  // Clear reply
  replyTo = null;
  replyBar.classList.add('hidden');
}

sendBtn.addEventListener('click', sendMessage);
messageInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendMessage();
  if (e.key === 'Escape' && editingMsgId) cancelEdit();
});

// ── Typing indicator ──
messageInput.addEventListener('input', () => {
  if (editingMsgId) return;
  socket.emit('typing-start');
  clearTimeout(typingTimeout);
  typingTimeout = setTimeout(() => socket.emit('typing-stop'), 1500);
});

// ── Reply ──
cancelReply.addEventListener('click', () => {
  replyTo = null;
  replyBar.classList.add('hidden');
});

function startReply(msgId, sender, text) {
  replyTo = { msgId, username: sender, text };
  replyPreview.textContent = `Replying to ${sender}: "${text.slice(0, 40)}${text.length > 40 ? '...' : ''}"`;
  replyBar.classList.remove('hidden');
  messageInput.focus();
}

// ── Edit ──
function startEdit(msgId, currentText) {
  editingMsgId = msgId;
  messageInput.value = currentText;
  messageInput.placeholder = 'Edit your message...';
  sendBtn.textContent = 'Save';
  messageInput.focus();
}

function cancelEdit() {
  editingMsgId = null;
  messageInput.value = '';
  sendBtn.textContent = 'Send';
  messageInput.placeholder = 'Send a message...';
}

// ── Render message ──
function getTime() {
  return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function renderMessage({ id, username: sender, text, isSystem, replyTo: reply }) {
  const isMe = sender === username;
  const div  = document.createElement('div');
  div.dataset.msgId = id;

  if (isSystem) {
    div.classList.add('message', 'system');
    div.textContent = text;
  } else {
    div.classList.add('message', isMe ? 'mine' : 'theirs');

    const replyHTML = reply
      ? `<div class="reply-quote">↩ ${reply.username}: "${reply.text.slice(0, 40)}${reply.text.length > 40 ? '...' : ''}"</div>`
      : '';

    div.innerHTML = `
      ${!isMe ? `<div class="sender">${sender}</div>` : ''}
      ${replyHTML}
      <div class="text">${text}</div>
      <div class="timestamp">${getTime()}</div>
      <div class="msg-actions">
        <button class="action-btn reply-btn" title="Reply">↩</button>
        ${isMe ? `<button class="action-btn edit-btn" title="Edit">✏️</button>` : ''}
        ${isMe ? `<button class="action-btn delete-btn" title="Delete">🗑️</button>` : ''}
      </div>
    `;

    // Reply button
    div.querySelector('.reply-btn').addEventListener('click', () => {
      startReply(id, sender, text);
    });

    // Edit button (only mine)
    if (isMe) {
      div.querySelector('.edit-btn').addEventListener('click', () => {
        startEdit(id, div.querySelector('.text').textContent);
      });

      // Double-click to edit
      div.addEventListener('dblclick', () => {
        startEdit(id, div.querySelector('.text').textContent);
      });

      // Delete button
      div.querySelector('.delete-btn').addEventListener('click', () => {
        socket.emit('delete-message', { msgId: id });
      });
    }
  }

  messagesDiv.appendChild(div);
  messagesDiv.scrollTop = messagesDiv.scrollHeight;
}

// ── Socket events ──
socket.on('receive-message', (data) => renderMessage(data));

socket.on('message-edited', ({ msgId, newText }) => {
  const div = messagesDiv.querySelector(`[data-msg-id="${msgId}"]`);
  if (!div) return;
  const textEl = div.querySelector('.text');
  if (textEl) {
    textEl.textContent = newText;
    // Add edited tag if not already there
    if (!div.querySelector('.edited-tag')) {
      const tag = document.createElement('span');
      tag.className = 'edited-tag';
      tag.textContent = ' (edited)';
      textEl.appendChild(tag);
    }
  }
});

socket.on('message-deleted', ({ msgId }) => {
  const div = messagesDiv.querySelector(`[data-msg-id="${msgId}"]`);
  if (div) {
    div.classList.add('deleted');
    div.querySelector('.text').textContent = 'This message was deleted.';
    div.querySelector('.msg-actions')?.remove();
  }
});

socket.on('room-users', (count) => {
  onlineCount.textContent = count + ' online';
});

socket.on('user-typing', (name) => {
  typingIndicator.textContent = name + ' is typing...';
});

socket.on('user-stop-typing', () => {
  typingIndicator.textContent = '';
}); 