/**
 * electron/steam.js can read the Steam install on the PC it runs on. A web page
 * has no disk to read, and src/web/api.js never calls that half - but its
 * imports still have to resolve. Reaching any of these is a bug, so they throw.
 */
const unavailable = () => { throw new Error('This only works in the desktop app.'); };
export const execFile = unavailable;
export const readFile = unavailable;
export const readdir = unavailable;
export const homedir = unavailable;
export const join = unavailable;
export default { execFile, readFile, readdir, homedir, join };
