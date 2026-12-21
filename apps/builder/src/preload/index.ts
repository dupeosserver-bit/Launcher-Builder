import { contextBridge, ipcRenderer, webUtils } from 'electron';

const call = (ch: string) => (...a: unknown[]) => ipcRenderer.invoke(ch, ...a);
contextBridge.exposeInMainWorld('b', {
  ...Object.fromEntries(['list', 'create', 'load', 'open', 'commit', 'discard', 'isDirty', 'isSaved', 'save', 'remove', 'branding', 'pickImage', 'addFiles', 'removeFile',
    'releases', 'loaderVersions', 'modInfo', 'configFiles', 'readConfig', 'exportExe', 'test',
    'pickFiles', 'clearImage', 'importConfig', 'removeConfig', 'search', 'addRemote', 'getSettings', 'setCurseforgeKey', 'setApiSettings', 'importModpack', 'publish', 'resetPublishDir', 'setUpdateServer', 'checkUpdateServer', 'signingKey', 'pickConfigPaths', 'planConfigs', 'addConfigs', 'removeOverride', 'exportPack', 'versions', 'details', 'importRemoteModpack', 'systemRam', 'modKeys', 'packIdUsers', 'openDataDir', 'view', 'pickLayoutMedia', 'importOwnModpack', 'wallpaper', 'titlebar', 'finish', 'explore', 'exploreFits', 'news', 'setNews', 'duplicate', 'openProjectDir', 'exploreGames', 'exploreGame', 'gameFiles', 'gameModDetail', 'translateTexts', 'exploreGamePacks', 'gamePackSources', 'gamePackDetail', 'gamePackInstall', 'mxlStatus', 'mxlInstances', 'mxlPending', 'mxlImport', 'mxlOpen', 'gameDownload', 'gameMods', 'gameAdoptExplore', 'switchCheck', 'gameModRemove', 'gameInstall', 'gameUninstall', 'gameShareExe', 'bedrockWorlds', 'bedrockApply', 'gamePlay', 'gameOpenFolder', 'gameOpenFile', 'gameAddFiles', 'gameQuickAdd', 'gamePickDir', 'gameResetDir', 'gameModKeys', 'projectKeys', 'steamStatus', 'setSteamKey', 'tsStatus', 'nexusStatus', 'setNexusKey', 'nxmRegister', 'gameCatalogSearch', 'addCustomGame', 'removeCustomGame', 'gameArt', 'serverStatus', 'appInfo', 'clearCache', 'exportSettings', 'importSettings', 'connStatus', 'cloudSync', 'themes', 'saveTheme', 'deleteTheme', 'exportTheme', 'importTheme', 'pickMusic', 'removeMusic', 'communityList', 'communityPhotos', 'communitySubmit', 'communityResubmit', 'myRole', 'communityReview', 'communityModerate', 'communityReports', 'communityResolveReport', 'msAccessList', 'setMsAccess', 'linkSources',
    'recovered', 'planRemote', 'modpackUpdatePlan', 'modpackUpdateApply', 'modpackUpdateCancel', 'modpackUpdateUndo'].map(c => [c, call(c)])),
  account: Object.fromEntries(['current', 'register', 'login', 'logout'].map(c => [c, call(`account:${c}`)])),
  acc: Object.fromEntries(['profile', 'setName', 'pickAvatar', 'removeAvatar', 'changePassword', 'changeEmail', 'resend', 'devices', 'signOutOthers', 'setRemember', 'export', 'delete'].map(c => [c, call(`acc:${c}`)])),
  /** Ayuda: diagnóstico para soporte y carpeta del registro. */
  support: { diagnostics: call('support:diagnostics'), openLogs: call('support:openLogs') },
  pathForFile: (f: File) => webUtils.getPathForFile(f),
  /** Avisos de otros juegos (descarga terminada, error del nxm://). */
  onGameEvent: (cb: (e: unknown) => void) => { ipcRenderer.removeAllListeners('game-event'); ipcRenderer.on('game-event', (_e, ev) => cb(ev)); },
  /** 0.2.37: enlace launcherbuilder:// del Mexicanland Launcher (ya validado; la ventana pregunta antes de importar). */
  onMxl: (cb: (e: unknown) => void) => { ipcRenderer.removeAllListeners('mxl-event'); ipcRenderer.on('mxl-event', (_e, ev) => cb(ev)); },
  onProgress: (cb: (p: unknown) => void) => { ipcRenderer.removeAllListeners('progress'); ipcRenderer.on('progress', (_e, p) => cb(p)); },
});
