import { test } from 'node:test';
import assert from 'node:assert/strict';
import { normalizeZeissDetails, readZeissDesktopSummary, readZeissSummary } from '../src/zeiss-reader.mjs';

const headings = ['Segunda-feira', '1234567', 'OS 81000g', 'Pedido pronto para entrega', 'Entrega em: 04/12/2026'];

test('lê a versão desktop sem vincular cartões com ID incorreto', () => {
  const card = { supplierId: '1234567', lines: ['Pedido: 1234567', 'OS: 81000g', 'Entrada: 20/11/2026', 'Ver detalhes', 'Pedido pronto para entrega', 'Entrega até: 04/12/2026'] };
  assert.deepEqual(readZeissDesktopSummary([card], '81000G'), {
    supplier_id: '1234567', last_stage: 'Pedido pronto para entrega', expected_delivery_raw: '04/12/2026',
  });
  assert.throws(() => readZeissDesktopSummary([{ ...card, supplierId: '9999999' }], '81000G'));
  assert.throws(() => readZeissDesktopSummary([card, card], '81000G'));
});

test('retorna o ID ZEISS e a previsão para a referência alfanumérica exata', () => {
  assert.deepEqual(readZeissSummary(headings, '81000G'), {
    supplier_id: '1234567',
    last_stage: 'Pedido pronto para entrega',
    expected_delivery_raw: '04/12/2026',
  });
  assert.throws(() => readZeissSummary(headings, '81000'));
});

test('trata resultados duplicados ou incompletos como inconclusivos', () => {
  assert.throws(() => readZeissSummary([...headings, ...headings], '81000g'));
  assert.throws(() => readZeissSummary(headings.slice(0, -1), '81000g'));
});

test('confere a identidade do comprovante e conserva os sinais da receita', () => {
  const summary = { query_ref: '81000g', ...readZeissSummary(headings, '81000g') };
  const receipt = {
    orderText: 'Pedido 1234567',
    reference: '81000G',
    fields: { Produto: 'Lente teste', Tratamento: '—', Material: 'R$ 12', Preço: '99' },
    eyeRows: [['OD', '-1,25', '−0,50', '90°', '+2,00'], ['OE', '+0,50', '', '180°', '']],
  };
  const result = normalizeZeissDetails(receipt, summary);
  assert.deepEqual(result.details, { product: 'Lente teste' });
  assert.deepEqual(result.prescription.OD, { sphere: '-1,25', cylinder: '−0,50', axis: '90°', addition: '+2,00' });
  assert.throws(() => normalizeZeissDetails({ ...receipt, reference: '81000' }, summary));
  assert.throws(() => normalizeZeissDetails({ ...receipt, orderText: 'Pedido 1234568' }, summary));
});
