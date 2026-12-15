import { Alert, Platform } from 'react-native';

/** Cross-platform confirm dialog. Resolves true when the user confirms. */
export function confirmAsync(
  title: string,
  message: string,
  confirmLabel = 'OK',
  destructive = false,
  cancelLabel = 'Cancel'
): Promise<boolean> {
  if (Platform.OS === 'web') {
    return Promise.resolve(
      typeof window !== 'undefined'
        ? window.confirm(`${title}\n\n${message}\n\nPress OK for "${confirmLabel}", or Cancel for "${cancelLabel}".`)
        : false
    );
  }
  return new Promise((resolve) => {
    Alert.alert(title, message, [
      { text: cancelLabel, style: 'cancel', onPress: () => resolve(false) },
      { text: confirmLabel, style: destructive ? 'destructive' : 'default', onPress: () => resolve(true) },
    ]);
  });
}

export function showMessage(title: string, message: string): void {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined') window.alert(`${title}\n\n${message}`);
    return;
  }
  Alert.alert(title, message);
}
