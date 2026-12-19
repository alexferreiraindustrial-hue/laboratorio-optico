import 'dart:ui' as ui;

import 'package:flutter/services.dart';
import 'package:flutter/material.dart';

import 'domain.dart';
import 'seller_design.dart';
import 'seller_stages.dart';
import 'seller_tracking.dart';
import 'theme.dart';

class SellerReferenceHome extends StatelessWidget {
  const SellerReferenceHome({
    super.key,
    required this.name,
    required this.rows,
    required this.filter,
    required this.onFilter,
    required this.onOpen,
    required this.onRefresh,
    required this.onLogout,
    this.sub = SellerSub.all,
    this.onSub,
    this.error,
  });
  final String name;
  final List<Map<String, dynamic>> rows;
  final SellerFilter filter;
  final SellerSub sub;
  final void Function(SellerSub)? onSub;
  final void Function(SellerFilter) onFilter;
  final void Function(Map<String, dynamic>, bool) onOpen;
  final VoidCallback onRefresh, onLogout;
  final String? error;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final active = rows.where(sellerInProduction).length;
    final visible = sellerPriorityList(rows, filter, '', sub);
    final featured = visible.isEmpty ? null : visible.first;
    final counts = [
      for (final f in _tabs) filterSellerOrders(rows, f, '').length,
    ];
    return CustomScrollView(
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverToBoxAdapter(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 720),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Container(
                    padding: const EdgeInsets.fromLTRB(22, 18, 22, 20),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: Theme.of(context).brightness == Brightness.dark
                            ? [const Color(0xFF5A4921), c.canvas]
                            : [
                                const Color(0xFFCFB55F),
                                const Color(0xFFDDC77E),
                                const Color(0xFFCEB35C),
                                const Color(0xFFF0E4C3),
                              ],
                      ),
                    ),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          children: [
                            CircleAvatar(
                              radius: 19,
                              backgroundColor: c.glow,
                              child: Text(
                                name.trim().isEmpty
                                    ? 'LG'
                                    : name.trim().substring(0, 1).toUpperCase(),
                                style: TextStyle(
                                  color: c.accent,
                                  fontWeight: FontWeight.w800,
                                ),
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Text(
                                'Olá, ${name.split(' ').first}',
                                style: const TextStyle(
                                  fontSize: 15,
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                            ),
                            IconButton(
                              tooltip: 'Atualizar serviços',
                              onPressed: onRefresh,
                              icon: const Icon(Icons.refresh_rounded, size: 20),
                            ),
                            IconButton(
                              tooltip: 'Sair da conta',
                              onPressed: onLogout,
                              icon: const Icon(Icons.logout_rounded, size: 19),
                            ),
                          ],
                        ),
                        const SizedBox(height: 26),
                        Text(
                          'Seus serviços no Lab Gold',
                          style: TextStyle(color: c.muted, fontSize: 12),
                        ),
                        const SizedBox(height: 5),
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.end,
                          children: [
                            Text(
                              '$active',
                              style: const TextStyle(
                                fontSize: 38,
                                fontWeight: FontWeight.w800,
                                height: 1,
                                letterSpacing: -1.5,
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Padding(
                                padding: const EdgeInsets.only(bottom: 4),
                                child: Text(
                                  'em andamento',
                                  style: TextStyle(
                                    color: c.muted,
                                    fontSize: 12,
                                  ),
                                ),
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 25),
                        LayoutBuilder(
                          builder: (context, box) {
                            final width = (box.maxWidth - 16) / 5;
                            return Row(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                for (var i = 0; i < _tabs.length; i++)
                                  SizedBox(
                                    width: width + (i < 4 ? 4 : 0),
                                    child: Padding(
                                      padding: EdgeInsets.only(
                                        right: i < 4 ? 4 : 0,
                                      ),
                                      child: Semantics(
                                        button: true,
                                        selected: filter == _tabs[i],
                                        label:
                                            '${_tabLabels[i]}: ${counts[i]} serviços',
                                        child: InkWell(
                                          borderRadius: BorderRadius.circular(
                                            15,
                                          ),
                                          onTap: () => onFilter(_tabs[i]),
                                          child: Padding(
                                            padding: const EdgeInsets.symmetric(
                                              vertical: 7,
                                            ),
                                            child: Column(
                                              children: [
                                                GoldParcel(
                                                  size: width.clamp(40, 58),
                                                  kind: _tabKinds[i],
                                                  count: counts[i],
                                                ),
                                                const SizedBox(height: 7),
                                                Text(
                                                  _tabLabels[i],
                                                  textAlign: TextAlign.center,
                                                  maxLines: 1,
                                                  overflow: TextOverflow.fade,
                                                  softWrap: false,
                                                  style: TextStyle(
                                                    color: c.ink,
                                                    fontSize: 10.5,
                                                    fontWeight: FontWeight.w600,
                                                  ),
                                                ),
                                                const SizedBox(height: 6),
                                                Container(
                                                  width: 15,
                                                  height: 3,
                                                  decoration: BoxDecoration(
                                                    color: filter == _tabs[i]
                                                        ? c.accent
                                                        : Colors.transparent,
                                                    borderRadius:
                                                        BorderRadius.circular(
                                                          3,
                                                        ),
                                                  ),
                                                ),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ),
                              ],
                            );
                          },
                        ),
                      ],
                    ),
                  ),
                  if (error != null)
                    Padding(
                      padding: const EdgeInsets.all(22),
                      child: Text(error!, style: TextStyle(color: c.danger)),
                    ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 0, 22, 12),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          _tabTitle(filter),
                          style: const TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          _tabHint(filter),
                          style: TextStyle(fontSize: 11.5, color: c.muted),
                        ),
                        if (_subs(filter).isNotEmpty) ...[
                          const SizedBox(height: 10),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                for (final item in _subs(filter))
                                  Padding(
                                    padding: const EdgeInsets.only(right: 7),
                                    child: ChoiceChip(
                                      label: Text(
                                        '${item.$2} · ${filterSellerOrders(rows, filter, '', item.$1).length}',
                                      ),
                                      labelStyle: TextStyle(
                                        color: c.ink,
                                        fontSize: 12,
                                      ),
                                      selected: sub == item.$1,
                                      selectedColor: c.glow,
                                      side: BorderSide(
                                        color: sub == item.$1
                                            ? c.accent
                                            : c.hairline,
                                      ),
                                      showCheckmark: false,
                                      onSelected: (_) => onSub?.call(item.$1),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  if (featured != null)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 22),
                      child: SellerSurface(
                        padding: EdgeInsets.zero,
                        child: InkWell(
                          borderRadius: BorderRadius.circular(22),
                          onTap: () => onOpen(featured, false),
                          child: Padding(
                            padding: const EdgeInsets.all(17),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    const GoldParcel(size: 38),
                                    const SizedBox(width: 10),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            'Ordem de serviço',
                                            style: TextStyle(
                                              fontSize: 10,
                                              color: c.muted,
                                            ),
                                          ),
                                          const SizedBox(height: 3),
                                          Text(
                                            visibleOrderNumber(featured),
                                            style: const TextStyle(
                                              fontSize: 16,
                                              fontWeight: FontWeight.w800,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                    Flexible(
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                          horizontal: 9,
                                          vertical: 5,
                                        ),
                                        decoration: BoxDecoration(
                                          color: c.glow,
                                          borderRadius: BorderRadius.circular(
                                            30,
                                          ),
                                        ),
                                        child: Text(
                                          sellerStageLabel(featured),
                                          style: TextStyle(
                                            color: c.accent,
                                            fontSize: 9,
                                            fontWeight: FontWeight.w700,
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                                if (sellerNeedsFrame(featured)) ...[
                                  const SizedBox(height: 10),
                                  SellerFrameTag(row: featured),
                                ],
                                const SizedBox(height: 20),
                                _TrackingLine(row: featured),
                                const SizedBox(height: 17),
                                Wrap(
                                  spacing: 20,
                                  runSpacing: 10,
                                  children: [
                                    _Meta(
                                      'Cliente',
                                      '${featured['client_name'] ?? 'Não informado'}',
                                    ),
                                    for (final f in sellerFrontFacts(featured))
                                      _Meta(f.$1, f.$2),
                                  ],
                                ),
                              ],
                            ),
                          ),
                        ),
                      ),
                    ),
                  Padding(
                    padding: const EdgeInsets.fromLTRB(22, 22, 22, 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Text(
                            visible.length > 1 ? 'Seus serviços' : 'Serviço',
                            style: TextStyle(
                              fontSize: 17,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ),
                        Text(
                          '${visible.length}',
                          style: TextStyle(color: c.muted, fontSize: 12),
                        ),
                      ],
                    ),
                  ),
                  for (final row in visible)
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 22),
                      child: Container(
                        margin: const EdgeInsets.only(bottom: 3),
                        padding: const EdgeInsets.symmetric(horizontal: 6),
                        decoration: BoxDecoration(
                          color: c.paper,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Column(
                          children: [
                            InkWell(
                              onTap: () => onOpen(row, false),
                              borderRadius: BorderRadius.circular(12),
                              child: Padding(
                                padding: const EdgeInsets.symmetric(
                                  vertical: 13,
                                ),
                                child: Row(
                                  children: [
                                    GoldParcel(
                                      size: 38,
                                      kind: sellerReadyTab(row) ? 1 : 0,
                                    ),
                                    const SizedBox(width: 12),
                                    Expanded(
                                      child: Column(
                                        crossAxisAlignment:
                                            CrossAxisAlignment.start,
                                        children: [
                                          Text(
                                            '${row['client_name'] ?? 'Cliente não informado'}',
                                            style: const TextStyle(
                                              fontSize: 13,
                                              fontWeight: FontWeight.w700,
                                            ),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                          const SizedBox(height: 5),
                                          Text(
                                            'OS ${visibleOrderNumber(row)}',
                                            style: TextStyle(
                                              fontSize: 10,
                                              color: c.muted,
                                            ),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
                                          ),
                                          const SizedBox(height: 6),
                                          const SizedBox(height: 4),
                                          SellerFrontFacts(row: row, size: 10.5),
                                          const SizedBox(height: 4),
                                          SellerStatusPill(row: row),
                                          if (sellerNeedsFrame(row)) ...[
                                            const SizedBox(height: 5),
                                            SellerFrameTag(row: row, compact: true),
                                          ],
                                          if (sellerValueOf(
                                                    row['followup_note'],
                                                  ) !=
                                                  null &&
                                              (filter ==
                                                      SellerFilter.followup ||
                                                  filter ==
                                                      SellerFilter.alerts))
                                            Padding(
                                              padding: const EdgeInsets.only(
                                                top: 5,
                                              ),
                                              child: Text(
                                                '${row['followup_note']}',
                                                style: TextStyle(
                                                  fontSize: 11,
                                                  color: c.muted,
                                                  height: 1.35,
                                                ),
                                                maxLines: 2,
                                                overflow: TextOverflow.ellipsis,
                                              ),
                                            ),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Icon(
                                      Icons.chevron_right_rounded,
                                      color: c.muted,
                                      size: 18,
                                    ),
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  if (visible.isEmpty)
                    const Padding(
                      padding: EdgeInsets.all(28),
                      child: Text(
                        'Nenhum serviço neste filtro.',
                        textAlign: TextAlign.center,
                      ),
                    ),
                  const SizedBox(height: 110),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _Meta extends StatelessWidget {
  const _Meta(this.label, this.value);
  final String label, value;
  @override
  Widget build(BuildContext context) => ConstrainedBox(
    constraints: const BoxConstraints(maxWidth: 280),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: TextStyle(fontSize: 10, color: AppColors.of(context).muted),
        ),
        const SizedBox(height: 5),
        Text(
          value,
          style: const TextStyle(fontSize: 12, fontWeight: FontWeight.w600),
          softWrap: true,
        ),
      ],
    ),
  );
}

class _TrackingLine extends StatelessWidget {
  const _TrackingLine({required this.row});
  final Map<String, dynamic> row;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final journey = sellerJourney(row);
    final n = journey.labels.length;
    final step = journey.step;
    return Semantics(
      label: step < 0
          ? 'Serviço cancelado'
          : 'Etapa atual: ${journey.labels[step.clamp(0, n - 1)]}',
      child: Column(
        children: [
          Row(
            children: [
              for (var i = 0; i < n; i++) ...[
                Container(
                  width: i == step ? 11 : 8,
                  height: i == step ? 11 : 8,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: i <= step ? c.accent : c.hairline,
                    border: i == step
                        ? Border.all(color: c.glow, width: 2)
                        : null,
                  ),
                ),
                if (i < n - 1)
                  Expanded(
                    child: Container(
                      height: 2,
                      color: i < step ? c.accent : c.hairline,
                    ),
                  ),
              ],
            ],
          ),
          const SizedBox(height: 7),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              for (var i = 0; i < n; i++)
                Text(
                  journey.labels[i],
                  style: TextStyle(
                    fontSize: 9,
                    color: i == step ? c.ink : c.muted,
                    fontWeight: i == step ? FontWeight.w700 : FontWeight.w400,
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

/// Frente do cartão: prazo do cliente, previsão do laboratório e pedido.
class SellerFrontFacts extends StatelessWidget {
  const SellerFrontFacts({super.key, required this.row, this.size = 11});
  final Map<String, dynamic> row;
  final double size;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final facts = sellerFrontFacts(row);
    return Wrap(
      spacing: 12,
      runSpacing: 4,
      children: [
        for (final f in facts)
          Text.rich(
            TextSpan(children: [
              TextSpan(text: '${f.$1} ', style: TextStyle(color: c.muted, fontSize: size - 1)),
              TextSpan(text: f.$2, style: TextStyle(color: c.ink, fontSize: size, fontWeight: FontWeight.w700)),
            ]),
          ),
      ],
    );
  }
}

/// Etiqueta forte "Trazer armação" para os serviços VTA.
class SellerFrameTag extends StatelessWidget {
  const SellerFrameTag({super.key, required this.row, this.compact = false});
  final Map<String, dynamic> row;
  final bool compact;
  @override
  Widget build(BuildContext context) {
    if (!sellerNeedsFrame(row)) return const SizedBox.shrink();
    final arrived = sellerWaitingFrame(row);
    final text = arrived ? 'Lente chegou · trazer armação' : 'Cliente vai trazer a armação';
    return Semantics(
      label: text,
      child: Container(
        padding: EdgeInsets.symmetric(horizontal: compact ? 8 : 10, vertical: compact ? 3 : 5),
        decoration: BoxDecoration(
          color: const Color(0xFFB7791F),
          borderRadius: BorderRadius.circular(20),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.assignment_return_outlined, size: compact ? 11 : 13, color: Colors.white),
            const SizedBox(width: 4),
            Flexible(
              child: Text(
                text,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(color: Colors.white, fontSize: compact ? 9.5 : 11, fontWeight: FontWeight.w800),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Selo curto do cartão: acompanhamento, médico, gaveta ou etapa.
class SellerStatusPill extends StatelessWidget {
  const SellerStatusPill({super.key, required this.row});
  final Map<String, dynamic> row;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final assistance = sellerIsAssistance(row);
    final follow = sellerFollowupLabel(row);
    final (text, color, icon) = sellerAtDoctor(row)
        ? ('No médico', c.accent, Icons.medical_services_outlined)
        : sellerWaitingFrame(row)
        ? ('Na gaveta · aguardando armação', c.accent, Icons.inventory_2_outlined)
        : sellerInDrawer(row)
        ? ('Na gaveta · pronta', c.ok, Icons.inventory_2_outlined)
        : (sellerStageLabel(row), c.muted, Icons.schedule_rounded);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        if (assistance)
          Chip(
            avatar: Icon(Icons.build_outlined, color: c.accent, size: 14),
            label: Text('Assistência · ${assistanceKindLabel[sellerValueOf(row['assistance_kind'])] ?? 'Garantia'}'),
          ),
        if (follow != null && (!assistance || row['followup_reason'] != null))
          Text(follow, style: TextStyle(color: c.danger, fontWeight: FontWeight.w700)),
        Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Icon(icon, size: 12, color: color),
        const SizedBox(width: 4),
        Flexible(
          child: Text(
            text,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: color,
            ),
          ),
        ),
      ],
        ),
      ],
    );
  }
}

const _tabs = [
  SellerFilter.production,
  SellerFilter.ready,
  SellerFilter.alerts,
  SellerFilter.followup,
  SellerFilter.closed,
];
const _tabLabels = [
  'Produção',
  'Prontas',
  'Atenção',
  'Acompanh.',
  'Encerradas',
];
const _tabKinds = [0, 1, 2, 5, 3];

String _tabTitle(SellerFilter filter) => switch (filter) {
  SellerFilter.production => 'Em produção',
  SellerFilter.ready => 'Prontas',
  SellerFilter.alerts => 'Atenção aos prazos',
  SellerFilter.followup => 'Em acompanhamento',
  SellerFilter.closed => 'Encerradas',
  SellerFilter.all => 'Todos os serviços',
};

String _tabHint(SellerFilter filter) => switch (filter) {
  SellerFilter.production => 'Aguardando lentes ou na montagem do laboratório.',
  SellerFilter.ready => 'Na gaveta para retirar, lentes aguardando a armação do cliente, ou prontas que foram ao médico.',
  SellerFilter.alerts => 'Prazos curtos. O motivo do atraso aparece quando o laboratório registra.',
  SellerFilter.followup => 'Garantias e problemas que o laboratório está resolvendo.',
  SellerFilter.closed => 'O cliente já retirou.',
  SellerFilter.all => '',
};

List<(SellerSub, String)> _subs(SellerFilter filter) => switch (filter) {
  SellerFilter.production => const [
    (SellerSub.all, 'Todas'),
    (SellerSub.pendingOrder, 'Pedido a confirmar'),
    (SellerSub.lenses, 'Aguardando lentes'),
    (SellerSub.assembly, 'Na montagem'),
  ],
  SellerFilter.followup => const [
    (SellerSub.all, 'Todas'),
    (SellerSub.assistance, 'Assistências'),
  ],
  SellerFilter.ready => const [
    (SellerSub.all, 'Todas'),
    (SellerSub.drawer, 'Na gaveta'),
    (SellerSub.frame, 'Aguardando armação'),
    (SellerSub.doctor, 'No médico'),
  ],
  _ => const [],
};

class SellerTrackingHero extends StatelessWidget {
  const SellerTrackingHero({super.key, required this.row});
  final Map<String, dynamic> row;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final events = [
      for (final item in row['history'] as List? ?? [])
        if (item is Map) Map<String, dynamic>.from(item),
    ];
    final recent = events.reversed.take(3).toList().reversed.toList();
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Wrap(
          spacing: 26,
          runSpacing: 16,
          children: [
            _Meta('Prazo do cliente', formatWhen(row['due_at'])),
            _Meta(
              'Previsão do laboratório',
              row['lens_expected_at'] == null
                  ? 'Não informada'
                  : formatWhen(row['lens_expected_at']),
            ),
            if (sellerSupplierRef(row) != null)
              _Meta('Pedido no laboratório', sellerSupplierRef(row)!),
          ],
        ),
        const SizedBox(height: 23),
        _TrackingLine(row: row),
        const SizedBox(height: 24),
        Container(
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            color: c.accent,
            borderRadius: BorderRadius.circular(22),
          ),
          child: Stack(
            children: [
              Positioned(
                right: -24,
                bottom: -30,
                child: Transform.rotate(
                  angle: -.12,
                  child: const GoldParcel(size: 105),
                ),
              ),
              Padding(
                padding: const EdgeInsets.all(23),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Acompanhamento do serviço',
                      style: TextStyle(
                        color: Theme.of(context).colorScheme.onPrimary
                            .withValues(alpha: .85),
                        fontSize: 11,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                    const SizedBox(height: 22),
                    for (final e in recent)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 20),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Icon(
                              Icons.check_circle_rounded,
                              color: Theme.of(context).colorScheme.onPrimary,
                              size: 15,
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    statusLabel['${e['to_status']}'] ??
                                        'Atualização registrada',
                                    style: TextStyle(
                                      color: Theme.of(context)
                                          .colorScheme
                                          .onPrimary,
                                      fontSize: 12,
                                      fontWeight: FontWeight.w700,
                                    ),
                                  ),
                                  const SizedBox(height: 5),
                                  Text(
                                    formatWhen(e['created_at']),
                                    style: TextStyle(
                                      color: Theme.of(context)
                                          .colorScheme
                                          .onPrimary
                                          .withValues(alpha: .85),
                                      fontSize: 10,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Icon(
                          Icons.radio_button_checked_rounded,
                          color: Theme.of(context).colorScheme.onPrimary,
                          size: 17,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text(
                            sellerStageLabel(row),
                            style: TextStyle(
                              color: Theme.of(context).colorScheme.onPrimary,
                              fontSize: 16,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Padding(
                      padding: const EdgeInsets.only(left: 27, right: 82),
                      child: Text(
                        sellerCurrentMessage(row),
                        style: TextStyle(
                          color: Theme.of(context).colorScheme.onPrimary,
                          fontSize: 12,
                          height: 1.5,
                        ),
                      ),
                    ),
                    const SizedBox(height: 35),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

// Reuses the user's own supplied artwork unchanged. The app renders only the
// selected medallion region. Counts are painted dynamically over the sample badge.
class GoldParcel extends StatelessWidget {
  const GoldParcel({super.key, this.size = 44, this.kind = 4, this.count});
  final double size;
  final int kind;
  final int? count;
  static Future<ui.Image>? _image;
  static ui.Image? _cachedImage;
  static Future<ui.Image> _load() => _image ??= () async {
    final bytes = await rootBundle.load('assets/seller_medallions_source.png');
    final codec = await ui.instantiateImageCodec(bytes.buffer.asUint8List());
    final frame = await codec.getNextFrame();
    codec.dispose();
    _cachedImage = frame.image;
    return frame.image;
  }();
  static Future<void> prepare() async {
    await _load();
  }

  @override
  Widget build(BuildContext context) => SizedBox(
    width: size,
    height: size,
    child: _cachedImage != null
        ? CustomPaint(painter: _MedallionPainter(_cachedImage!, kind, count))
        : FutureBuilder<ui.Image>(
            future: _load(),
            builder: (context, snapshot) => snapshot.hasData
                ? CustomPaint(
                    painter: _MedallionPainter(snapshot.data!, kind, count),
                  )
                : Icon(
                    Icons.remove_red_eye_outlined,
                    size: size * .65,
                    color: const Color(0xFF8F7035),
                  ),
          ),
  );
}

class _MedallionPainter extends CustomPainter {
  const _MedallionPainter(this.image, this.kind, this.count);
  final ui.Image image;
  final int kind;
  final int? count;
  @override
  void paint(Canvas canvas, Size size) {
    final src = count != null && kind == 5
        ? const Rect.fromLTWH(34, 1019, 80, 82)
        : count != null
        ? [
            const Rect.fromLTWH(65, 322, 103, 103),
            const Rect.fromLTWH(220, 322, 103, 103),
            const Rect.fromLTWH(380, 322, 103, 103),
            const Rect.fromLTWH(539, 322, 103, 103),
          ][kind.clamp(0, 3)]
        : kind == 0 || kind == 4 || kind == 5
        ? const Rect.fromLTWH(34, 1019, 80, 82)
        : const Rect.fromLTWH(34, 1134, 80, 82);
    final rect = Offset.zero & size;
    canvas.drawShadow(
      Path()..addOval(rect.deflate(2)),
      const Color(0xFF584418),
      5,
      false,
    );
    canvas.save();
    canvas.clipPath(Path()..addOval(rect));
    canvas.drawImageRect(
      image,
      src,
      rect,
      Paint()..filterQuality = FilterQuality.high,
    );
    canvas.restore();
    if (count != null) {
      final center = Offset(size.width * .86, size.height * .19);
      final radius = size.width * .18;
      canvas.drawCircle(center, radius, Paint()..color = Colors.white);
      canvas.drawCircle(
        center,
        radius,
        Paint()
          ..color = const Color(0xFFE5DDC8)
          ..style = PaintingStyle.stroke
          ..strokeWidth = .8,
      );
      final text = TextPainter(
        text: TextSpan(
          text: '$count',
          style: TextStyle(
            fontFamily: 'PlusJakartaSans',
            fontSize: size.width * .22,
            fontWeight: FontWeight.w700,
            color: const Color(0xFF74633B),
          ),
        ),
        textDirection: TextDirection.ltr,
      )..layout();
      text.paint(canvas, center - Offset(text.width / 2, text.height / 2));
    }
  }

  @override
  bool shouldRepaint(covariant _MedallionPainter old) =>
      old.kind != kind || old.count != count || old.image != image;
}
