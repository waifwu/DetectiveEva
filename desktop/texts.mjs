// The words of the apps' menus and of their updates. The game's own are in ../text.

export const TEXTS = {
  en: {
    about: 'About Detective Evangelion', hide: 'Hide Detective Evangelion', hideOthers: 'Hide Others', showAll: 'Show All',
    quit: 'Quit Detective Evangelion', exit: 'Exit',
    game: 'Game', fullScreen: 'Full Screen', window: 'Window', minimize: 'Minimize', close: 'Close', help: 'Help',
    version: 'Version {0}', site: 'Play in a Browser', source: 'Source on GitHub',
    check: 'Check for Updates…', checking: 'Checking for Updates…', get: 'Update to Version {0}…',
    loading: 'Downloading Version {0} ({1}%)', preparing: 'Preparing Version {0}…', restart: 'Restart to Update to Version {0}',
    newest: 'You have the newest version.', noAnswer: "Couldn't check for updates.",
    found: 'Version {0} is out.', foundMore: 'You have version {0}. The update is {1} MB and downloads while you play. Your saves stay.',
    update: 'Update', later: 'Later',
    ready: 'Version {0} is ready.', readyMore: 'Save first if you are in the middle of the story. If you choose Later, it is installed when you close the game.',
    restartNow: 'Restart Now', ok: 'OK',
    failed: "The update didn't work.",
    byHand: 'The app may not replace itself in this folder.', byHandMore: 'The new version is open in the Finder. Close the game, then drag it to Applications, over this one. Your saves stay.',
  },
  es: {
    about: 'Acerca de Detective Evangelion', hide: 'Ocultar Detective Evangelion', hideOthers: 'Ocultar otros', showAll: 'Mostrar todo',
    quit: 'Salir de Detective Evangelion', exit: 'Salir',
    game: 'Juego', fullScreen: 'Pantalla completa', window: 'Ventana', minimize: 'Minimizar', close: 'Cerrar', help: 'Ayuda',
    version: 'Versión {0}', site: 'Jugar en el navegador', source: 'Código en GitHub',
    check: 'Buscar actualizaciones…', checking: 'Buscando actualizaciones…', get: 'Actualizar a la versión {0}…',
    loading: 'Descargando la versión {0} ({1} %)', preparing: 'Preparando la versión {0}…', restart: 'Reiniciar para actualizar a la versión {0}',
    newest: 'Tienes la versión más reciente.', noAnswer: 'No se pudo buscar actualizaciones.',
    found: 'Ya salió la versión {0}.', foundMore: 'Tienes la versión {0}. La actualización pesa {1} MB y se descarga mientras juegas. Tus partidas se conservan.',
    update: 'Actualizar', later: 'Más tarde',
    ready: 'La versión {0} está lista.', readyMore: 'Si estás en medio de la historia, guarda antes. Si eliges «Más tarde», se instala al cerrar el juego.',
    restartNow: 'Reiniciar ahora', ok: 'Aceptar',
    failed: 'La actualización no funcionó.',
    byHand: 'La aplicación no puede reemplazarse a sí misma en esta carpeta.', byHandMore: 'La nueva versión está abierta en el Finder. Cierra el juego y arrástrala a Aplicaciones, encima de esta. Tus partidas se conservan.',
  },
  ja: {
    about: 'Detective Evangelionについて', hide: 'Detective Evangelionを隠す', hideOthers: 'ほかを隠す', showAll: 'すべてを表示',
    quit: 'Detective Evangelionを終了', exit: '終了',
    game: 'ゲーム', fullScreen: 'フルスクリーン', window: 'ウインドウ', minimize: 'しまう', close: '閉じる', help: 'ヘルプ',
    version: 'バージョン {0}', site: 'ブラウザでプレイ', source: 'GitHubのソースコード',
    check: 'アップデートを確認…', checking: 'アップデートを確認中…', get: 'バージョン {0} にアップデート…',
    loading: 'バージョン {0} をダウンロード中（{1}%）', preparing: 'バージョン {0} を準備中…', restart: '再起動してバージョン {0} にアップデート',
    newest: '最新バージョンです。', noAnswer: 'アップデートを確認できませんでした。',
    found: 'バージョン {0} が公開されました。', foundMore: '現在のバージョンは {0} です。アップデートは {1} MBで、プレイ中にダウンロードされます。セーブデータはそのまま残ります。',
    update: 'アップデート', later: 'あとで',
    ready: 'バージョン {0} の準備ができました。', readyMore: 'ストーリーの途中なら、先にセーブしてください。「あとで」を選ぶと、ゲームの終了時にインストールされます。',
    restartNow: '今すぐ再起動', ok: 'OK',
    failed: 'アップデートできませんでした。',
    byHand: 'このフォルダでは、アプリを自動で入れ替えられません。', byHandMore: '新しいバージョンをFinderで開きました。ゲームを終了してから、「アプリケーション」にドラッグして上書きしてください。セーブデータはそのまま残ります。',
  },
};

/** The first of these languages (`es-MX`, `ja`) that there are words for, or English. */
export const pick = (languages) => languages.map((one) => one.toLowerCase().split('-')[0]).find((one) => Object.hasOwn(TEXTS, one)) ?? 'en';

/** `say('version', '1.0.0')`, in the language that was set last. */
export class Words {
  language = 'en';

  say = (name, ...values) => TEXTS[this.language][name].replace(/\{(\d)\}/g, (_, i) => values[i]);
}
