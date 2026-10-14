const fs = require('fs');
const path = require('path');

const PROJECT_ROOT = path.resolve(__dirname, '..');
const NODE_OWNED_DIRS = [
  path.resolve(PROJECT_ROOT, 'static', 'images', 'user community posts'),
  path.resolve(PROJECT_ROOT, 'static', 'images', 'user profile pictures')
];

function normalizeStoredPath(storedPath) {
  if (!storedPath || typeof storedPath !== 'string') return null;
  const cleaned = storedPath.trim().replace(/\\/g, '/');
  if (!cleaned) return null;

  // Old records may contain a Windows absolute path. Keep it only if it still
  // points inside this Node service's project directory.
  const looksLikeWebPath = cleaned.startsWith('/static/') || cleaned.startsWith('/uploads/');
  if (path.isAbsolute(cleaned) && !looksLikeWebPath) return path.normalize(cleaned);

  return path.resolve(PROJECT_ROOT, cleaned.replace(/^\/+/, ''));
}

function isNodeOwnedFile(storedPath) {
  const absolute = normalizeStoredPath(storedPath);
  if (!absolute) return false;

  return NODE_OWNED_DIRS.some((dir) => {
    const relative = path.relative(dir, absolute);
    return relative && !relative.startsWith('..') && !path.isAbsolute(relative);
  });
}

async function safeDeleteNodeOwnedFile(storedPath) {
  if (!storedPath || !isNodeOwnedFile(storedPath)) {
    return { deleted: false, skipped: true };
  }

  const absolute = normalizeStoredPath(storedPath);

  try {
    await fs.promises.access(absolute, fs.constants.F_OK);
  } catch (error) {
    // Missing files are already in the desired state. Do not log noisy ENOENTs.
    if (error.code === 'ENOENT') return { deleted: false, missing: true };
    throw error;
  }

  try {
    await fs.promises.unlink(absolute);
    return { deleted: true };
  } catch (error) {
    if (error.code === 'ENOENT') return { deleted: false, missing: true };
    throw error;
  }
}

module.exports = {
  normalizeStoredPath,
  isNodeOwnedFile,
  safeDeleteNodeOwnedFile
};
