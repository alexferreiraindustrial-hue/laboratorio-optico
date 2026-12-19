import 'domain.dart';
import 'seller_stages.dart';

String sellerCurrentMessage(Map<String, dynamic> row) {
  if (sellerAtDoctor(row)) {
    return 'Pronto, mas foi para a conferência do médico. Assim que voltar liberado, fica na gaveta para retirar.';
  }
  if (sellerWaitingFrame(row)) {
    return 'A lente chegou e está na gaveta. Peça ao cliente para trazer a armação; assim que ela chegar, o óculos vai para a montagem.';
  }
  if (sellerOrderNeedsConfirmation(row)) {
    return 'Aguardando confirmação do pedido de lentes pelo laboratório.';
  }
  if (sellerInDrawer(row)) {
    return 'Pronto na sua gaveta para retirada pelo cliente.';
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
  String query, [
  SellerSub sub = SellerSub.all,
]) {
  final result = filterSellerOrders(rows, filter, query, sub);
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
/// Caminho do serviço para a barra de etapas. O passo "Médico" só aparece
/// quando a OS precisa de conferência médica.
({List<String> labels, int step}) sellerJourney(Map<String, dynamic> row) {
  final status = '${row['status']}';
  final medical = row['medical_review_required'] == true;
  if (!medical) {
    return (
      labels: const ['Lentes', 'Montagem', 'Pronto', 'Entregue'],
      step: sellerJourneyStep(status),
    );
  }
  final approved = row['medical_review_approved_at'] != null;
  final step = switch (status) {
    'aguardando_lentes' => 0,
    'aguardando_montagem' || 'em_montagem' || 'em_correcao' => 1,
    'em_conferencia' => 3,
    'pronto' => approved ? 3 : 2,
    'entregue' => 4,
    _ => -1,
  };
  return (
    labels: const ['Lentes', 'Montagem', 'Pronto', 'Médico', 'Entregue'],
    step: step,
  );
}

List<Map<String, dynamic>> sellerMessageList(Map<String, dynamic> row) => [
  for (final item in row['messages'] as List? ?? [])
    if (item is Map) Map<String, dynamic>.from(item),
];
String? sellerValue(dynamic value) =>
    value == null || '$value'.trim().isEmpty ? null : '$value'.trim();

/// Nome da etapa para a vendedora, considerando o médico.
String sellerStageLabel(Map<String, dynamic> row) => sellerAtDoctor(row)
    ? 'Pronto · no médico'
    : sellerWaitingFrame(row)
    ? 'Na gaveta · aguardando armação'
    : sellerInDrawer(row)
    ? 'Na sua gaveta · pronto'
    : sellerOrderNeedsConfirmation(row)
    ? 'Pedido a confirmar'
    : sellerStageOf('${row['status']}').label;
