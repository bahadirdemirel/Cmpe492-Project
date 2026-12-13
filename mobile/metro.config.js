const { getDefaultConfig } = require('expo/metro-config');
const { createDevelopmentMiddleware } = require('./scripts/dev-services.cjs');

const config = getDefaultConfig(__dirname);
const enhance = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, server) =>
  createDevelopmentMiddleware(enhance ? enhance(middleware, server) : middleware);

module.exports = config;
