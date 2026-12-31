// Keep the browser build independent of the optional Capacitor CLI package.
interface CapacitorConfig {
  appId: string;
  appName: string;
  webDir: string;
  server?: {
    androidScheme?: string;
  };
}

const config: CapacitorConfig = {
  appId: 'app.fakeguru.djplayer',
  appName: 'DJ Player',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
