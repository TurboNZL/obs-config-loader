import type { ChangeDetail, OnlineComparison, ImportReport, ObsInstall, Manifest, ConflictMode, PluginFinding, RepoStatus, LogEntry, PullResult, PushResult, AssetNeed, GithubRepo, GitInstallHelp, InstanceSupport } from '@obs-config-loader/core'

/** What the renderer may ask of the main process. One place, so both sides agree. */
export interface InstallInfo extends ObsInstall {
  running: boolean
  /** For a separate OBS: what it is made from. */
  baseLabel?: string
  collections: string[]
  profiles: string[]
  /** The preset this OBS is linked to (one at most), and whether it has clashes waiting. */
  presetPath?: string
  presetName?: string
  presetIssues?: number
}

export interface BundleSummary {
  handle: string
  manifest: Manifest
  source: string
  mediaFiles: number
  /** Set when the bundle is a git repository folder (so the import page can check for unsaved live changes). */
  repoDir?: string
}

export interface ImportRequest {
  handle: string
  installId: string
  collections: string[]
  profiles: string[]
  variables: Record<string, string>
  assetFiles: Record<string, string>
  conflict: ConflictMode
  activate: boolean
  preferPipewire: boolean
  /** Put back OBS's remote-control (WebSocket) settings when the setup has them. Default yes. */
  websocket?: boolean
  /** This load's own choice per source id: a stand-in id, or null to hide the source. */
  sourceChoices?: Record<string, string | null>
}

export interface ExportRequest {
  installId: string
  name: string
  collections: string[]
  profiles: string[]
  media: 'small' | 'all' | 'none'
  /** Put the stream keys inside the file (clearly labelled). Off unless the person asks. */
  includeKeys?: boolean
  format?: 'file' | 'folder'
  /** Big files the person chose to put inside the file (by id, from `obs.scan`). */
  alsoBundle?: string[]
  /** Things left out (names as OBS has them). */
  exclude?: { collections?: string[]; profiles?: string[]; remoteControl?: boolean; scripts?: boolean }
  /** Where the setup is kept online, to write into the file (no password in it). */
  repository?: string
}

export interface FileChoice { id: string; filename: string; size: number; available: boolean; auto: boolean }
export interface ObsScan { files: FileChoice[]; scripts: string[]; remoteControl: boolean; keys: string[] }

export interface ExportResult {
  path: string
  sizeBytes: number
  collections: number
  profiles: number
  assets: { bundled: number; external: number }
  /** True when the file carries stream keys inside. */
  containsSecrets: boolean
  /** What the person will be asked to type again when loading, in words they recognise (empty when keys are inside). */
  secrets: string[]
  plugins: string[]
  warnings: string[]
}

export interface RepoInfo {
  path: string
  name: string
  /** Address of `origin`, if any. */
  remoteUrl?: string
  /** The OBS this preset is linked to on this computer (saved from, applied to). Not set: the preset is on its own. */
  installId?: string
  /** Every OBS linked to it (an OBS belongs to one preset; a preset may have several). */
  installIds?: string[]
  /** Clashes waiting for an answer. */
  issues?: number
  /** Its picture (a small PNG as a data address). */
  icon?: string
  /** A colour theme chosen for just this preset. */
  theme?: string
  status: RepoStatus
  /** What it is called online, and a link when it is on github.com. */
  online?: { name: string; url?: string }
}

export type UpdateState = {
  status: 'idle' | 'disabled' | 'checking' | 'none' | 'downloading' | 'ready' | 'error'
  version?: string; percent?: number; message?: string; installing?: boolean
  /** What to run in a terminal when the app could not install the update itself. */
  command?: string
}

export interface GitState { available: boolean; help: GitInstallHelp; platform: string }
export interface SetupStepInfo {
  id: string; title: string; why?: string; mode: 'wait' | 'open' | 'tab'; tab?: string; optional: boolean; pin: boolean
  /** Exactly what will run, for the person to read. Absent when it cannot run here (then `problem` says why). */
  command?: { program: string; args: string[]; cwd: string }
  problem?: string
  ranBefore: boolean
  /** It was run before, but the step or the program it runs is different now. */
  changedSince: boolean
}
export interface NewSetupStep { title: string; why?: string; windows?: string; unix?: string; args?: string[]; open?: boolean; tab?: string; optional?: boolean; pin?: boolean }
export interface SetupPoll { lines: string[]; done: boolean; exitCode?: number | null; message?: string }
export interface RenamedFile { id: string; filename: string; from: string; to: string }
export interface GithubState { connected: boolean; login?: string; /** Token is kept for this session only (no system keychain). */ sessionOnly?: boolean }
export type Done<T> = ({ ok: true } & T) | { ok: false; error: string; cancelled?: boolean }

