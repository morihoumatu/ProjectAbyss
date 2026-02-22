/// <reference types="vite/client" />

interface ElectronApi {
  platform: string;
  versions: {
    chrome: string;
    electron: string;
    node: string;
  };
}

interface Window {
  electronAPI?: ElectronApi;
}
