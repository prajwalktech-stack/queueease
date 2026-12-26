const http = require('http');
const app = require('./app');
const env = require('./config/env');
const { pool } = require('./config/db');
const { initSocket } = require('./socket/socket');

const server = http.createServer(app);
initSocket(server, env.allowedOrigins);

server.listen(env.port, () => {
  console.log(`QueueEase backend running on http://localhost:${env.port}`);
  console.log(`Allowed frontend origin(s): ${env.allowedOrigins.join(', ')}`);
});

async function shutdown(signal) {
  console.log(`\nReceived ${signal}. Closing server...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