/** Extra facts about a save that went through. */
export interface SaveExtras { keysRemembered?: number; copied?: number; upload?: 'uploaded' | 'failed'; uploadError?: string }
export type SaveResult =
  | ({ status: 'unchanged' } & SaveExtras)
  | ({ status: 'committed'; files: string[]; commit: string; merged: boolean } & SaveExtras)
  | { status: 'conflict'; conflicts: string[]; clashes?: { where: string }[] }
  | { status: 'dirty'; files: string[] }
  /** OBS was never compared with this preset: saving from it would remove these (scene collections / profiles) from the preset. */
  | { status: 'would-remove'; removes: string[] }
  | { status: 'error'; message: string }

export type SaveConflictChoice = 'abort' | 'keep-repo' | 'keep-obs'
export type PullConflictChoice = 'abort' | 'keep-mine' | 'keep-theirs'

export interface AppSettings { presetsRoot: string; defaultPresetsRoot: string; isDefault: boolean; rememberKeys: boolean; canStoreKeys: boolean }
/** Where each part of a preset lives: always on this computer; on GitHub when `cloud`. */
export interface PresetOverview {
  /** Files kept in a script's folder (code, pictures, sounds). */
  scriptFiles: { count: number; size: number }
  layouts: { id: string; name: string; /** The exact name OBS keeps it under (two can show the same name). */ key: string; scenes: number; sources: number; local: boolean; cloud: boolean }[]
  outputs: { id: string; name: string; key: string; local: boolean; cloud: boolean }[]
  files: { id: string; filename: string; size: number; available: boolean; haveCopy: boolean; keepCopy: boolean; cloud: boolean; /** Kept in the big-file storage. */ stored: boolean; tooBigForGithub: boolean }[]
  scripts: { names: string[]; local: boolean; cloud: boolean }
  remoteControl: { present: boolean; local: boolean; cloud: boolean }
  keys: { count: number; keep: boolean }
  /** Words for what exists only on this computer. */
  onlyHere: string[]
  sizeBytes: number
  maxUploadBytes: number
  /** Where this preset keeps big files, when it uses a storage; `connected`: this computer has the keys. */
  storage?: { label: string; connected: boolean; target: StorageTargetInfo; /** This preset has its own keys (a pairing code), not Settings'. */ own?: boolean }
}
export interface StoragePatch {
  /** `layouts` / `outputs`: ids that are NOT uploaded. `media`: ids of files that ARE uploaded. */
  cloud?: { layouts?: string[]; outputs?: string[]; scripts?: boolean; remoteControl?: boolean; media?: string[] }
  keepKeys?: boolean
  /** Files (ids) that are not copied into the preset. */
  skipLocalMedia?: string[]
}
export interface ExtrasInfo { files: string[]; media: { id: string; filename: string; size: number }[]; keys: number }
export type ImportedFile =
  | { kind: 'preset'; repo: RepoInfo; keys: number; files: number; online: boolean; /** The latest version was downloaded from where the file says it lives. */ latest: boolean }
  | { kind: 'existing'; repo: RepoInfo; name: string }
  | { kind: 'extras'; repo: RepoInfo; applied: { files: number; media: number; keys: number } }

export interface TranslationRow {
  from: string
  name: string
  targets: { platform: 'win32' | 'darwin' | 'linux'; label: string; default: string | null; defaultName: string | null; chosen: string | null | undefined; options: { id: string; name: string }[] }[]
}
export interface SourceTranslationRow extends Omit<TranslationRow, 'name'> { key: string; name: string; layout: string; fromName: string }
export interface PresetDetails {
  /** One row per source that only exists on some systems, so a single source can be handled differently from others of its kind. */
  sourceTranslations: SourceTranslationRow[]
  exclude: { collections?: string[]; profiles?: string[]; remoteControl?: boolean; scripts?: boolean }
  translations: TranslationRow[]
  savedWithObs?: string
  plugins: { name: string; version?: string; known: boolean }[]
  scripts: string[]
  remoteControl: boolean
  layouts: { id: string; name: string; /** The exact name OBS keeps it under (two can show the same name). */ key: string; scenes: string[]; sources: string[] }[]
  outputs: { id: string; name: string; /** Files inside it that can be removed one by one. */ files: string[]; /** Systems it was saved on (Windows, Linux, macOS). */ systems?: string[] }[]
}
export interface RenameRequest { path: string; installId?: string; kind: 'preset' | 'layout' | 'output' | 'scene'; id?: string; layoutId?: string; from?: string; to: string }

