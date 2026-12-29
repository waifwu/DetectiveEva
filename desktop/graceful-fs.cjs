// The Mac app is signed as it is packed, which opens all of its files at the same time. They are more than macOS lets a
// program hold open. With this, a file that finds no room waits for its turn.
require('graceful-fs').gracefulify(require('fs'));
