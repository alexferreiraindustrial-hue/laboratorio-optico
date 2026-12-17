/** Silêncio que marca o fim do bipe, em milissegundos. */
export const SCAN_PAUSE_MS = 180;

/**
 * O texto veio do leitor (e não do teclado)? O leitor manda os caracteres em rajada;
 * ninguém digita 5 ou mais caracteres com menos de 40 ms entre eles.
 */
export function looksScanned(length: number, firstAt: number, lastAt: number) {
  return length >= 5 && (lastAt - firstAt) / (length - 1) < 40;
}
