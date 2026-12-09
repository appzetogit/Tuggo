// PM2 (tuggotaxi user ka apna PM2, root wale purane apps se alag).
// API ko chalu rakhta hai, crash par restart, server reboot par wapas.
// Ek hi process: uploads local disk par hain aur rate limit memory me hai.
module.exports = {
  apps: [
    {
      name: 'taxi-api',
      cwd: '/var/www/tuggo-taxi/backend', // yahin ki .env padhi jati hai
      script: 'src/server.js',
      exec_mode: 'fork',
      instances: 1,
      env: { NODE_ENV: 'production' },
      max_memory_restart: '600M',
      kill_timeout: 12000, // server.js 10s me band hota hai
      time: true,
    },
  ],
};
