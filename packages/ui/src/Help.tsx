/** Ayuda breve bajo una opción: qué hace y dónde se ve. El texto completo también queda como tooltip (ⓘ). */
export function Help({ text }: { text: string }) {
  return <small className="lp-help" title={text}><span className="lp-help-i" aria-hidden>ⓘ</span>{text}</small>;
}
