// Single source of truth: the version of the root package.
import rootPkg from '../../../package.json' with { type: 'json' };

export const VERSION: string = rootPkg.version;
