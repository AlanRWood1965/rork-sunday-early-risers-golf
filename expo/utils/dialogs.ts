import { Alert, Platform } from 'react-native';

/** Cross-platform confirm dialog. Resolves true when the user confirms. */
export function confirmAsync(title: string, message: string, confirmLabel = 'OK', destructive = false): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(typeof window !== 'undefined' ? window.confirm(`${title}\n\n${message}`) : false);
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}

/** Saved confirmation offering an immediate "Edit this round" action. */
export function showSavedConfirmation(title: string, message: string, onEditThisRound: () => void): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') {
      const edit = window.confirm(`${title}\n\n${message}\n\nPress OK to edit this round, or Cancel to stay on the leaderboard.`);
      if (edit) onEditThisRound();
    }
    return;
  }
  Alert.alert(title, message, [
    { text: 'OK', style: 'cancel' },
    { text: 'Edit this round', onPress: onEditThisRound },
  ]);
}

export function showMessage(title: string, message: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}
