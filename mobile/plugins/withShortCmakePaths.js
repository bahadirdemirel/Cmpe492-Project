const { withAppBuildGradle } = require('expo/config-plugins');

// Generated React Native code includes absolute node_modules paths in C++ object
// names. Ask CMake to hash these before Ninja reaches Windows' path-length limit.
const marker = '// Jukebox: keep generated C++ object paths short';
module.exports = function withShortCmakePaths(config) {
  return withAppBuildGradle(config, config => {
    if (config.modResults.language !== 'groovy') throw new Error('Jukebox expects Expo\'s Groovy Android build template.');
    if (!config.modResults.contents.includes(marker)) {
      config.modResults.contents += `
${marker}
android {
    defaultConfig {
        externalNativeBuild {
            cmake {
                arguments "-DCMAKE_OBJECT_PATH_MAX=240"
            }
        }
    }
}
`;
    }
    return config;
  });
};
