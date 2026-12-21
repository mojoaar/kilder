export function UserAvatar({
  name,
  image,
  size = 'md',
}: {
  name: string;
  image: string | null;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass = size === 'sm' ? 'h-6 w-6 text-[10px]' : size === 'lg' ? 'h-16 w-16 text-xl' : 'h-7 w-7 text-xs';
  const initial = name.trim().charAt(0).toUpperCase() || '?';

  if (image) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={image}
        alt=""
        className={`${sizeClass} shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${sizeClass} flex shrink-0 items-center justify-center rounded-full bg-surface-2 font-mono text-muted`}
    >
      {initial}
    </span>
  );
}
