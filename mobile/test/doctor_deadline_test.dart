import 'package:flutter_test/flutter_test.dart';
import 'package:oticahub_lab/pdv_logic.dart';
import 'package:oticahub_lab/production_summary.dart';

void main() {
  final now = DateTime.parse('2026-12-03T15:00:00Z');
  final atDoctor = {
    'status': 'em_conferencia',
    'due_at': '2026-12-01T15:00:00Z',
    'medical_review_required': true,
    'medical_review_approved_at': null,
  };

  test('OS no médico com prazo vencido não é atraso', () {
    final signal = productionSignal(atDoctor, now);
    expect(signal.rank, isNot(0));
    expect(signal.label, contains('Prazo excedido'));
  });

  test('OS no médico não entra no radar de atrasadas', () {
    final lanes = radarGroups([atDoctor], now);
    expect(lanes[RadarLane.atrasada], isEmpty);
  });

  test('sem médico, o mesmo prazo continua atrasado', () {
    final plain = {...atDoctor, 'medical_review_required': false};
    expect(productionSignal(plain, now).rank, 0);
  });
}
