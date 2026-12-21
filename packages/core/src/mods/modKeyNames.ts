// Nombre legible de una tecla de mod de options.txt cuando ningún .jar trae su traducción. Puro (lo usa la interfaz).
export type GuessedKey = { key: string; label: string; mod: string };

/** «key_gui.xaero_enlarge_map» → mod «xaero», «Enlarge map»; «key_axiom.keybind.toggle_replace_mode» → «axiom», «Toggle replace mode». */
export function guessModKey(optionKey: string): GuessedKey {
  const id = optionKey.replace(/^key_/, '').replace(/^(key|gui)\./, '');
  const parts = id.split('.').filter(p => p && !/^(keybind|keybinds|key|keys|gui)$/.test(p));
  const mod = (parts.length > 1 ? parts[0] : /^([a-z0-9]+)_/i.exec(parts[0] ?? '')?.[1]) || 'mods';
  let name = parts.length > 1 ? parts.slice(1).join(' ') : (parts[0] ?? id).replace(new RegExp(`^${mod}_`, 'i'), '');
  name = name.replace(/[_.]+/g, ' ').trim() || id;
  return { key: optionKey, label: name.charAt(0).toUpperCase() + name.slice(1), mod };
}
