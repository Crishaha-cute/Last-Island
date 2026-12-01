import { onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import { useEffect } from 'react';
import { auth, googleAuthProvider } from '../lib/firebase.ts';
import { getApiUrl } from '../lib/serverUrl.ts';
import type { HatStyle } from '../shared/types.ts';
import { useGameStore } from '../stores/gameStore.ts';

export async function signInWithGoogleSurvivor() {
  const store = useGameStore.getState();
  if (!auth || !googleAuthProvider) {
    store.pushToast('Google Sign-In is not configured in this environment.', 'info');
    return;
  }
  store.setAuth({ loading: true });
  try {
    await signInWithPopup(auth, googleAuthProvider);
  } catch (err: unknown) {
    console.error('Google sign-in failed:', err);
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    const message =
      code === 'auth/unauthorized-domain'
        ? 'Domain not authorized in Firebase Console (Authentication → Settings → Authorized domains).'
        : 'Google Sign-In was cancelled or blocked by popup settings.';
    store.pushToast(message, 'error');
    store.setAuth({ loading: false });
  }
}

export async function signOutSurvivor() {
  if (!auth) return;
  try {
    await signOut(auth);
    useGameStore.getState().setAuth({
      uid: null,
      email: null,
      displayName: null,
      idToken: null,
      loading: false,
    });
    useGameStore.getState().setSavedWorlds([]);
    useGameStore.getState().pushToast('Signed out.', 'info');
  } catch (err) {
    console.error('Sign out error:', err);
  }
}

export async function persistProfileToServer() {
  const state = useGameStore.getState();
  if (!state.auth.idToken) return;
  try {
    await fetch(getApiUrl('/api/profile'), {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${state.auth.idToken}`,
      },
      body: JSON.stringify({
        displayName: state.character.name,
        outfitColor: state.character.outfitColor,
        hatStyle: state.character.hatStyle,
        preferences: state.settings,
      }),
    });
  } catch {
    // Non-blocking background sync
  }
}

export async function refreshSavedWorlds() {
  const token = useGameStore.getState().auth.idToken;
  if (!token) return;
  try {
    const res = await fetch(getApiUrl('/api/worlds'), {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) return;
    const data = await res.json();
    if (Array.isArray(data.worlds)) {
      useGameStore.getState().setSavedWorlds(data.worlds);
    }
  } catch {
    // Ignore transient network errors
  }
}

export function useAuthSync() {
  useEffect(() => {
    if (!auth) return;
    const unsub = onAuthStateChanged(auth, async (user) => {
      const store = useGameStore.getState();
      if (!user) {
        store.setAuth({
          uid: null,
          email: null,
          displayName: null,
          idToken: null,
          loading: false,
        });
        return;
      }

      try {
        const token = await user.getIdToken();
        store.setAuth({
          uid: user.uid,
          email: user.email,
          displayName: user.displayName,
          idToken: token,
          loading: false,
        });

        const res = await fetch(getApiUrl('/api/profile'), {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (res.ok) {
          const profile = await res.json();
          store.setCharacter({
            name: profile.displayName || user.displayName || 'Survivor',
            outfitColor: profile.outfitColor || '#d97706',
            hatStyle: (profile.hatStyle || 'bandana') as HatStyle,
          });
          if (profile.preferences && typeof profile.preferences === 'object') {
            store.setSettings(profile.preferences);
          }
        }
        await refreshSavedWorlds();
      } catch (err) {
        console.error('Failed syncing authenticated profile:', err);
        store.setAuth({ loading: false });
      }
    });

    return () => unsub();
  }, []);
}
