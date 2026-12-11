'use strict';
const path = require('path');

const env = (k, d) => (process.env[k] !== undefined && process.env[k] !== '' ? process.env[k] : d);

module.exports = {
  port: +env('DASHBOARD_PORT', 8080),
  password: env('DASHBOARD_PASSWORD', ''),
  dataDir: env('DATA_DIR', path.join(__dirname, '..', 'data')),
  db: {
    host: env('DB_HOST', 'db'),
    port: +env('DB_PORT', 3306),
    user: env('DB_USER', 'root'),
    password: env('DB_PASS', ''),
    database: env('DB_NAME', 'cosmic'),
  },
  admin: {
    url: env('ADMIN_API_URL', 'http://maplestory:8585'),
    token: env('ADMIN_API_TOKEN', ''),
  },
  docker: {
    socket: env('DOCKER_SOCKET', '/var/run/docker.sock'),
    container: env('SERVER_CONTAINER', ''), // empty = find by compose service label
    service: env('SERVER_SERVICE', 'maplestory'),
    stopTimeout: +env('STOP_TIMEOUT', 90),
  },
  game: {
    host: env('SERVER_HOST', 'maplestory'),
    loginPort: +env('LOGIN_PORT', 8484),
  },
  paths: {
    config: env('CONFIG_PATH', '/server/config.yaml'),
    wz: env('WZ_DIR', '/server/wz'),
    scripts: env('SCRIPTS_DIR', '/server/scripts'),
  },
  iconBase: env('ICON_BASE', 'https://maplestory.io/api/GMS/83'),
};