export interface Identity { name: string; email: string }
export interface IdentityState { mode: 'github' | 'custom'; name: string; email: string; github?: { login: string; name: string; email: string }; effective: Identity | null; /** What git itself would use here (its own settings), when this app has no choice. */ gitOwn: Identity | null }
export interface AuthorsState { authors: (Identity & { saves: number })[]; own: Identity | null; effective: Identity | null; gitOwn: Identity | null }
export interface StorageTargetInfo { endpoint: string; region: string; bucket: string; prefix?: string; label?: string }
export interface StorageState { target: StorageTargetInfo | null; hasKeys: boolean; canStoreKeys: boolean; sessionOnly?: boolean }

export interface Locations { assets: Record<string, string>; variables: Record<string, string> }

export type { ChangeItem } from '@obs-config-loader/core'
export type { ChangeDetail, OnlineComparison, ImportReport, ConflictMode, PluginFinding, RepoStatus, LogEntry, PullResult, PushResult, AssetNeed, GithubRepo, GitInstallHelp }

export interface IssueClash { id: string; where: string; ours: string; theirs: string; deleted?: string }
export interface PresetIssue { installId: string; at: string; clashes: IssueClash[] }
export type AddChangesResult =
  | { ok: true; status: 'saved' | 'nothing' | 'issue'; preset: string; issues?: number }
  | { ok: false; error: string }

