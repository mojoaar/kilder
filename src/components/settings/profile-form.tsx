'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { useRouter } from 'next/navigation';
import { authClient } from '@/lib/auth-client';
import { removeAvatarAction, uploadAvatarAction } from '@/app/[locale]/settings/actions';
import { UserAvatar } from '@/components/user-avatar';

export function ProfileForm({ name, image: initialImage }: { name: string; image: string | null }) {
  const t = useTranslations('settings.profile');
  const router = useRouter();
  const [value, setValue] = useState(name);
  const [status, setStatus] = useState<'idle' | 'saved' | 'error'>('idle');
  const [image, setImage] = useState<string | null>(initialImage);
  const [avatarStatus, setAvatarStatus] = useState<'idle' | 'saving' | 'saved' | 'removed' | 'error'>('idle');

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setStatus('idle');
    const { error } = await authClient.updateUser({ name: value.trim() });
    setStatus(error ? 'error' : 'saved');
    if (!error) router.refresh();
  }

  async function onAvatarSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const file = formData.get('avatar');
    if (!(file instanceof File) || file.size === 0) return;
    setAvatarStatus('saving');
    try {
      const result = await uploadAvatarAction(formData);
      if ('ok' in result) {
        setImage(result.image);
        setAvatarStatus('saved');
        form.reset();
        router.refresh();
      } else {
        setAvatarStatus('error');
      }
    } catch {
      setAvatarStatus('error');
    }
  }

  async function onRemoveAvatar() {
    setAvatarStatus('saving');
    try {
      await removeAvatarAction();
      setImage(null);
      setAvatarStatus('removed');
      router.refresh();
    } catch {
      setAvatarStatus('error');
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-4">
        <UserAvatar name={value || name} image={image} size="lg" />
        <form onSubmit={onAvatarSubmit} className="space-y-2">
          <label className="block text-sm">
            <span className="text-muted">{t('avatar')}</span>
            <input
              className="k-input mt-1 block w-full text-xs file:mr-2 file:rounded file:border-0 file:bg-surface-2 file:px-2 file:py-1 file:text-text"
              type="file"
              name="avatar"
              accept="image/png,image/jpeg,image/webp,image/gif"
              required
            />
          </label>
          <p className="text-xs text-muted">{t('avatarHint')}</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className="k-btn px-3 py-1.5 text-xs" disabled={avatarStatus === 'saving'}>
              {avatarStatus === 'saving' ? t('avatarSaving') : t('upload')}
            </button>
            {image ? (
              <button
                type="button"
                className="k-btn-ghost px-3 py-1.5 text-xs"
                onClick={onRemoveAvatar}
                disabled={avatarStatus === 'saving'}
              >
                {t('remove')}
              </button>
            ) : null}
            {avatarStatus === 'saved' ? <span className="text-xs text-success">{t('avatarSaved')}</span> : null}
            {avatarStatus === 'removed' ? <span className="text-xs text-success">{t('avatarRemoved')}</span> : null}
            {avatarStatus === 'error' ? <span className="text-xs text-danger">{t('avatarError')}</span> : null}
          </div>
        </form>
      </div>

      <form onSubmit={onSubmit} className="space-y-3">
        <label className="block text-sm">
          <span className="text-muted">{t('name')}</span>
          <input
            className="k-input mt-1 w-full"
            name="name"
            value={value}
            onChange={(event) => setValue(event.target.value)}
            required
            minLength={1}
            maxLength={80}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" className="k-btn" disabled={value.trim().length === 0}>
            {t('save')}
          </button>
          {status === 'saved' ? <span className="text-xs text-success">{t('saved')}</span> : null}
          {status === 'error' ? <span className="text-xs text-danger">{t('error')}</span> : null}
        </div>
      </form>
    </div>
  );
}
