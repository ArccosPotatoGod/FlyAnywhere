import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.flyanytime.app',
  appName: 'Fly Anytime',
  webDir: 'dist',
  server: {
    // Allow cleartext HTTP to connect to ComfyUI on local network
    androidScheme: 'http',
    cleartext: true,
  },
  android: {
    allowMixedContent: true,
  },
  plugins: {
    App: {
      backgroundColor: '#ffffff',
    },
  },
};

export default config;
