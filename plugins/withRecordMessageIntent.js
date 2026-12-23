/* global __dirname */
const fs = require('fs');
const path = require('path');
const { IOSConfig } = require('expo/config-plugins');

/**
 * Adds the "Record message" Shortcuts action to the iOS app target. App Intents are found at build time in the
 * app's own sources, so the Swift file is copied there instead of living in a module.
 */
module.exports = function withRecordMessageIntent(config) {
  const source = path.join(__dirname, '../native/ios/RecordMessageIntent.swift');
  return IOSConfig.XcodeProjectFile.withBuildSourceFile(config, {
    filePath: 'RecordMessageIntent.swift',
    contents: fs.readFileSync(source, 'utf8'),
    overwrite: true,
  });
};
