// Used only by "private" mode. See vite.config.ts.
import { NO_FILES, type FileKind, type Files } from './files';

const found = import.meta.glob<string>('../../private/*.csv', { query: '?raw', import: 'default', eager: true });

export const startingFiles: Files = { ...NO_FILES };
for (const kind of Object.keys(NO_FILES) as FileKind[]) {
  startingFiles[kind] = found[`../../private/${kind}.csv`] ?? '';
}
export const isSample = false;
