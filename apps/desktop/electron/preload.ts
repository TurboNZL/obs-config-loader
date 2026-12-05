import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api } from './api'

const call = <T>(channel: string, ...args: unknown[]) => ipcRenderer.invoke(channel, ...args) as Promise<T>

const api: Api = {
  platform: process.platform === 'win32' ? 'win32' : process.platform === 'darwin' ? 'darwin' : 'linux',
  homeDir: process.env.HOME ?? process.env.USERPROFILE ?? '',
  conflicts: {
    list: () => call('conflicts:list'),
    get: (p) => call('conflicts:get', p),
    resolve: (p, c) => call('conflicts:resolve', p, c),
  },
  installs: {
    addChanges: (id) => call('installs:addChanges', id),
    list: () => call('installs:list'),
    addPortable: () => call('installs:addPortable'),
    remove: (id) => call('installs:remove', id),
    getLaunch: (id) => call('installs:getLaunch', id),
    setLaunch: (id, o) => call('installs:setLaunch', id, o),
    launch: (id) => call('installs:launch', id),
    systemOptions: () => call('obs:systemOptions'),
    systemInstall: (o) => call('obs:systemInstall', o),
    updateInfo: (id) => call('obs:updateInfo', id),
    update: (id) => call('obs:update', id),
    onUpdateProgress: (cb) => {
      const h = (_e: unknown, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('obs:updateProgress', h)
      return () => { ipcRenderer.removeListener('obs:updateProgress', h) }
    },
    install: (parent) => call('obs:install', parent),
    onInstallProgress: (cb) => {
      const h = (_e: unknown, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('obs:installProgress', h)
      return () => { ipcRenderer.removeListener('obs:installProgress', h) }
    },
    verify: (id, since) => call('installs:verify', id, since),
    openFolder: (id) => call('installs:openFolder', id),
  },
  instances: {
    support: (b, n) => call('instances:support', b, n),
    create: (r) => call('instances:create', r),
    remove: (id, del) => call('instances:remove', id, del),
    openPlugins: (id) => call('instances:openPlugins', id),
  },
  bundle: {
    open: () => call('bundle:open'),
    openFolder: () => call('bundle:openFolder'),
    openPath: (p) => call('bundle:openPath', p),
    existing: (h) => call('bundle:existing', h),
    latest: (h) => call('bundle:latest', h),
  },
  import: {
    plan: (r) => call('import:plan', r),
    apply: (r) => call('import:apply', r),
  },
  export: { run: (r) => call('export:run', r) },
  git: {
    state: () => call('git:state'),
    install: () => call('git:install'),
  },
  compile: {
    info: () => call('compile:info'),
    run: (r) => call('compile:run', r),
    onEvent: (cb) => {
      const h = (_e: unknown, m: Parameters<typeof cb>[0]) => cb(m)
      ipcRenderer.on('compile:event', h)
      return () => { ipcRenderer.removeListener('compile:event', h) }
    },
  },
  tailscale: {
    state: () => call('tailscale:state'),
    install: () => call('tailscale:install'),
    signIn: () => call('tailscale:signIn'),
    serve: (port) => call('tailscale:serve', port),
  },
  script: {
    start: (p, id, label, installId) => call('script:start', p, id, label, installId),
    send: (id, msg) => call('script:send', id, msg),
    stop: (id) => call('script:stop', id),
    onEvent: (cb) => {
      const h = (_e: unknown, d: { id: string; msg: Record<string, any> }) => cb(d)
      ipcRenderer.on('script:event', h)
      return () => ipcRenderer.removeListener('script:event', h)
    },
  },
  setup: {
    plan: (p, installId) => call('setup:plan', p, installId),
    run: (p, id, installId) => call('setup:run', p, id, installId),
    poll: (runId, from) => call('setup:poll', runId, from),
    add: (p, s) => call('setup:add', p, s),
    suggest: (p) => call('setup:suggest', p),
    importFile: (p) => call('setup:importFile', p),
    setPin: (p, id, pin) => call('setup:setPin', p, id, pin),
    remove: (p, id) => call('setup:remove', p, id),
  },
  github: {
    state: () => call('github:state'),
    tokenUrl: 'https://github.com/settings/tokens/new?scopes=repo&description=OBS%20Config%20Loader',
    connect: (t) => call('github:connect', t),
    disconnect: () => call('github:disconnect'),
    repos: () => call('github:repos'),
    orgs: () => call('github:orgs'),
  },
  repos: {
    list: () => call('repos:list'),
    suggestFolder: (n) => call('repos:suggestFolder', n),
    addExisting: () => call('repos:addExisting'),
    clone: (url, folder) => call('repos:clone', url, folder),
    create: (r) => call('repos:create', r),
    fromBundle: (h, f, i) => call('repos:fromBundle', h, f, i),
    check: (p) => call('repos:check', p),
    remove: (p) => call('repos:remove', p),
    setInstall: (p, i) => call('repos:setInstall', p, i),
    unlink: (p, i) => call('repos:unlink', p, i),
    setRemote: (p, u) => call('repos:setRemote', p, u),
    publish: (p, n, priv, org, replace) => call('repos:publish', p, n, priv, org, replace),
    live: (p, i, d) => call('repos:live', p, i, d),
    save: (p, i, c, o, ok, keep, parts) => call('repos:save', p, i, c, o, ok, keep, parts),
    pull: (p, o) => call('repos:pull', p, o),
    push: (p, f) => call('repos:push', p, f),
    compare: (p) => call('repos:compare', p),
    useOnline: (p) => call('repos:useOnline', p),
    log: (p) => call('repos:log', p),
    needs: (p) => call('repos:needs', p),
    renamed: (p) => call('repos:renamed', p),
    acceptRename: (p, id, to, installId) => call('repos:acceptRename', p, id, to, installId),
    setAsset: (p, a, f) => call('repos:setAsset', p, a, f),
    openFolder: (p) => call('repos:openFolder', p),
  },
  obs: { scan: (id) => call('obs:scan', id) },
  identity: {
    get: () => call('identity:get'),
    set: (m, n, e) => call('identity:set', m, n, e),
  },
  storage: {
    state: () => call('storage:state'),
    save: (t, k) => call('storage:save', t, k),
    forget: () => call('storage:forget'),
    pairCode: (p) => call('storage:pairCode', p),
    pair: (p, code) => call('storage:pair', p, code),
    onProgress: (cb) => {
      const h = (_e: unknown, p: Parameters<typeof cb>[0]) => cb(p)
      ipcRenderer.on('storage:progress', h)
      return () => { ipcRenderer.removeListener('storage:progress', h) }
    },
  },
  settings: {
    get: () => call('settings:get'),
    setPresetsRoot: (p) => call('settings:setPresetsRoot', p),
    setRememberKeys: (on) => call('settings:setRememberKeys', on),
  },
  presets: {
    details: (p) => call('presets:details', p),
    keys: (p) => call('presets:keys', p),
    exportFile: (p, o) => call('presets:exportFile', p, o),
    scanFile: (p) => call('presets:scanFile', p),
    extrasInfo: (p) => call('presets:extrasInfo', p),
    exportExtras: (p, o) => call('presets:exportExtras', p, o),
    importFile: (f) => call('presets:importFile', f),
    overview: (p) => call('presets:overview', p),
    setStorage: (p, patch) => call('presets:setStorage', p, patch),
    setExclude: (p, e) => call('presets:setExclude', p, e),
    setOverrides: (p, o) => call('presets:setOverrides', p, o),
    move: (p, parent) => call('presets:move', p, parent),
    setIcon: (p) => call('presets:setIcon', p),
    removeIcon: (p) => call('presets:removeIcon', p),
    setTheme: (p, t) => call('presets:setTheme', p, t),
    removePart: (r) => call('presets:removePart', r),
    rename: (r) => call('presets:rename', r),
    renameOnline: (p, n) => call('presets:renameOnline', p, n),
    setOnline: (p, on, n, priv, org, replace) => call('presets:setOnline', p, on, n, priv, org, replace),
    authors: (p) => call('presets:authors', p),
    setAuthor: (p, w) => call('presets:setAuthor', p, w),
    rewriteAuthors: (p, w) => call('presets:rewriteAuthors', p, w),
    setStored: (p, ids) => call('presets:setStored', p, ids),
    fetchStored: (p) => call('presets:fetchStored', p),
    setSourceOverrides: (p, o) => call('presets:setSourceOverrides', p, o),
  },
  locations: {
    load: (id) => call('locations:load', id),
    save: (id, l) => call('locations:save', id, l),
  },
  files: { pick: (title, folder) => call('files:pick', title, folder), reveal: (p) => call('files:reveal', p) },
  secrets: {
    load: (id) => call('secrets:load', id),
    save: (id, v) => call('secrets:save', id, v),
  },
  updates: {
    state: () => call('updates:state'),
    check: () => call('updates:check'),
    install: () => call('updates:install'),
    onState: (cb) => {
      const h = (_e: unknown, s: Parameters<typeof cb>[0]) => cb(s)
      ipcRenderer.on('updates:state', h)
      return () => { ipcRenderer.removeListener('updates:state', h) }
    },
  },
  window: {
    frame: () => call('window:frame'),
    setCustomFrame: (on) => call('window:setCustomFrame', on),
    control: (a) => call('window:control', a),
    onState: (cb) => {
      const h = (_e: unknown, m: boolean) => cb(m)
      ipcRenderer.on('window:state', h)
      return () => { ipcRenderer.removeListener('window:state', h) }
    },
    restart: () => call('window:restart'),
  },
  app: {
    version: () => call('app:version'),
    openExternal: (u) => call('app:openExternal', u),
    refresh: () => call('app:refresh'),
  },
  pathForFile: (f) => webUtils.getPathForFile(f),
}

contextBridge.exposeInMainWorld('obsLoader', api)
