import createContextHook from '@nkzw/create-context-hook';
import type { Session } from '@supabase/supabase-js';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { isAdmin as rpcIsAdmin, isMember as rpcIsMember } from '@/services/eclectic';

export type EclecticAuthStatus = 'loading' | 'signedOut' | 'checking' | 'member' | 'error';

export const NOT_MEMBER_MESSAGE = "This email isn't on the Eclectic list. Ask Alan to add you.";

export const [EclecticAuthProvider, useEclecticAuth] = createContextHook(() => {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);
  const [status, setStatus] = useState<EclecticAuthStatus>('loading');
  const [admin, setAdmin] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [checkNonce, setCheckNonce] = useState(0);

  useEffect(() => {
    let mounted = true;
    supabase.auth
      .getSession()
      .then(({ data }) => {
        if (!mounted) return;
        setSession(data.session);
        setSessionLoaded(true);
      })
      .catch(() => {
        if (mounted) setSessionLoaded(true);
      });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSessionLoaded(true);
    });
    return () => {
      mounted = false;
      sub.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id ?? null;

  useEffect(() => {
    if (!sessionLoaded) return;
    if (!userId) {
      setStatus('signedOut');
      setAdmin(false);
      return;
    }
    let cancelled = false;
    setStatus('checking');
    (async () => {
      try {
        const member = await rpcIsMember();
        if (cancelled) return;
        if (!member) {
          if (__DEV__) console.log('eclectic_auth not_member');
          setNotice(NOT_MEMBER_MESSAGE);
          await supabase.auth.signOut();
          return;
        }
        const adm = await rpcIsAdmin().catch(() => false);
        if (cancelled) return;
        setAdmin(!!adm);
        setNotice(null);
        setStatus('member');
      } catch (e) {
        if (cancelled) return;
        setNotice(e instanceof Error ? e.message : String(e));
        setStatus('error');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sessionLoaded, userId, checkNonce]);

  const retry = useCallback(() => setCheckNonce((n) => n + 1), []);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut().catch(() => {});
    queryClient.removeQueries({ queryKey: ['eclectic'], predicate: (q) => q.queryKey[1] !== 'config' });
  }, [queryClient]);

  return useMemo(
    () => ({
      status,
      session,
      userId,
      email: session?.user.email ?? null,
      isAdmin: admin,
      notice,
      clearNotice: () => setNotice(null),
      retry,
      signOut,
    }),
    [status, session, userId, admin, notice, retry, signOut]
  );
});
