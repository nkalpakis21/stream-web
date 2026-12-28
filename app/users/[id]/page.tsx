'use client';

import { useEffect, useState } from 'react';
import { getUser } from '@/lib/services/users';
import { getInitials } from '@/lib/utils/avatar';
import { LISTENER_NAME } from '@/lib/notifications/copy';

type ProfileState =
  | { status: 'loading' }
  | { status: 'missing' }
  | { status: 'ready'; name: string; photoURL: string | null };

export default function UserProfilePage({ params }: { params: { id: string } }) {
  const [profile, setProfile] = useState<ProfileState>({ status: 'loading' });

  useEffect(() => {
    let cancelled = false;
    setProfile({ status: 'loading' });
    getUser(params.id)
      .then((user) => {
        if (cancelled) return;
        if (!user) {
          setProfile({ status: 'missing' });
          return;
        }
        const display = user.displayName?.trim();
        setProfile({
          status: 'ready',
          name: display || LISTENER_NAME,
          photoURL: user.photoURL?.trim() || null,
        });
      })
      .catch(() => {
        if (!cancelled) setProfile({ status: 'missing' });
      });
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  if (profile.status === 'missing') {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <p className="text-sm text-muted-foreground">This listener doesn&apos;t exist.</p>
      </main>
    );
  }

  if (profile.status !== 'ready') {
    return (
      <main className="mx-auto max-w-lg px-4 py-12">
        <div className="h-16 w-16 animate-pulse rounded-full bg-muted" />
      </main>
    );
  }

  return (
    <main className="mx-auto flex max-w-lg items-center gap-4 px-4 py-12">
      <ProfileAvatar name={profile.name} photoURL={profile.photoURL} />
      <h1 className="text-[21px] font-semibold text-foreground">{profile.name}</h1>
    </main>
  );
}

function ProfileAvatar({ name, photoURL }: { name: string; photoURL: string | null }) {
  const [failed, setFailed] = useState(false);
  if (photoURL && !failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={photoURL}
        alt=""
        width={64}
        height={64}
        className="h-16 w-16 rounded-full object-cover"
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <span
      className="flex h-16 w-16 items-center justify-center rounded-full text-lg font-semibold"
      style={{ background: '#14141C', color: '#E8E6F2', border: '1px solid #2A2A38' }}
      aria-hidden="true"
    >
      {getInitials(name)}
    </span>
  );
}
