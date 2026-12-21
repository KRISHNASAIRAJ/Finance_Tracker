/**
 * HoldConfirmHost + installHoldAlerts.
 *
 * One install-wide hook turns every existing destructive Alert into the same
 * hold-to-delete sheet: no per-screen edits, so all delete flows share one UI,
 * one animation and one safety rule. Non-destructive alerts stay native.
 */
import React, { useEffect, useState } from 'react';
import { Alert, Modal, Pressable, StyleSheet, Text, View, type AlertButton } from 'react-native';

import { mc, mr } from '../theme/meridian';
import HoldToDelete from './HoldToDelete';

interface HoldRequest {
  title: string;
  message?: string;
  buttons: AlertButton[];
  onDismiss?: () => void;
}

let listener: ((req: HoldRequest) => void) | null = null;
let installed = false;

/** Route destructive Alerts to the hold sheet. Call once, at app boot. */
export function installHoldAlerts(): void {
  if (installed) return;
  installed = true;
  const original = Alert.alert.bind(Alert);
  (Alert as unknown as { alert: typeof Alert.alert }).alert = (
    title,
    message,
    buttons,
    options,
  ) => {
    const destructive = buttons?.some((b) => b.style === 'destructive');
    if (!buttons || !destructive || !listener) {
      original(title, message, buttons, options);
      return;
    }
    listener({ title, message, buttons, onDismiss: options?.onDismiss });
  };
}

export function HoldConfirmHost() {
  const [request, setRequest] = useState<HoldRequest | null>(null);

  useEffect(() => {
    listener = setRequest;
    return () => {
      listener = null;
    };
  }, []);

  const run = (action?: () => void) => {
    setRequest(null);
    // Let the sheet close before a follow-up alert or navigation paints.
    setTimeout(() => action?.(), 140);
  };

  const dismiss = () => {
    const pending = request;
    setRequest(null);
    pending?.onDismiss?.();
  };

  return (
    <Modal
      visible={!!request}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={dismiss}
    >
      <Pressable style={styles.backdrop} onPress={dismiss}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.title}>{request?.title}</Text>
          {request?.message ? <Text style={styles.message}>{request.message}</Text> : null}
          <View style={styles.actions}>
            {request?.buttons.map((button, i) =>
              button.style === 'destructive' ? (
                <HoldToDelete
                  key={i}
                  label={`Hold to ${(button.text ?? 'delete').toLowerCase()}`}
                  onComplete={() => run(button.onPress)}
                />
              ) : (
                <Pressable key={i} style={styles.cancel} onPress={() => run(button.onPress)}>
                  <Text style={styles.cancelText}>{button.text ?? 'Cancel'}</Text>
                </Pressable>
              ),
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: mc.overlay,
    justifyContent: 'center',
    paddingHorizontal: 26,
  },
  sheet: {
    backgroundColor: mc.card,
    borderRadius: mr.card,
    borderWidth: 1,
    borderColor: mc.glassBorder,
    padding: 20,
    gap: 8,
  },
  title: { fontSize: 19, fontWeight: '600', color: mc.text },
  message: { fontSize: 13, lineHeight: 19, color: mc.textDim },
  actions: { gap: 8, marginTop: 14 },
  cancel: {
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: mc.raised,
    borderWidth: 1,
    borderColor: mc.line,
  },
  cancelText: { fontSize: 14, fontWeight: '600', color: mc.textDim },
});
