import 'domain.dart';

String sellerCurrentMessage(Map<String, dynamic> row) {
  if (row['frame_state'] == 'vta' &&
      row['lens_arrived_at'] != null &&
      isSellerProduction('${row['status']}')) {
    return 'Lentes recebidas. Aguardando a armação do cliente para montar.';
  }
  return switch ('${row['status']}') {
    'aguardando_lentes' => 'Aguardando a chegada das lentes. Confira abaixo as informações do pedido, quando cadastradas.',
    'aguardando_montagem' => 'O serviço está na fila de montagem.',
    'em_montagem' => 'O serviço está na bancada de montagem.',
    'em_correcao' => 'O laboratório está tratando uma correção neste serviço.',
    'em_conferencia' =>
      'Em conferência médica. Aguarde a liberação do laboratório.',
    'pronto' => 'Serviço liberado pelo laboratório para retirada.',
    'entregue' => 'Serviço registrado como entregue.',
    'cancelado' => 'Serviço cancelado. O registro continua disponível.',
    _ => 'Acompanhe as atualizações e converse com o laboratório por aqui.',
  };
}

List<Map<String, dynamic>> sellerPriorityList(
  List<Map<String, dynamic>> rows,
  SellerFilter filter,
  String query,
) {
  final result = filterSellerOrders(rows, filter, query);
  result.sort((a, b) {
    int rank(Map<String, dynamic> row) => sellerNeedsAttention(row)
        ? 0
        : isSellerReady('${row['status']}')
        ? 1
        : isSellerClosed('${row['status']}')
        ? 3
        : 2;
    final priority = rank(a).compareTo(rank(b));
    if (priority != 0) return priority;
    final dateA = DateTime.tryParse('${a['due_at'] ?? ''}');
    final dateB = DateTime.tryParse('${b['due_at'] ?? ''}');
    if (dateA == null && dateB == null)
      return '${a['id']}'.compareTo('${b['id']}');
    if (dateA == null) return 1;
    if (dateB == null) return -1;
    return dateA.compareTo(dateB);
  });
  return result;
}

int sellerJourneyStep(String status) => switch (status) {
  'aguardando_lentes' => 0,
  'aguardando_montagem' ||
  'em_montagem' ||
  'em_correcao' ||
  'em_conferencia' => 1,
  'pronto' => 2,
  'entregue' => 3,
  _ => -1,
};
List<Map<String, dynamic>> sellerMessageList(Map<String, dynamic> row) => [
  for (final item in row['messages'] as List? ?? [])
    if (item is Map) Map<String, dynamic>.from(item),
];
String? sellerValue(dynamic value) =>
    value == null || '$value'.trim().isEmpty ? null : '$value'.trim();
