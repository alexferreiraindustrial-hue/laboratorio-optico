/** Números de OS digitados, colados ou bipados: separados por espaço, vírgula, ponto e vírgula ou linha. */
export function parseLabelNumbers(text: string) {
  return [...new Set(text.split(/[\s,;]+/).map((item) => item.trim()).filter((item) => /^[\p{L}\p{N}._/-]{1,80}$/u.test(item)))].slice(0, 200);
}
