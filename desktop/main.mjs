// The game as an app for the Mac and for Windows: a window with the page of the website, whose files lie in the app. So it
// plays without a connection. Only the updates ask for one, see updater.mjs.
//
//   npm start                  runs it from here
//   npm run build:mac          and build:win pack it, into release

import { BrowserWindow, Menu, app, ipcMain, protocol, screen, session, shell } from 'electron';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { serve } from './serve.mjs';
import { TEXTS, Words, pick } from './texts.mjs';
import { Updater } from './updater.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const MAC = process.platform === 'darwin';
const SITE = app.isPackaged ? join(process.resourcesPath, 'site') : join(HERE, '..', 'dist');
/** It has to stay for good: the browser keeps the saves by it. */
const ORIGIN = 'detective://app';
const LINKS = { site: 'https://detective.ayanami.date', source: 'https://github.com/waifwu/DetectiveEva' };
const { releases } = JSON.parse(readFileSync(join(HERE, 'package.json'), 'utf8'));

// The page has an address of its own, like one of the web: with storage, modules, and sound that comes in parts.
protocol.registerSchemesAsPrivileged([
  { scheme: 'detective', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } },
]);

const words = new Words();
let win = null;
let updater = null;

/** Only pages of the web, and in the player's browser. */
function openOutside(address) {
  if (URL.canParse(address) && ['https:', 'http:'].includes(new URL(address).protocol)) shell.openExternal(address);
}

/** The game's own way there, or its options wouldn't know of it. */
function toggleFullScreen() {
  win?.webContents.executeJavaScript('game.fullScreen.toggle()', true).catch(() => win?.setFullScreen(!win.isFullScreen()));
}

function buildMenu() {
  const { say } = words;
  const line = { type: 'separator' };
  const help = {
    ...(MAC && { role: 'help' }),
    label: say('help'),
    submenu: [
      updater.menuItem(),
      { label: say('version', app.getVersion()), enabled: false },
      line,
      { label: say('site'), click: () => openOutside(LINKS.site) },
      { label: say('source'), click: () => openOutside(LINKS.source) },
    ],
  };
  const template = MAC ? [
    {
      label: app.name,
      submenu: [
        { role: 'about', label: say('about') }, updater.menuItem(), line,
        { role: 'hide', label: say('hide') }, { role: 'hideOthers', label: say('hideOthers') }, { role: 'unhide', label: say('showAll') }, line,
        { role: 'quit', label: say('quit') },
      ],
    },
    { label: say('game'), submenu: [{ label: say('fullScreen'), accelerator: 'Ctrl+Cmd+F', click: toggleFullScreen }] },
    { label: say('window'), submenu: [{ role: 'minimize', label: say('minimize') }, { role: 'close', label: say('close') }] },
    help,
  ] : [
    {
      label: say('game'),
      submenu: [
        { label: say('fullScreen'), accelerator: 'F11', click: toggleFullScreen }, line,
        { label: say('exit'), accelerator: 'Alt+F4', click: () => app.quit() },
      ],
    },
    help,
  ];
  if (!app.isPackaged) template.push({ label: 'Develop', submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }] });
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function openWindow() {
  // The picture is 4 by 3 and fills the window: 960 lines are as sharp as the page draws it, if the screen has room for them.
  const { width, height } = screen.getPrimaryDisplay().workAreaSize;
  const lines = Math.round(Math.max(480, Math.min(960, height - 120, (width - 80) * 3 / 4)));
  win = new BrowserWindow({
    width: Math.round(lines * 4 / 3), height: lines, minWidth: 480, minHeight: 360, useContentSize: true,
    show: false, backgroundColor: '#000000', title: app.name,
    webPreferences: { preload: join(HERE, 'preload.cjs'), spellcheck: false, autoplayPolicy: 'no-user-gesture-required' },
  });
  win.once('ready-to-show', () => win.show());
  win.on('closed', () => { win = null; });
  win.on('page-title-updated', (event) => event.preventDefault());
  for (const kind of ['', 'html-']) { // on Windows the menu stands in the window
    win.on(`enter-${kind}full-screen`, () => win.setMenuBarVisibility(false));
    win.on(`leave-${kind}full-screen`, () => win.setMenuBarVisibility(true));
  }
  win.webContents.setWindowOpenHandler(({ url }) => {
    openOutside(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (event, url) => {
    if (url.startsWith(`${ORIGIN}/`)) return;
    event.preventDefault();
    openOutside(url);
  });
  win.loadURL(`${ORIGIN}/play`);
}

async function start() {
  await app.whenReady();
  words.language = pick(app.getPreferredSystemLanguages()); // the page goes by the same ones, see web/first-language.mjs
  protocol.handle('detective', (request) => serve(request, SITE));
  const allowed = new Set(['fullscreen', 'keyboardLock']); // the latter for Escape, which opens the pause menu
  session.defaultSession.setPermissionRequestHandler((page, permission, answer) => answer(allowed.has(permission)));
  session.defaultSession.setPermissionCheckHandler((page, permission) => allowed.has(permission));

  updater = new Updater({ releases, words, window: () => win, onChange: buildMenu });
  ipcMain.on('speak', (event, language) => {
    if (!Object.hasOwn(TEXTS, language) || language === words.language) return;
    words.language = language;
    buildMenu();
  });
  buildMenu();
  openWindow();
  updater.start();
}

if (app.requestSingleInstanceLock()) {
  app.setAppUserModelId('date.ayanami.detective');
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  start();
} else {
  app.quit();
}
