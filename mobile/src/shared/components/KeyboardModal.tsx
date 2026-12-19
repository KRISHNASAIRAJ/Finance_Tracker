/**
 * KeyboardModal — the app's Modal, with the content lifted above the keyboard.
 *
 * On Android a Modal is a separate dialog window, so the activity's
 * `adjustResize` does not shrink it and inputs near the bottom of a sheet end
 * up behind the keyboard. `KeyboardAvoidingView` with `behavior="padding"`
 * works on both platforms inside a modal (the same pattern the Assistant
 * screen already uses), so every sheet gets it for free.
 *
 * Drop-in replacement for `Modal` from react-native: all props pass through.
 */
import React from 'react';
import {
  KeyboardAvoidingView,
  Modal as ReactNativeModal,
  StyleSheet,
  type ModalProps,
} from 'react-native';

export function Modal({ children, ...props }: ModalProps) {
  return (
    <ReactNativeModal {...props}>
      <KeyboardAvoidingView style={styles.flex} behavior="padding">
        {children}
      </KeyboardAvoidingView>
    </ReactNativeModal>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
});
