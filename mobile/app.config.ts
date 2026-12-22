import type { ExpoConfig } from 'expo/config';

const config: ExpoConfig = {
  name: 'RadioJuke',
  slug: 'jukebox-mobile',
  version: '1.0.0',
  scheme: 'jukebox',
  orientation: 'portrait',
  userInterfaceStyle: 'automatic',
  platforms: ['android', 'ios'],
  ios: {
    bundleIdentifier: 'com.cmpe492.jukebox',
    supportsTablet: true,
    infoPlist: {
      LSApplicationQueriesSchemes: ['metamask', 'trust', 'rainbow', 'wc'],
      NSLocalNetworkUsageDescription: 'Connect to your local RadioJuke music server and test blockchain.',
      NSAppTransportSecurity: { NSAllowsLocalNetworking: true },
    },
  },
  android: { package: 'com.cmpe492.jukebox' },
  plugins: [
    'expo-dev-client',
    'expo-secure-store',
    './plugins/withWalletQueries.js',
    './plugins/withShortCmakePaths.js',
    ['expo-audio', { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false }],
    ['expo-build-properties', { android: { usesCleartextTraffic: process.env.EXPO_PUBLIC_ALLOW_HTTP === 'true' } }],
  ],
};

export default config;