export interface Api {
  platform: 'win32' | 'darwin' | 'linux'
  homeDir?: string
  /** Clashes the same setting changed two ways (kept until answered). */
  conflicts: {
    list(): Promise<Record<string, number>>
    get(presetPath: string): Promise<PresetIssue | null>
    /** `choices`: clash id -> whose version the preset keeps. */
    resolve(presetPath: string, choices: Record<string, 'preset' | 'obs'>): Promise<Done<object>>
  }
  installs: {
    /** The one button: add this OBS's work to the preset it is linked to. Never waits on checks. */
    addChanges(installId: string): Promise<AddChangesResult>
    list(): Promise<InstallInfo[]>
    /** Start this OBS (any install that has a known way to start it). */
    launch(id: string): Promise<{ ok: boolean; message: string; command?: string }>
    /** Which version is installed, which is newest, and how this kind of OBS is updated. */
    systemOptions(): Promise<{ id: string; label: string; explain: string }[]>
    systemInstall(optionId: string): Promise<{ ok: true; message: string } | { ok: false; error: string }>
    updateInfo(id: string): Promise<{ ok: true; installed?: string; latest: string; newer?: boolean; method: string; explain: string } | { ok: false; error: string }>
    update(id: string): Promise<{ ok: true; message: string } | { ok: false; error: string }>
    onUpdateProgress(cb: (p: { text: string; done?: number; total?: number }) => void): () => void
    /** Windows: download the newest portable OBS into a new folder inside `parent` (Documents by default) and add it. */
    install(parent?: string): Promise<Done<{ root: string; version: string }>>
    onInstallProgress(cb: (p: { phase: string; done?: number; total?: number; text: string }) => void): () => void
    /** Extra start options for this OBS: the known flags (from OBS's own source) and anything typed. */
    getLaunch(id: string): Promise<{ options: { flags: string[]; custom: string }; flags: { id: string; label: string; help: string }[] }>
    setLaunch(id: string, o: { flags: string[]; custom: string }): Promise<void>
    /** After a start (at time `since`, ms): has this OBS written to its own settings folder since? (A separate OBS that has not is using the main settings.) */
    verify(id: string, since: number): Promise<{ usesOwnSettings: boolean }>
    addPortable(): Promise<{ added?: InstallInfo; error?: string; cancelled?: boolean }>
    remove(id: string): Promise<void>
    openFolder(id: string): Promise<void>
  }
  instances: {
    /** Whether a separate OBS can be made from this install, and if not, why. */
    support(baseId: string, name?: string): Promise<InstanceSupport>
    create(r: { baseId: string; name: string; copySettings: boolean }): Promise<Done<{ install: InstallInfo }>>
    remove(id: string, deleteFiles: boolean): Promise<void>
    openPlugins(id: string): Promise<void>
  }
  bundle: {
    open(): Promise<BundleSummary | { error: string } | null>
    openFolder(): Promise<BundleSummary | { error: string } | null>
    openPath(path: string): Promise<BundleSummary | { error: string }>
    /** The preset this computer already has for an opened file (same setup), if any. */
    existing(handle: string): Promise<RepoInfo | null>
    /** Fetch the latest version from the address the file carries (or get updates for the preset we have). */
    latest(handle: string): Promise<Done<{ path: string; how: 'updated' | 'up-to-date' | 'downloaded' }>>
  }
  import: {
    plan(r: ImportRequest): Promise<ImportReport>
    apply(r: ImportRequest): Promise<{ written: number; backedUp: number; backupDir: string }>
  }
  export: {
    run(r: ExportRequest): Promise<ExportResult | { error: string } | null>
  }
  git: {
    state(): Promise<GitState>
    /** Runs the platform's installer route. Always followed by state() to see whether it worked. */
    install(): Promise<{ ok: boolean; message: string }>
  }
  compile: {
    info(): Promise<{ toggles: { id: string; label: string; help: string; defaultOn: boolean }[]; platform: string }>
    run(r: { srcDir: string; prefix: string; toggles: Record<string, boolean>; custom: string; buildType?: 'Release' | 'RelWithDebInfo' | 'Debug' }): Promise<{ ok: true; prefix: string; added: boolean } | { ok: false; error: string; problems?: string[]; hint?: string }>
    onEvent(cb: (e: { t: 'step'; id: string; title: string; state: string } | { t: 'line'; line: string }) => void): () => void
  }
  tailscale: {
    state(): Promise<{ installed: boolean; running: boolean; needsLogin: boolean; ip: string; dns: string; detail: string }>
    install(): Promise<{ ok: true } | { ok: false; error: string }>
    signIn(): Promise<{ ok: true } | { ok: false; error: string }>
    /** Share a local web page on this computer's private address. */
    serve(port: number): Promise<{ ok: true } | { ok: false; error: string }>
  }
  /** A script that draws its screens in a tab of the app. Events arrive through `onEvent`. */
  script: {
    /** `installId`: the OBS the tab is for (an installation card); else the preset's first one. */
    start(path: string, stepId: string, label: string, installId?: string): Promise<Done<{ id: string }>>
    send(id: string, msg: { t: 'submit'; id: string; button: string; values: Record<string, string | boolean> } | { t: 'closed' }): Promise<boolean>
    stop(id: string): Promise<void>
    onEvent(cb: (e: { id: string; msg: Record<string, any> }) => void): () => void
  }
  setup: {
    /** `folders`: the folder names this preset knows (what a step can point at with `{{var:NAME}}`). */
    plan(path: string, installId?: string): Promise<{ steps: SetupStepInfo[]; folders: string[]; name?: string }>
    /** Starts the step (never by itself: only when the person pressed the button). */
    run(path: string, stepId: string, installId?: string): Promise<Done<{ runId: string }>>
    poll(runId: string, from: number): Promise<SetupPoll>
    add(path: string, step: NewSetupStep): Promise<Done<object>>
    /** Files already in the preset that look like a control tab. */
    suggest(path: string): Promise<{ label: string; file: string; variable?: string; rel: string }[]>
    /** Choose a file on this computer; it is copied into the preset. `error` is empty when the person cancelled. */
    importFile(path: string): Promise<Done<{ file: string; rel: string }>>
    setPin(path: string, stepId: string, pin: boolean): Promise<Done<object>>
    remove(path: string, stepId: string): Promise<Done<object>>
    /** Show (or stop showing) a button for the step on the preset's tile and on the cards of the OBS that follow it. */
  }
  github: {
    state(): Promise<GithubState>
    tokenUrl: string
    connect(token: string): Promise<Done<{ login: string; sessionOnly: boolean }>>
    disconnect(): Promise<void>
    repos(): Promise<Done<{ repos: GithubRepo[] }>>
    /** The organisations this account belongs to (a preset can be backed up under one of them instead of under the account). */
    orgs(): Promise<Done<{ orgs: string[] }>>
  }
  repos: {
    list(): Promise<RepoInfo[]>
    /** A suggested empty folder for a new or cloned repository (under Documents), never one that is in use. */
    suggestFolder(name: string): Promise<string>
    addExisting(): Promise<Done<{ repo: RepoInfo }>>
    clone(url: string, folder: string): Promise<Done<{ repo: RepoInfo }>>
    create(r: { installId: string; name: string; folder: string; github?: { private: boolean; org?: string }; exclude?: ExportRequest['exclude']; link?: boolean; cloudSkip?: { layouts?: string[]; outputs?: string[]; scripts?: boolean; remoteControl?: boolean } }): Promise<Done<{ repo: RepoInfo; published?: string; remoteUrl?: string }>>
    /** Ask the online copy what is new (so counts are true), then the preset's current state. */
    check(path: string): Promise<{ ok: boolean; message?: string; repo: RepoInfo }>
    fromBundle(handle: string, folder: string, installId?: string): Promise<Done<{ repo: RepoInfo }>>
    remove(path: string): Promise<void>
    /** Link the preset to an OBS on this computer, or (null) unlink it: the preset stays exactly as it is. */
    setInstall(path: string, installId: string | null): Promise<void>
    unlink(path: string, installId: string): Promise<void>
    setRemote(path: string, url: string): Promise<Done<object>>
    publish(path: string, name: string, priv: boolean, org?: string, replace?: boolean): Promise<Done<{ url: string; pushed: boolean }>>
    /** What OBS has changed since the last save (dry run). */
    /** `changed`: what OBS has that the preset does not. `pending`: what the preset has that this OBS does not (null: not known yet). */
    live(path: string, installId: string, withDiff?: boolean): Promise<{ changed: string[]; details?: ChangeDetail[]; pending?: string[] | null; loaderRefresh?: { files: string[]; from: string; to: string; obsChanged: string }; unsynced?: boolean; presetSaved?: { date: string; by: string; subject: string }; obsChanged?: string } | { error: string }>
    save(path: string, installId: string, commitDirtyFirst: boolean, onConflict?: SaveConflictChoice, confirmRemoval?: boolean, keepPresetFiles?: string[], keepPresetParts?: Record<string, string[]>): Promise<SaveResult>
    pull(path: string, onConflict?: PullConflictChoice): Promise<PullResult>
    /** `force`: replace the online copy with this one (refused if someone pushed since we last looked). */
    push(path: string, force?: boolean): Promise<PushResult>
    compare(path: string): Promise<OnlineComparison | null>
    /** Replace this copy with the online one; the old one is kept on a branch. */
    useOnline(path: string): Promise<Done<{ kept: string }>>
    log(path: string): Promise<LogEntry[]>
    needs(path: string): Promise<AssetNeed[]>
    /** Files renamed outside the app (same contents, same folder), by the name the preset knows. */
    renamed(path: string): Promise<RenamedFile[]>
    /** Remember the new name; with an OBS given and closed, its scenes are pointed at it too. */
    acceptRename(path: string, id: string, to: string, installId?: string): Promise<Done<{ fixedInObs: number; obsRunning: boolean }>>
    setAsset(path: string, assetId: string, file: string): Promise<void>
    openFolder(path: string): Promise<void>
  }
  obs: { scan(installId: string): Promise<ObsScan> }
  identity: {
    get(): Promise<IdentityState>
    /** `github`: the signed-in account's name and private address. `custom`: the name and address typed here. Never written to git's own settings. */
    set(mode: 'github' | 'custom', name: string, email: string): Promise<Done<object>>
  }
  storage: {
    state(): Promise<StorageState>
    /** Tries the storage (write, read, remove) before keeping anything. `keys` null: keep the keys already saved. */
    save(target: StorageTargetInfo, keys: { accessKeyId: string; secretAccessKey: string } | null): Promise<Done<{ sessionOnly: boolean }>>
    forget(): Promise<void>
    /** One line (a secret) that lets another computer use this preset's storage. */
    pairCode(presetPath: string): Promise<Done<{ code: string }>>
    /** Use a pairing code for this preset only. */
    pair(presetPath: string, code: string): Promise<Done<object>>
    onProgress(cb: (p: { id: string; filename: string; done: number; total: number }) => void): () => void
  }
  settings: {
    get(): Promise<AppSettings>
    setPresetsRoot(path: string | null): Promise<void>
    setRememberKeys(on: boolean): Promise<void>
  }
  presets: {
    details(path: string): Promise<PresetDetails>
    keys(path: string): Promise<{ count: number; canStore: boolean }>
    /** A setup file (.obsbundle) from a preset. `independent`: whoever opens it gets a preset of their own, with their own GitHub copy. */
    exportFile(path: string, o: { includeKeys: boolean; bigFiles: string[]; independent: boolean; /** Exactly these files go in (small ones too). */ mediaIds?: string[]; leaveOut?: { collections?: string[]; profiles?: string[]; scripts?: boolean; remoteControl?: boolean } }): Promise<Done<{ path: string; keys: number; missingMedia: string[]; independent: boolean }>>
    scanFile(path: string): Promise<FileChoice[]>
    /** What only this computer has of the preset (not on GitHub), as a companion file (.obsextras). */
    extrasInfo(path: string): Promise<ExtrasInfo>
    exportExtras(path: string, o: { includeKeys: boolean; mediaIds: string[] }): Promise<Done<{ path: string; files: number; media: number; keys: number; bytes: number }>>
    /** Make a preset from a setup file, or put an extras file into its preset. Without a path, asks for the file. */
    importFile(path?: string): Promise<Done<ImportedFile>>
    overview(path: string): Promise<PresetOverview>
    setStorage(path: string, patch: StoragePatch): Promise<Done<{ changed: boolean; pushed: boolean }>>
    setExclude(path: string, exclude: NonNullable<ExportRequest['exclude']>): Promise<Done<object>>
    setOverrides(path: string, overrides: Record<string, Record<string, string | null>>): Promise<Done<object>>
    move(path: string, parentFolder: string): Promise<Done<{ repo: RepoInfo }>>
    rename(r: RenameRequest): Promise<Done<{ alsoInObs: boolean }>>
    /** Take a scene collection or profile out of a preset. With `installId`, also out of that OBS (by exact file/folder name; OBS must be closed). */
    setIcon(path: string): Promise<Done<{ cancelled?: boolean }>>
    removeIcon(path: string): Promise<Done<object>>
    setTheme(path: string, theme: string | null): Promise<{ ok: true }>
    removePart(r: { path: string; kind: 'layout' | 'output'; id: string; installId?: string; scene?: string; file?: string }): Promise<Done<{ alsoInObs: boolean }>>
    /** Rename the GitHub repository (the app always keeps the `OBS-Config-` start). */
    renameOnline(path: string, name: string): Promise<Done<{ name: string }>>
    setOnline(path: string, on: boolean, name: string, priv: boolean, org?: string, replace?: boolean): Promise<Done<{ url?: string; needsAccount?: boolean }>>
    authors(path: string): Promise<AuthorsState>
    /** This preset's own name for saves (null: use the app-wide one). Future saves only. */
    setAuthor(path: string, who: Identity | null): Promise<Done<object>>
    /** Every save in the preset (and its GitHub copy) is changed to this name. */
    rewriteAuthors(path: string, who: Identity): Promise<Done<{ rewritten: number; changed: boolean; online: boolean; pushed: boolean; pushError?: string }>>
    /** The files that are kept in the big-file storage (new ones are uploaded now). */
    setStored(path: string, ids: string[]): Promise<Done<{ uploaded: number; already: number; pushed: boolean }>>
    fetchStored(path: string): Promise<Done<{ downloaded: number; failed: { filename: string; error: string }[] }>>
    setSourceOverrides(path: string, overrides: Record<string, Record<string, string | null>>): Promise<Done<object>>
  }
  locations: {
    load(bundleId: string): Promise<Locations>
    save(bundleId: string, l: Locations): Promise<void>
  }
  files: {
    pick(title: string, folder?: boolean): Promise<string | null>
    /** Show a file in the system's file manager. */
    reveal(path: string): Promise<void>
  }
  secrets: {
    load(bundleId: string): Promise<Record<string, string>>
    save(bundleId: string, values: Record<string, string>): Promise<boolean>
  }
  updates: {
    state(): Promise<UpdateState>
    check(): Promise<UpdateState>
    install(): Promise<void>
    onState(cb: (s: UpdateState) => void): () => void
  }
  window: {
    /** Draw the title bar with the theme instead of the system's (takes effect after a restart). */
    frame(): Promise<{ custom: boolean; platform: string }>
    setCustomFrame(on: boolean): Promise<void>
    control(action: 'minimize' | 'maximize' | 'close'): Promise<void>
    onState(cb: (maximized: boolean) => void): () => void
    restart(): Promise<void>
  }
  app: { version(): Promise<string>; openExternal(url: string): Promise<void>; refresh(): Promise<boolean> }
  /** Real path of a dropped file (the renderer has no other way to get it). */
  pathForFile(f: File): string
}

declare global {
  interface Window { obsLoader: Api }
}
