const { CodeGenerator, withMainActivity } = require('expo/config-plugins');

const CODE = `    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      setRecentsScreenshotEnabled(false)
    } else {
      window.addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE)
    }`;

/**
 * Keeps balances out of Android's recent apps view once you leave the app. The cover in src/app/_layout.tsx isn't
 * drawn in time there, so the system has to leave the picture out. Opening recent apps straight from KunguBook
 * still shows the live window until you switch away. Before Android 13 the only way also blocks screenshots.
 */
module.exports = function withHiddenRecentsPreview(config) {
  return withMainActivity(config, (c) => {
    if (c.modResults.language !== 'kt') throw new Error('withHiddenRecentsPreview expects a Kotlin MainActivity');
    c.modResults.contents = CodeGenerator.mergeContents({
      tag: 'hidden-recents-preview',
      src: c.modResults.contents,
      newSrc: CODE,
      anchor: /super\.onCreate\(/,
      offset: 1,
      comment: '//',
    }).contents;
    return c;
  });
};
