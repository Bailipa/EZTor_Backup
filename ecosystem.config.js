module.exports = {
  apps: [{
    name: 'cet4-web',
    script: 'server.js',
    cwd: '/www/wwwroot/114.55.58.90',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3000
    }
  }]
};

// Cron job for cleanup (add to system crontab or use a scheduler):
// 0 3 * * * curl -X POST http://localhost:3000/api/cron/cleanup [-H "Authorization: Bearer $CRON_SECRET"]
