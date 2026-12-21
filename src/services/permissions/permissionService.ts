import {PermissionsAndroid, Platform} from 'react-native';
import {LyrqNative} from '@/native/android/LyrqNative';
import {NativePermissionStatus} from '@/native/android/types';

export const permissionService = {
  async getStatus(): Promise<NativePermissionStatus> {
    return LyrqNative.getPermissionStatus();
  },

  async requestPostNotificationsPermission(): Promise<boolean> {
    if (Platform.OS !== 'android' || Platform.Version < 33) return true;
    const perm = PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS;
    if (!perm) return false;
    const result = await PermissionsAndroid.request(perm, {
      title: 'Live Lyrics Notification',
      message: 'Allows Lyrq to display live synchronized lyrics in your notification panel while music plays.',
      buttonPositive: 'Allow',
      buttonNegative: 'Not Now',
    });
    return result === PermissionsAndroid.RESULTS.GRANTED;
  },

  openNotificationListenerSettings(): Promise<boolean> {
    return LyrqNative.openNotificationListenerSettings();
  },

  openBatteryOptimizationSettings(): Promise<boolean> {
    return LyrqNative.openBatteryOptimizationSettings();
  },

  openOverlaySettings(): Promise<boolean> {
    return LyrqNative.openOverlaySettings();
  },
};
