// The page in one of the apps, ../desktop and ../android. They show it as it is, and it needs only little of them. In a
// browser none of this is there.

const app = globalThis.DetectiveApp;

/** The app has words of its own, in its menus and about updates. */
export const tellApp = (language) => app?.speak(language);

/** The Back of a phone. Where `goBack()` gives false, it leads out of the game. */
export function followBack(goBack) {
  if (app) document.addEventListener('appback', (event) => { if (goBack()) event.preventDefault(); });
}

let choosing = false;

/** True means Android handles the request. Only the result of writing the document can confirm the export. */
export function saveInApp({ name, text }, saved) {
  if (!app?.save) return false; // a phone's web view knows no downloads
  if (choosing) return true;
  choosing = true;
  const finish = ({ detail }) => {
    choosing = false;
    if (detail === 'saved') saved();
  };
  document.addEventListener('appsave', finish, { once: true });
  try {
    app.save(name, text);
  } catch (error) {
    document.removeEventListener('appsave', finish);
    choosing = false;
    throw error;
  }
  return true;
}
