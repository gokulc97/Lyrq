import {
  NativeAudioOutput,
  NativePermissionStatus,
  NativeServiceDiagnostics,
} from '@/native/android/types';
import {create} from 'zustand';

interface SystemStore {
  audioOutput: NativeAudioOutput;
  permissions: NativePermissionStatus;
  diagnostics: NativeServiceDiagnostics | null;
  setAudioOutput: (audio: NativeAudioOutput) => void;
  setPermissions: (perms: NativePermissionStatus) => void;
  setDiagnostics: (diag: NativeServiceDiagnostics) => void;
}

export const useSystemStore = create<SystemStore>(set => ({
  audioOutput: {
    category: 'phone_speaker',
    deviceName: 'Phone Speaker',
    isExternal: false,
    connectionType: 'Built-in Speaker',
  },
  permissions: {
    notificationListener: false,
    listenerConnected: false,
    postNotifications: true,
    bluetoothConnect: true,
    batteryOptimizationExempt: false,
    overlayPermission: false,
    fullScreenIntent: true,
  },
  diagnostics: null,

  setAudioOutput: audioOutput => set({audioOutput}),
  setPermissions: permissions => set({permissions}),
  setDiagnostics: diagnostics => set({diagnostics}),
}));
