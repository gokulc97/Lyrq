const path = require('path');
const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

const srcRoot = path.resolve(__dirname, 'src');

const config = {
  resolver: {
    resolveRequest: (context, moduleName, platform) => {
      if (moduleName.startsWith('@/')) {
        const mapped = path.join(srcRoot, moduleName.slice(2));
        return context.resolveRequest(context, mapped, platform);
      }
      return context.resolveRequest(context, moduleName, platform);
    },
  },
};

module.exports = mergeConfig(getDefaultConfig(__dirname), config);
