const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static(path.join(__dirname, 'public')));

const users = {};
const messages = {}; // roomId -> [{ id, username, text }]

io.on('connection', (socket) => {
  console.log('Connected:', socket.id);

  socket.on('join-room', ({ username, room }) => {
    users[socket.id] = { username, room };
    socket.join(room);

    if (!messages[room]) messages[room] = [];

    io.to(room).emit('room-users', getRoomCount(room));

    socket.emit('receive-message', {
      username: 'System',
      text: `Welcome to Pipechat! You joined #${room} as ${username}.`,
      isSystem: true
    });

    socket.to(room).emit('receive-message', {
      username: 'System',
      text: `${username} connected to #${room}.`,
      isSystem: true
    });
  });

  socket.on('send-message', ({ text, replyTo, msgId }) => {
    const user = users[socket.id];
    if (!user) return;

    const message = {
      id: msgId,
      username: user.username,
      text,
      replyTo: replyTo || null
    };

    if (!messages[user.room]) messages[user.room] = [];
    messages[user.room].push(message);

    io.to(user.room).emit('receive-message', {
      ...message,
      isSystem: false
    });
  });

  // Edit message
  socket.on('edit-message', ({ msgId, newText }) => {
    const user = users[socket.id];
    if (!user) return;

    const roomMsgs = messages[user.room];
    if (!roomMsgs) return;

    const msg = roomMsgs.find(m => m.id === msgId);
    if (!msg || msg.username !== user.username) return;

    msg.text = newText;
    io.to(user.room).emit('message-edited', { msgId, newText });
  });

  // Delete message
  socket.on('delete-message', ({ msgId }) => {
    const user = users[socket.id];
    if (!user) return;

    const roomMsgs = messages[user.room];
    if (!roomMsgs) return;

    const idx = roomMsgs.findIndex(m => m.id === msgId);
    if (idx === -1 || roomMsgs[idx].username !== user.username) return;

    roomMsgs.splice(idx, 1);
    io.to(user.room).emit('message-deleted', { msgId });
  });

  socket.on('typing-start', () => {
    const user = users[socket.id];
    if (!user) return;
    socket.to(user.room).emit('user-typing', user.username);
  });

  socket.on('typing-stop', () => {
    const user = users[socket.id];
    if (!user) return;
    socket.to(user.room).emit('user-stop-typing');
  });

  socket.on('disconnect', () => {
    const user = users[socket.id];
    if (user) {
      socket.to(user.room).emit('receive-message', {
        username: 'System',
        text: `${user.username} disconnected.`,
        isSystem: true
      });
      delete users[socket.id];
      io.to(user.room).emit('room-users', getRoomCount(user.room));
    }
  });
});

function getRoomCount(room) {
  const roomSockets = io.sockets.adapter.rooms.get(room);
  return roomSockets ? roomSockets.size : 0;
}

server.listen(3000, () => {
  console.log('Pipechat running at http://localhost:3000');
});