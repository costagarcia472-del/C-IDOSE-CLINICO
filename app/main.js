'use strict';
// Processo principal (Electron 22 / Node 16, Windows 7–11). Janela sem Node na interface, base local, serviços, IPC.
const { app, BrowserWindow, ipcMain, session, dialog } = require('electron'); const path = require('path'), fs = require('fs');
const { createServices } = require('./services'); const { createRouter } = require('./ipc');
const { loadConfig } = require('./config');
if (!app.requestSingleInstanceLock()) { app.quit(); } else {
  let S = null, win = null;
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    const dir = app.getPath('userData'); fs.mkdirSync(dir, { recursive: true }); const cfg = loadConfig(dir, process.resourcesPath || path.join(__dirname, '..'));
    try { S = createServices(cfg, { cfgFile: path.join(dir, 'ceidose.config.json') }); } catch (e) { dialog.showErrorBox('CÉIDOSE', 'Não foi possível abrir a base de dados local:\n' + e.message); app.quit(); return; }
    const router = createRouter(S, { log: (...a) => log(...a), pickFile: kind => dialog.showOpenDialog(win, kind === 'dir' ? { properties: ['openDirectory'], title: 'Pasta do v5 (que contém public/app.html)' } : { properties: ['openFile'], title: 'Base de dados do v5', filters: [{ name: 'Base SQLite', extensions: ['sqlite', 'sqlite3', 'db'] }, { name: 'Todos', extensions: ['*'] }] }).then(r => r.canceled ? null : r.filePaths[0]) }); const key = e => String(e.sender.id);
    const logf = path.join(dir, 'ceidose.log'); const log = (ch, r) => { try { if (r && r.ok === false && ['AUTH', 'FORBIDDEN'].indexOf(r.code) < 0) fs.appendFileSync(logf, new Date().toISOString() + ' ' + ch + ' ' + (r.code || '') + ' ' + r.error + '\n'); } catch (e) { } return r; };
    // se já houver configuração guardada do EDAN i15, liga-se ao arrancar (falhas só ficam no log; o semáforo mostra o estado)
    try { const gc = S.gas._loadCfg(); if (gc && gc.host && gc.transport !== 'serial') S.gas.start().catch(e => { try { fs.appendFileSync(logf, new Date().toISOString() + ' gas:start ' + e.message + '\n'); } catch (x) { } }); } catch (e) { }
    ipcMain.on('ceidose:sync', (e, ch, args) => { e.returnValue = log(ch, router.callSync(key(e), ch, args)); });
    ipcMain.handle('ceidose:call', async (e, ch, args) => log(ch, await router.call(key(e), ch, args)));
    // (a política de segurança da página também vai no <meta> do index.html, porque ficheiros file:// não passam por estes cabeçalhos)
    session.defaultSession.webRequest.onHeadersReceived((d, cb) => cb({ responseHeaders: Object.assign({}, d.responseHeaders, { 'Content-Security-Policy': ["default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; form-action 'none'"] }) }));
    session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(false));
    win = new BrowserWindow({ width: 1366, height: 800, minWidth: 360, minHeight: 600, show: false, backgroundColor: '#ffffff', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); win.webContents.on('will-navigate', (ev, url) => { if (!url.startsWith('file://')) ev.preventDefault(); });
    win.once('ready-to-show', () => win.show()); win.removeMenu(); const wcId = String(win.webContents.id); const ui = path.join(__dirname, '..', 'dist', 'index.html');
    if (!fs.existsSync(ui)) { dialog.showErrorBox('CÉIDOSE', 'Interface não encontrada (dist/index.html). O instalador foi gerado sem o passo "python renderer/build_real.py".'); app.quit(); return; }
    win.webContents.on('did-fail-load', (ev, code, desc) => dialog.showErrorBox('CÉIDOSE', 'Falha ao carregar a interface: ' + desc)); win.loadFile(ui);
    win.webContents.on('destroyed', () => { try { if (S) S.auth.logout(wcId); } catch (e) { } });
  });
  app.on('window-all-closed', () => { if (S) S.close(); app.quit(); });
}
