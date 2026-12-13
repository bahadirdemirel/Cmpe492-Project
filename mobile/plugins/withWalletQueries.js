const { withAndroidManifest } = require('expo/config-plugins');

// Android 11+ requires package-visibility declarations for canOpenURL checks.
// These mirror the wallet schemes allowed in the iOS app configuration.
module.exports = function withWalletQueries(config) {
  return withAndroidManifest(config, config => {
    const manifest = config.modResults.manifest;
    manifest.queries = manifest.queries || [];
    const queries = manifest.queries[0] || {};
    manifest.queries[0] = queries;
    queries.intent = queries.intent || [];
    for (const scheme of ['metamask', 'trust', 'rainbow', 'wc']) {
      if (queries.intent.some(intent => intent.data?.some(data => data.$?.['android:scheme'] === scheme))) continue;
      queries.intent.push({
        action: [{ $: { 'android:name': 'android.intent.action.VIEW' } }],
        category: [{ $: { 'android:name': 'android.intent.category.BROWSABLE' } }],
        data: [{ $: { 'android:scheme': scheme } }],
      });
    }
    return config;
  });
};
