/* global __dirname */
const fs = require('fs');
const path = require('path');
const { AndroidConfig, withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

const NAME = '.PaymentSmsReceiver';

/** Adds the receiver that hands payment SMS to the Android app, and the permission it needs. */
module.exports = function withPaymentSmsReceiver(config) {
  // Only new messages. READ_SMS, which opens the whole SMS history, isn't needed.
  config = AndroidConfig.Permissions.withPermissions(config, ['android.permission.RECEIVE_SMS']);

  config = withAndroidManifest(config, (c) => {
    const { manifest } = c.modResults;
    // Without this, Google Play hides the app from devices that have no SIM.
    const features = (manifest['uses-feature'] ??= []);
    if (!features.some((f) => f.$['android:name'] === 'android.hardware.telephony')) {
      features.push({ $: { 'android:name': 'android.hardware.telephony', 'android:required': 'false' } });
    }
    const app = AndroidConfig.Manifest.getMainApplicationOrThrow(c.modResults);
    app.receiver = (app.receiver ?? []).filter((r) => r.$['android:name'] !== NAME);
    app.receiver.push({
      $: {
        'android:name': NAME,
        'android:exported': 'true',
        // Only the system holds this, so other apps can't send it made-up messages.
        'android:permission': 'android.permission.BROADCAST_SMS',
      },
      'intent-filter': [{ action: [{ $: { 'android:name': 'android.provider.Telephony.SMS_RECEIVED' } }] }],
    });
    return c;
  });

  return withDangerousMod(config, [
    'android',
    (c) => {
      const source = path.join(__dirname, '../native/android/PaymentSmsReceiver.kt');
      const pkg = AndroidConfig.Package.getPackage(c).split('.');
      const folder = path.join(c.modRequest.platformProjectRoot, 'app/src/main/java', ...pkg);
      fs.mkdirSync(folder, { recursive: true });
      fs.copyFileSync(source, path.join(folder, 'PaymentSmsReceiver.kt'));
      return c;
    },
  ]);
};
