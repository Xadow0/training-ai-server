const { execSync } = require('child_process');

// Obtener IP de Tailscale
let tailscaleIP;
try {
    tailscaleIP = execSync('tailscale ip -4', { encoding: 'utf8' }).trim();
} catch (error) {
    tailscaleIP = 'localhost';
}

module.exports = {
  apps: [{
    name: 'training-ai',
    script: './server.js',
    cwd: __dirname + '/..',
    instances: 1,
    autorestart: true,
    watch: false,
    max_memory_restart: '1G',
    env: {
      NODE_ENV: 'production',
      PORT: 3001
    },
    env_development: {
      NODE_ENV: 'development',
      PORT: 3001
    },
    log_file: './logs/combined.log',
    out_file: './logs/out.log',
    error_file: './logs/error.log',
    log_date_format: 'YYYY-MM-DD HH:mm:ss Z',
    merge_logs: true,
    time: true,
    
    // Configuración específica para Tailscale
    node_args: '--max-old-space-size=1024',
    
    // Información adicional
    description: `Training.IA Server - Tailscale IP: ${tailscaleIP}`,
  }]
};