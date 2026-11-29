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
    this.error,
  });
  final String name;
  final List<Map<String, dynamic>> rows;
  final SellerFilter filter;
  final void Function(SellerFilter) onFilter;
  final void Function(Map<String, dynamic>, bool) onOpen;
  final VoidCallback onRefresh, onLogout;
  final String? error;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final active = rows
        .where((r) => isSellerProduction('${r['status']}'))
        .length;
    final visible = sellerPriorityList(rows, filter, '');
    final featured = visible.isEmpty ? null : visible.first;
    final counts = [
      active,
      rows.where((r) => isSellerReady('${r['status']}')).length,
      rows.where(sellerNeedsAttention).length,
      rows.where((r) => isSellerClosed('${r['status']}')).length,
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
                            final width = (box.maxWidth - 18) / 4;
                            return Wrap(
                              spacing: 6,
                              runSpacing: 10,
                              children: [
                                for (var i = 0; i < 4; i++)
                                  SizedBox(
                                    width: width,
                                    child: Semantics(
                                      button: true,
                                      selected:
                                          filter ==
                                          [
                                            SellerFilter.production,
                                            SellerFilter.ready,
                                            SellerFilter.alerts,
                                            SellerFilter.closed,
                                          ][i],
                                      child: InkWell(
                                        borderRadius: BorderRadius.circular(15),
                                        onTap: () => onFilter(
                                          [
                                            SellerFilter.production,
                                            SellerFilter.ready,
                                            SellerFilter.alerts,
                                            SellerFilter.closed,
                                          ][i],
                                        ),
                                        child: Padding(
                                          padding: const EdgeInsets.symmetric(
                                            vertical: 7,
                                          ),
                                          child: Column(
                                            children: [
                                              GoldParcel(
                                                size: 58,
                                                kind: i,
                                                count: counts[i],
                                              ),
                                              const SizedBox(height: 7),
                                              Text(
                                                [
                                                  'Produção',
                                                  'Prontas',
                                                  'Atenção',
                                                  'Encerradas',
                                                ][i],
                                                textAlign: TextAlign.center,
                                                style: TextStyle(
                                                  color: c.ink,
                                                  fontSize: 11,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                              const SizedBox(height: 6),
                                              Container(
                                                width: 15,
                                                height: 3,
                                                decoration: BoxDecoration(
                                                  color:
                                                      filter ==
                                                          [
                                                            SellerFilter
                                                                .production,
                                                            SellerFilter.ready,
                                                            SellerFilter.alerts,
                                                            SellerFilter.closed,
                                                          ][i]
                                                      ? c.accent
                                                      : Colors.transparent,
                                                  borderRadius:
                                                      BorderRadius.circular(3),
                                                ),
                                              ),
                                            ],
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
                    child: Text(
                      filter == SellerFilter.ready
                          ? 'Prontas para retirar'
                          : filter == SellerFilter.alerts
                          ? 'Atenção aos prazos'
                          : filter == SellerFilter.closed
                          ? 'Serviços encerrados'
                          : 'Em acompanhamento',
                      style: const TextStyle(
                        fontSize: 17,
                        fontWeight: FontWeight.w700,
                      ),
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
                                          sellerStageOf('${featured['status']}')
                                              .label,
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
                                const SizedBox(height: 20),
                                _TrackingLine(status: '${featured['status']}'),
                                const SizedBox(height: 17),
                                Wrap(
                                  spacing: 20,
                                  runSpacing: 10,
                                  children: [
                                    _Meta(
                                      'Cliente',
                                      '${featured['client_name'] ?? 'Não informado'}',
                                    ),
                                    _Meta(
                                      'Prazo',
                                      formatWhen(featured['due_at']),
                                    ),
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
                        const Expanded(
                          child: Text(
                            'Seus serviços',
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
                                      kind: isSellerReady('${row['status']}')
                                          ? 1
                                          : 0,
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
                                            '${visibleOrderNumber(row)} · ${formatWhen(row['due_at'])}',
                                            style: TextStyle(
                                              fontSize: 10,
                                              color: c.muted,
                                            ),
                                            maxLines: 1,
                                            overflow: TextOverflow.ellipsis,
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
  const _TrackingLine({required this.status});
  final String status;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final step = sellerJourneyStep(status);
    return Column(
      children: [
        Row(
          children: [
            for (var i = 0; i < 4; i++) ...[
              Container(
                width: 8,
                height: 8,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: i <= step ? c.accent : c.hairline,
                ),
              ),
              if (i < 3)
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
            for (final s in ['Lentes', 'Montagem', 'Pronto', 'Entregue'])
              Text(s, style: TextStyle(fontSize: 8, color: c.muted)),
          ],
        ),
      ],
    );
  }
}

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
              'Previsão das lentes',
              row['lens_expected_at'] == null
                  ? 'Não informada'
                  : formatWhen(row['lens_expected_at']),
            ),
          ],
        ),
        const SizedBox(height: 23),
        _TrackingLine(status: '${row['status']}'),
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
                            sellerStageOf('${row['status']}').label,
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
    final src = count != null
        ? [
            const Rect.fromLTWH(65, 322, 103, 103),
            const Rect.fromLTWH(220, 322, 103, 103),
            const Rect.fromLTWH(380, 322, 103, 103),
            const Rect.fromLTWH(539, 322, 103, 103),
          ][kind.clamp(0, 3)]
        : kind == 0 || kind == 4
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
