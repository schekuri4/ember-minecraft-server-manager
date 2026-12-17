export interface PlayitTarget { platform: NodeJS.Platform; arch: string; }
/** The platform name playitd reports when it registers with playit.gg. */
export type PlayitPlatform = 'windows' | 'macos';

/** The platform playitd runs on here, or undefined when Ember has no verified agent for this system. */
export function playitPlatform(target: PlayitTarget = { platform: process.platform, arch: process.arch }): PlayitPlatform | undefined {
  if (target.platform === 'win32' && target.arch === 'x64') return 'windows';
  // The macOS release is a universal binary covering both architectures.
  if (target.platform === 'darwin' && (target.arch === 'arm64' || target.arch === 'x64')) return 'macos';
  return undefined;
}
