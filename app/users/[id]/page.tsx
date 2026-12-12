'use client';

import { useEffect, useState } from 'react';
import { getUser } from '@/lib/services/users';
import { LISTENER_NAME } from '@/lib/notifications/copy';

export default function UserProfilePage({ params }: { params: { id: string } }) {
  const [name, setName] = useState(LISTENER_NAME);

  useEffect(() => {
    let cancelled = false;
    getUser(params.id)
      .then((user) => {
        if (cancelled || !user) return;
        const display = user.displayName?.trim();
        if (display) setName(display);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [params.id]);

  return (
    <main className="mx-auto max-w-lg px-4 py-12">
      <h1 className="text-2xl font-semibold text-foreground">{name}</h1>
    </main>
  );
}
