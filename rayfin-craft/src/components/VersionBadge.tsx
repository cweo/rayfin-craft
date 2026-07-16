/** Release/build version pinned to the top-left corner on every screen. */
export function VersionBadge() {
  return (
    <div
      className="pointer-events-none fixed left-2 top-2 z-50 select-none rounded bg-black/50 px-2 py-0.5 font-mono text-[11px] leading-none text-white/70 backdrop-blur-sm"
      aria-label={`Rayfin Craft version ${__APP_VERSION__}`}
    >
      v{__APP_VERSION__}
    </div>
  );
}
