import { contextBridge, ipcRenderer } from 'electron';

const call = (ch: string) => (...a: unknown[]) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('lp', {
  getPack: call('getPack'), getWindowSize: call('getWindowSize'), setWindowSize: call('setWindowSize'),
  getTimeline: call('getTimeline'), markUi: call('markUi'), getSound: call('getSound'), setSound: call('setSound'),
  discord: call('discord'), minimize: call('win:minimize'), closeWindow: call('win:close'), getKeep: call('getKeep'), setKeep: call('setKeep'),
  serverStatus: call('serverStatus'),
  login: call('login'), logout: call('logout'), authStatus: call('authStatus'), currentUser: call('currentUser'),
  play: call('play'), getGameOptions: call('getGameOptions'), getModKeys: call('getModKeys'), getPerf: call('getPerf'), setPerf: call('setPerf'), setGameOptions: call('setGameOptions'),
  pickAndUploadSkin: call('pickAndUploadSkin'), uploadSkinUrl: call('uploadSkinUrl'), openLogs: call('openLogs'), openGameFolder: call('openGameFolder'),
  getTier: call('getTier'), setTier: call('setTier'), getLowEnd: call('getLowEnd'), setLowEnd: call('setLowEnd'),
  onNotice: (cb: (k: string) => void) => { ipcRenderer.removeAllListeners('notice'); ipcRenderer.on('notice', (_e, k) => cb(String(k))); }, getLang: call('getLang'), setLang: call('setLang'),
  getLayout: call('getLayout'), getRam: call('getRam'), getVariables: call('getVariables'), setVariables: call('setVariables'), setRam: call('setRam'), getAfterLaunch: call('getAfterLaunch'), setAfterLaunch: call('setAfterLaunch'),
  account: { current: call('account:current'), register: call('account:register'), login: call('account:login'), logout: call('account:logout') },
  onProgress: (cb: (p: unknown) => void) => ipcRenderer.on('progress', (_e, p) => cb(p)),
  checkUpdate: call('checkUpdate'),
  getNews: call('getNews'), onNews: (cb: (n: unknown) => void) => { ipcRenderer.removeAllListeners('news'); ipcRenderer.on('news', (_e, n) => cb(n)); },
  toggleMaximize: call('win:toggleMax'), isMaximized: call('win:isMax'),
  onMaximized: (cb: (v: boolean) => void) => { ipcRenderer.removeAllListeners('win:max'); ipcRenderer.on('win:max', (_e, v) => cb(!!v)); },
  onUpdate: (cb: (s: unknown) => void) => { ipcRenderer.removeAllListeners('update'); ipcRenderer.on('update', (_e, s) => cb(s)); },
});
