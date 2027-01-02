'use client';

import { useEffect, useState } from 'react';
import { useSupabaseSession } from '@/lib/use-supabase-session';
import { navigationForRole } from '@/src/lib/navigation';

/** One role lookup shared by header, footer, and tool navigation surfaces. */
export function useRoleNavigation() {
  const { client, session, checked } = useSupabaseSession();
  const [isAdmin, setIsAdmin] = useState(false);

  useEffect(() => {
    let active = true;
    if (!client || !session) {
      setIsAdmin(false);
      return () => { active = false; };
    }
    Promise.all([client.rpc('is_admin'), client.rpc('is_owner')])
      .then(([admin, owner]) => {
        if (active) setIsAdmin(admin.data === true || owner.data === true);
      })
      .catch(() => { if (active) setIsAdmin(false); });
    return () => { active = false; };
  }, [client, session]);

  return { items: navigationForRole(isAdmin), isAdmin, session, checked, client };
}
