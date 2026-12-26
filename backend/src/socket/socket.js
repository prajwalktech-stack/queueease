const { Server } = require('socket.io');

let ioInstance = null;

function initSocket(httpServer, allowedOrigins) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: allowedOrigins,
      methods: ['GET', 'POST']
    }
  });

  ioInstance.on('connection', (socket) => {
    socket.on('join:service', (serviceId) => {
      const id = Number(serviceId);
      if (Number.isInteger(id) && id > 0) {
        socket.join(`service:${id}`);
      }
    });

    socket.on('leave:service', (serviceId) => {
      const id = Number(serviceId);
      if (Number.isInteger(id) && id > 0) {
        socket.leave(`service:${id}`);
      }
    });

    socket.on('join:display', () => {
      socket.join('display:all');
    });

    socket.on('leave:display', () => {
      socket.leave('display:all');
    });
  });

  return ioInstance;
}

function getIO() {
  return ioInstance;
}

function emitQueueUpdated(serviceId, payload = {}) {
  if (!ioInstance) return;
  const eventData = {
    serviceId: Number(serviceId),
    timestamp: new Date().toISOString(),
    ...payload
  };
  ioInstance.to(`service:${serviceId}`).emit('queue:updated', eventData);
  ioInstance.to('display:all').emit('queue:updated', eventData);
}

function emitTokenRecalled(serviceId, token) {
  if (!ioInstance) return;
  const eventData = {
    serviceId: Number(serviceId),
    displayCode: token.displayCode,
    visitorName: token.visitorName,
    recallCount: token.recallCount,
    timestamp: new Date().toISOString()
  };
  ioInstance.to(`service:${serviceId}`).emit('token:recalled', eventData);
  ioInstance.to('display:all').emit('token:recalled', eventData);
}

module.exports = {
  initSocket,
  getIO,
  emitQueueUpdated,
  emitTokenRecalled
};
