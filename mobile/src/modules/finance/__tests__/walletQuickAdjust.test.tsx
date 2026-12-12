/**
 * WalletBalanceEditor quick +/- adjust — regression tests.
 *
 * The bank balance editor has a quick-amount +/- row; the wallet editor
 * did not ("no + - symbols for those"). Tapping + / − now bumps the field
 * value by the quick amount (floored at 0), clears the quick field, and
 * Save persists through the store action.
 */
import React from 'react';
import { TextInput } from 'react-native';
import TestRenderer, { act } from 'react-test-renderer';
import WalletBalanceEditor from '../components/WalletBalanceEditor';

function renderEditor(onSave: jest.Mock) {
  let renderer: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(
      <WalletBalanceEditor visible name="Amazon Pay" amount={50000} onSave={onSave} onClose={() => {}} />,
    );
  });
  return renderer!;
}

const flush = async () => {
  await act(async () => {
    await Promise.resolve();
  });
};

function pressByLabel(root: TestRenderer.ReactTestRenderer, label: string) {
  const node = root.root.findAll((n: any) => n.props?.accessibilityLabel === label)[0];
  if (!node) throw new Error(`no pressable with label ${label}`);
  act(() => node.props.onPress());
}

function pressSave(root: TestRenderer.ReactTestRenderer) {
  // The Save TouchableOpacity has no accessibilityLabel — find the text
  // node, then climb to the nearest ancestor carrying onPress.
  const textNode = root.root.findAll(
    (n: any) => n.children?.length === 1 && n.children[0] === 'Save',
  )[0];
  if (!textNode) throw new Error('no Save text');
  let node: any = textNode;
  while (node && typeof node.props?.onPress !== 'function') node = node.parent;
  if (!node) throw new Error('Save text has no pressable ancestor');
  act(() => node.props.onPress());
}

describe('WalletBalanceEditor quick +/-', () => {
  it('shows + and − buttons and applies them to the balance field', async () => {
    const onSave = jest.fn();
    const root = renderEditor(onSave);
    await flush();

    const inputs = root.root.findAllByType(TextInput);
    // [balance, quick amount]
    expect(inputs).toHaveLength(2);
    expect(inputs[0].props.value).toBe('500');

    act(() => inputs[1].props.onChangeText('250'));
    expect(root.root.findAllByType(TextInput)[1].props.value).toBe('250');

    // "+" bumps 500 → 750 and clears the quick field.
    pressByLabel(root, 'Add quick amount');
    const after = root.root.findAllByType(TextInput);
    expect(after[0].props.value).toBe('750');
    expect(after[1].props.value).toBe('');

    // "−" subtracts, floored at 0.
    act(() => after[1].props.onChangeText('1000'));
    pressByLabel(root, 'Subtract quick amount');
    expect(root.root.findAllByType(TextInput)[0].props.value).toBe('0');

    // Save persists the adjusted balance in paise.
    pressSave(root);
    expect(onSave).toHaveBeenCalledWith(0);
  });

  it('ignores a quick amount of 0 / blank', async () => {
    const onSave = jest.fn();
    const root = renderEditor(onSave);
    await flush();

    const inputs = root.root.findAllByType(TextInput);
    act(() => inputs[1].props.onChangeText(''));
    pressByLabel(root, 'Add quick amount');
    expect(root.root.findAllByType(TextInput)[0].props.value).toBe('500');
  });
});
