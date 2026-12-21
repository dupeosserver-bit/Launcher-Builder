// Traduce KeyboardEvent.code / MouseEvent.button a los nombres que Minecraft guarda en options.txt.
// Sin dependencias de Node: lo usa también el renderer del launcher.

const SPECIAL: Record<string, string> = {
  Space: 'space', Enter: 'enter', Tab: 'tab', Backspace: 'backspace', CapsLock: 'caps.lock',
  ShiftLeft: 'left.shift', ShiftRight: 'right.shift', ControlLeft: 'left.control', ControlRight: 'right.control',
  AltLeft: 'left.alt', AltRight: 'right.alt', MetaLeft: 'left.win', MetaRight: 'right.win',
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Insert: 'insert', Delete: 'delete', Home: 'home', End: 'end', PageUp: 'page.up', PageDown: 'page.down',
  Minus: 'minus', Equal: 'equal', BracketLeft: 'left.bracket', BracketRight: 'right.bracket', Backslash: 'backslash',
  Semicolon: 'semicolon', Quote: 'apostrophe', Backquote: 'grave.accent', Comma: 'comma', Period: 'period', Slash: 'slash',
  NumpadAdd: 'keypad.add', NumpadSubtract: 'keypad.subtract', NumpadMultiply: 'keypad.multiply',
  NumpadDivide: 'keypad.divide', NumpadDecimal: 'keypad.decimal', NumpadEnter: 'keypad.enter',
};

export function keyNameFromCode(code: string): string {
  let name: string | undefined = SPECIAL[code];
  if (!name && /^Key[A-Z]$/.test(code)) name = code.slice(3).toLowerCase();
  else if (!name && /^Digit\d$/.test(code)) name = code.slice(5);
  else if (!name && /^Numpad\d$/.test(code)) name = `keypad.${code.slice(6)}`;
  else if (!name && /^F\d{1,2}$/.test(code)) name = code.toLowerCase();
  return `key.keyboard.${name ?? 'unknown'}`;
}

export function keyNameFromMouse(button: number): string {
  return ['key.mouse.left', 'key.mouse.middle', 'key.mouse.right'][button] ?? `key.mouse.${button + 1}`;
}

export const KEY_VALUE = /^key\.(keyboard|mouse)\.[a-z0-9.]+$/;
