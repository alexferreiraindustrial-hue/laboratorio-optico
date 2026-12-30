import 'dart:async';

import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../domain.dart';
import '../lab_api.dart';
import '../session.dart';
import '../seller_design.dart';
import '../seller_reference.dart';
import '../seller_stages.dart';
import '../seller_tracking.dart';
import '../theme.dart';
import '../widgets.dart';

class PortalHomeScreen extends StatefulWidget {
  const PortalHomeScreen({super.key, required this.session});
  final Session session;
  @override
  State<PortalHomeScreen> createState() => _PortalHomeScreenState();
}

class _PortalHomeScreenState extends State<PortalHomeScreen>
    with WidgetsBindingObserver {
  final api = LabApi();
  List<Map<String, dynamic>> rows = [];
  bool loading = true, busy = false;
  String? error;
  DateTime? updated;
  int nav = 0;
  Timer? timer;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    load();
    timer = Timer.periodic(const Duration(minutes: 1), (_) {
      if (WidgetsBinding.instance.lifecycleState == AppLifecycleState.resumed)
        load();
    });
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) load();
  }

  @override
  void dispose() {
    timer?.cancel();
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  Future<void> load() async {
    if (busy) return;
    busy = true;
    try {
      final next = await api.portalOrders(
        widget.session.portalToken!,
        widget.session.deviceHash,
      );
      if (mounted)
        setState(() {
          rows = next;
          loading = false;
          error = null;
          updated = DateTime.now();
        });
    } catch (e) {
      if (mounted)
        setState(() {
          error = friendlyError(e);
          loading = false;
        });
    } finally {
      busy = false;
    }
  }

  @override
  Widget build(BuildContext context) => Theme(
    data: SellerDesign.theme(Theme.of(context)),
    child: Builder(
      builder: (context) => Scaffold(
        extendBody: true,
        bottomNavigationBar: SellerBottomBar(
          selected: nav,
          onChanged: (value) => setState(() => nav = value),
        ),
        body: SafeArea(
          child: loading
              ? const Center(child: CircularProgressIndicator())
              : RefreshIndicator(
                  onRefresh: load,
                  child: SellerDashboard(
                    name: widget.session.portalName ?? 'Colaborador',
                    rows: rows,
                    nav: nav,
                    error: error,
                    updated: updated,
                    onRefresh: load,
                    onLogout: () => widget.session.signOut(),
                    onOpen: (row, conversation) async {
                      await context.push(
                        '/portal/os/${row['id']}${conversation ? '?tab=recados' : ''}',
                      );
                      if (mounted) load();
                    },
                  ),
                ),
        ),
      ),
    ),
  );
}

// Conteúdo independente da sessão para validar o layout com dados fictícios.
class SellerDashboard extends StatefulWidget {
  const SellerDashboard({
    super.key,
    required this.name,
    required this.rows,
    required this.nav,
    required this.onOpen,
    required this.onLogout,
    required this.onRefresh,
    this.updated,
    this.error,
  });
  final String name;
  final List<Map<String, dynamic>> rows;
  final int nav;
  final void Function(Map<String, dynamic>, bool) onOpen;
  final VoidCallback onLogout;
  final Future<void> Function() onRefresh;
  final DateTime? updated;
  final String? error;
  @override
  State<SellerDashboard> createState() => _SellerDashboardState();
}

class _SellerDashboardState extends State<SellerDashboard> {
  SellerFilter filter = SellerFilter.production;
  SellerSub sub = SellerSub.all;
  String query = '';
  @override
  void didUpdateWidget(covariant SellerDashboard old) {
    super.didUpdateWidget(old);
    if (old.nav != widget.nav) {
      filter = widget.nav == 0 ? SellerFilter.production : SellerFilter.all;
      sub = SellerSub.all;
    }
  }

  @override
  Widget build(BuildContext context) {
    if (widget.nav == 0)
      return SellerReferenceHome(
        name: widget.name,
        rows: widget.rows,
        filter: filter,
        sub: sub,
        onSub: (value) => setState(() => sub = value),
        onFilter: (value) => setState(() {
          filter = value;
          sub = SellerSub.all;
        }),
        onOpen: widget.onOpen,
        onRefresh: () => widget.onRefresh(),
        onLogout: widget.onLogout,
        error: widget.error,
      );
    final c = AppColors.of(context);
    final rows = widget.rows;
    final visible = sellerPriorityList(
      rows,
      widget.nav == 2 ? SellerFilter.all : filter,
      query,
    );
    final count = [
      rows.where(sellerInProduction).length,
      rows.where(sellerReadyTab).length,
      rows.where(sellerNeedsAttention).length,
      rows.where((r) => isSellerClosed('${r['status']}')).length,
    ];
    return CustomScrollView(
      key: PageStorageKey('seller-${widget.nav}'),
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverToBoxAdapter(
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 760),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 16, 20, 12),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        const SellerSymbol(
                          size: 40,
                          icon: Icons.diamond_outlined,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                'LAB GOLD',
                                style: TextStyle(
                                  fontSize: 14,
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: 1.6,
                                  color: c.ink,
                                ),
                              ),
                              Text(
                                'Seu laboratório, mais perto',
                                style: TextStyle(fontSize: 11, color: c.muted),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Atualizar serviços',
                          onPressed: widget.onRefresh,
                          icon: const Icon(Icons.refresh_rounded),
                        ),
                        IconButton(
                          tooltip: 'Sair da conta',
                          onPressed: widget.onLogout,
                          icon: const Icon(Icons.logout_rounded, size: 21),
                        ),
                      ],
                    ),
                    const SizedBox(height: 26),
                    Text(
                      widget.nav == 0
                          ? 'Olá, ${widget.name.split(' ').first}.'
                          : widget.nav == 1
                          ? 'Meus serviços'
                          : 'Fale com o laboratório',
                      style: const TextStyle(
                        fontSize: 28,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -1,
                        height: 1.2,
                      ),
                    ),
                    const SizedBox(height: 7),
                    Text(
                      widget.nav == 0
                          ? 'Tudo o que você precisa acompanhar, em um só lugar.'
                          : widget.nav == 1
                          ? 'Prazos, etapas e informações dos seus serviços.'
                          : 'Selecione um serviço para ler respostas ou enviar um recado.',
                      style: TextStyle(
                        fontSize: 13,
                        height: 1.5,
                        color: c.muted,
                      ),
                    ),
                    if (widget.updated != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 8),
                        child: Text(
                          'Atualizado às ${widget.updated!.hour.toString().padLeft(2, '0')}:${widget.updated!.minute.toString().padLeft(2, '0')} · puxe para atualizar',
                          style: TextStyle(fontSize: 11, color: c.muted),
                        ),
                      ),
                    if (widget.error != null)
                      Padding(
                        padding: const EdgeInsets.only(top: 12),
                        child: LabError(
                          message:
                              '${widget.error} Os dados abaixo podem estar desatualizados.',
                          onRetry: widget.onRefresh,
                        ),
                      ),
                    const SizedBox(height: 22),
                    if (widget.nav == 0) ...[
                      LayoutBuilder(
                        builder: (context, constraints) {
                          final width = (constraints.maxWidth - 12) / 2;
                          const labels = [
                            'Em produção',
                            'Prontas p/ retirar',
                            'Precisam de atenção',
                            'Encerradas',
                          ];
                          const filters = [
                            SellerFilter.production,
                            SellerFilter.ready,
                            SellerFilter.alerts,
                            SellerFilter.closed,
                          ];
                          const icons = [
                            Icons.inventory_2_outlined,
                            Icons.shopping_bag_outlined,
                            Icons.error_outline_rounded,
                            Icons.task_alt_rounded,
                          ];
                          return Wrap(
                            spacing: 12,
                            runSpacing: 12,
                            children: [
                              for (var i = 0; i < 4; i++)
                                SizedBox(
                                  width: width,
                                  child: _SummaryTile(
                                    label: labels[i],
                                    value: count[i],
                                    icon: icons[i],
                                    selected: filter == filters[i],
                                    color: i == 1
                                        ? c.ok
                                        : i == 2
                                        ? c.danger
                                        : c.accent,
                                    onTap: () =>
                                        setState(() => filter = filters[i]),
                                  ),
                                ),
                            ],
                          );
                        },
                      ),
                      const SizedBox(height: 24),
                    ],
                    TextField(
                      onChanged: (value) => setState(() => query = value),
                      decoration: const InputDecoration(
                        hintText: 'Buscar OS ou cliente',
                        prefixIcon: Icon(Icons.search_rounded),
                      ),
                    ),
                    const SizedBox(height: 12),
                    if (widget.nav != 2)
                      SingleChildScrollView(
                        scrollDirection: Axis.horizontal,
                        child: Row(
                          children: [
                            for (final entry in const [
                              (SellerFilter.all, 'Todos'),
                              (SellerFilter.production, 'Produção'),
                              (SellerFilter.ready, 'Prontas'),
                              (SellerFilter.alerts, 'Atenção'),
                              (SellerFilter.followup, 'Acompanhamento'),
                              (SellerFilter.closed, 'Encerrados'),
                            ])
                              Padding(
                                padding: const EdgeInsets.only(right: 7),
                                child: ChoiceChip(
                                  label: Text(entry.$2),
                                  labelStyle: TextStyle(color: c.ink),
                                  selected: filter == entry.$1,
                                  selectedColor: c.glow,
                                  side: BorderSide(
                                    color: filter == entry.$1
                                        ? c.accent
                                        : c.hairline,
                                  ),
                                  showCheckmark: false,
                                  onSelected: (_) =>
                                      setState(() => filter = entry.$1),
                                ),
                              ),
                          ],
                        ),
                      ),
                    const SizedBox(height: 18),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            widget.nav == 2
                                ? 'Conversas por serviço'
                                : filter == SellerFilter.alerts
                                ? 'Atenção aos prazos'
                                : filter == SellerFilter.ready
                                ? 'Prontas para retirar'
                                : 'Seus serviços',
                            style: const TextStyle(
                              fontWeight: FontWeight.w800,
                              fontSize: 16,
                            ),
                          ),
                        ),
                        Text(
                          '${visible.length}',
                          style: TextStyle(
                            color: c.muted,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                    if (widget.nav == 0 && filter == SellerFilter.production)
                      Padding(
                        padding: const EdgeInsets.only(top: 5),
                        child: Text(
                          'Prazos mais próximos aparecem primeiro.',
                          style: TextStyle(fontSize: 12, color: c.muted),
                        ),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ),
        if (visible.isEmpty)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.all(32),
              child: Column(
                children: [
                  Icon(Icons.search_off_rounded, color: c.muted, size: 36),
                  const SizedBox(height: 12),
                  const Text(
                    'Nenhum serviço por aqui.',
                    style: TextStyle(fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    'Tente outra busca ou escolha outro filtro.',
                    style: TextStyle(color: c.muted),
                    textAlign: TextAlign.center,
                  ),
                ],
              ),
            ),
          ),
        SliverList.builder(
          itemCount: visible.length,
          itemBuilder: (context, index) => Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 760),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
                child: SellerOrderCard(
                  row: visible[index],
                  conversation: widget.nav == 2,
                  onTap: () => widget.onOpen(visible[index], widget.nav == 2),
                ),
              ),
            ),
          ),
        ),
        const SliverToBoxAdapter(child: SizedBox(height: 90)),
      ],
    );
  }
}

class _SummaryTile extends StatelessWidget {
  const _SummaryTile({
    required this.label,
    required this.value,
    required this.icon,
    required this.color,
    required this.selected,
    required this.onTap,
  });
  final String label;
  final int value;
  final IconData icon;
  final Color color;
  final bool selected;
  final VoidCallback onTap;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: c.paper,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(22),
          side: BorderSide(
            color: selected ? c.accent : c.hairline,
            width: selected ? 1.5 : 1,
          ),
        ),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    SellerSymbol(icon: icon, color: color, size: 34),
                    const Spacer(),
                    if (selected)
                      Icon(
                        Icons.check_circle_rounded,
                        size: 16,
                        color: c.accent,
                      ),
                  ],
                ),
                const SizedBox(height: 13),
                Text(
                  '$value',
                  style: const TextStyle(
                    fontSize: 32,
                    fontWeight: FontWeight.w800,
                    height: 1.1,
                  ),
                ),
                const SizedBox(height: 5),
                Text(
                  label,
                  style: TextStyle(
                    fontSize: 12,
                    color: c.muted,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class SellerOrderCard extends StatelessWidget {
  const SellerOrderCard({
    super.key,
    required this.row,
    required this.onTap,
    this.conversation = false,
  });
  final Map<String, dynamic> row;
  final VoidCallback onTap;
  final bool conversation;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final status = '${row['status']}';
    final color = sellerNeedsAttention(row)
        ? c.danger
        : isSellerReady(status)
        ? c.ok
        : c.accent;
    return Material(
      color: c.paper,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(20),
        side: BorderSide(color: c.hairline),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              SellerSymbol(
                size: 42,
                icon: conversation
                    ? Icons.forum_outlined
                    : isSellerReady(status)
                    ? Icons.shopping_bag_outlined
                    : Icons.inventory_2_outlined,
                color: color,
              ),
              const SizedBox(width: 13),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      visibleOrderNumber(row),
                      style: TextStyle(
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                        color: c.accent,
                        letterSpacing: .4,
                      ),
                    ),
                    const SizedBox(height: 4),
                    Text(
                      '${row['client_name'] ?? 'Cliente não informado'}',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w700,
                        height: 1.35,
                      ),
                    ),
                    const SizedBox(height: 8),
                    SellerStatusPill(row: row),
                    if (sellerNeedsFrame(row)) ...[
                      const SizedBox(height: 6),
                      SellerFrameTag(row: row, compact: true),
                    ],
                    const SizedBox(height: 5),
                    if (conversation)
                      Text(
                        'Abrir conversa do serviço',
                        style: TextStyle(fontSize: 11, color: c.muted),
                      )
                    else
                      SellerFrontFacts(row: row),
                  ],
                ),
              ),
              Padding(
                padding: const EdgeInsets.only(top: 18),
                child: Icon(
                  Icons.chevron_right_rounded,
                  size: 20,
                  color: c.muted,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class PortalOrderScreen extends StatefulWidget {
  const PortalOrderScreen({
    super.key,
    required this.session,
    required this.id,
    this.conversation = false,
  });
  final Session session;
  final String id;
  final bool conversation;
  @override
  State<PortalOrderScreen> createState() => _PortalOrderScreenState();
}

class _PortalOrderScreenState extends State<PortalOrderScreen>
    with WidgetsBindingObserver {
  final api = LabApi();
  final message = TextEditingController();
  Map<String, dynamic>? detail;
  String? error;
  bool pending = false, loading = false;
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    load();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) load();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    message.dispose();
    super.dispose();
  }

  Future<void> load() async {
    if (loading) return;
    loading = true;
    try {
      final next = await api.portalOrderDetail(
        widget.session.portalToken!,
        widget.session.deviceHash,
        widget.id,
      );
      if (mounted)
        setState(() {
          detail = next;
          error = null;
        });
    } catch (e) {
      if (mounted) setState(() => error = friendlyError(e));
    } finally {
      loading = false;
    }
  }

  Future<void> send() async {
    if (pending) return;
    final body = message.text.trim();
    if (body.length < 5 || body.length > 800) {
      setState(() => error = 'Escreva de 5 a 800 caracteres.');
      return;
    }
    setState(() {
      pending = true;
      error = null;
    });
    try {
      await api.portalSendMessage(
        widget.session.portalToken!,
        widget.session.deviceHash,
        widget.id,
        body,
      );
      if (!mounted) return;
      message.clear();
      ScaffoldMessenger.of(context).showSnackBar(
        const SnackBar(content: Text('Recado enviado ao laboratório.')),
      );
      await load();
    } catch (e) {
      if (mounted) setState(() => error = friendlyError(e));
    } finally {
      if (mounted) setState(() => pending = false);
    }
  }

  @override
  Widget build(BuildContext context) => Theme(
    data: SellerDesign.theme(Theme.of(context)),
    child: Builder(
      builder: (context) => Scaffold(
        appBar: AppBar(
          title: Text(
            detail == null ? 'Serviço' : visibleOrderNumber(detail!),
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
          ),
          actions: [
            IconButton(
              tooltip: 'Atualizar serviço',
              onPressed: load,
              icon: const Icon(Icons.refresh_rounded),
            ),
          ],
        ),
        body: detail == null
            ? Center(
                child: error == null
                    ? const CircularProgressIndicator()
                    : LabError(message: error!, onRetry: load),
              )
            : RefreshIndicator(
                onRefresh: load,
                child: SingleChildScrollView(
                  physics: const AlwaysScrollableScrollPhysics(),
                  padding: const EdgeInsets.fromLTRB(20, 8, 20, 110),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 720),
                      child: SellerOrderContent(
                        row: detail!,
                        message: message,
                        pending: pending,
                        error: error,
                        onSend: send,
                        conversation: widget.conversation,
                      ),
                    ),
                  ),
                ),
              ),
      ),
    ),
  );
}

class SellerOrderContent extends StatelessWidget {
  const SellerOrderContent({
    super.key,
    required this.row,
    required this.message,
    required this.pending,
    required this.onSend,
    this.error,
    this.conversation = false,
  });
  final Map<String, dynamic> row;
  final TextEditingController message;
  final bool pending, conversation;
  final String? error;
  final VoidCallback onSend;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final messages = sellerMessageList(row);
    final history = [
      for (final item in row['history'] as List? ?? [])
        if (item is Map) Map<String, dynamic>.from(item),
    ];
    final lens = row['lens_spec'] is Map
        ? Map<String, dynamic>.from(row['lens_spec'])
        : <String, dynamic>{};
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (error != null) LabError(message: error!),
        Text(
          '${row['client_name'] ?? 'Cliente não informado'}',
          style: const TextStyle(
            fontSize: 27,
            fontWeight: FontWeight.w800,
            letterSpacing: -.7,
            height: 1.2,
          ),
        ),
        const SizedBox(height: 7),
        Text(
          '${row['store_name'] ?? 'Loja não informada'} · ${row['seller_name'] ?? 'Seu serviço'}',
          style: TextStyle(fontSize: 12, color: c.muted),
        ),
        const SizedBox(height: 20),
        SellerTrackingHero(row: row),
        if (sellerNeedsFrame(row)) ...[
          const SizedBox(height: 14),
          SellerFrameCard(row: row),
        ],
        if (sellerIsAssistance(row)) ...[
          SellerStatusPill(row: row),
          if (sellerValue(row['assistance_reference']) case final reference?)
            Text('ID da assistência: $reference'),
          const SizedBox(height: 12),
        ],
        if (sellerFollowupLabel(row) != null || sellerAtDoctor(row)) ...[
          const SizedBox(height: 14),
          SellerFollowupCard(row: row),
        ],
        const SizedBox(height: 20),
        SellerAccordion(
          title: 'Conversa com o laboratório',
          icon: Icons.forum_outlined,
          subtitle: messages.isEmpty
              ? 'Envie um recado sobre este serviço'
              : '${messages.length} recado${messages.length == 1 ? '' : 's'} · toque para ler',
          initiallyExpanded: conversation,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Divider(height: 1),
              const SizedBox(height: 16),
              if (messages.isEmpty)
                Padding(
                  padding: const EdgeInsets.only(bottom: 14),
                  child: Text(
                    'Ainda não há recados neste serviço.',
                    style: TextStyle(color: c.muted, fontSize: 12),
                  ),
                ),
              for (final item in messages) ...[
                _ChatBubble(
                  label: '${item['sender_label'] ?? 'Colaborador'}',
                  body: '${item['body'] ?? ''}',
                  date: formatWhen(item['created_at']),
                  lab: item['sender_kind'] == 'lab',
                ),
                if (sellerValue(item['reply_body']) != null)
                  _ChatBubble(
                    label: 'Laboratório',
                    body: '${item['reply_body']}',
                    date: formatWhen(item['replied_at']),
                    lab: true,
                  )
                else if (item['status'] != 'chat')
                  Padding(
                    padding: const EdgeInsets.only(bottom: 14),
                    child: Text(
                      item['status'] == 'resolvido'
                          ? 'Conversa encerrada'
                          : 'Aguardando resposta do laboratório',
                      style: TextStyle(fontSize: 11, color: c.muted),
                    ),
                  ),
              ],
              const SizedBox(height: 8),
              Text(
                'Recado rápido',
                style: TextStyle(
                  fontSize: 12,
                  fontWeight: FontWeight.w700,
                  color: c.muted,
                ),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 6,
                runSpacing: 6,
                children: [
                  for (final text in const [
                    'Qual a previsão deste serviço?',
                    'Cliente aguarda retorno hoje.',
                    'Cliente vai trazer a armação.',
                  ])
                    ActionChip(
                      label: Text(text, style: const TextStyle(fontSize: 11)),
                      onPressed: pending
                          ? null
                          : () {
                              message.text = text;
                              message.selection = TextSelection.collapsed(
                                offset: text.length,
                              );
                            },
                    ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                key: const PageStorageKey('seller-message-editor'),
                controller: message,
                minLines: 2,
                maxLines: 5,
                maxLength: 800,
                enabled: !pending,
                decoration: const InputDecoration(
                  labelText: 'Seu recado',
                  hintText: 'O que o laboratório precisa saber?',
                ),
              ),
              const SizedBox(height: 8),
              FilledButton.icon(
                onPressed: pending ? null : onSend,
                icon: Icon(
                  pending ? Icons.hourglass_top_rounded : Icons.send_rounded,
                  size: 18,
                ),
                label: Text(pending ? 'Enviando…' : 'Enviar ao laboratório'),
              ),
            ],
          ),
        ),
        const SizedBox(height: 10),
        SellerAccordion(
          title: 'Lentes e armação',
          icon: Icons.remove_red_eye_outlined,
          subtitle: 'Descrição e informações cadastradas',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              if (sellerValue(row['service_description']) != null)
                Text(
                  '${row['service_description']}',
                  style: const TextStyle(fontSize: 13, height: 1.6),
                )
              else
                Text(
                  'Descrição ainda não informada.',
                  style: TextStyle(color: c.muted, fontSize: 13),
                ),
              if (sellerValue(lens['frame']) != null)
                _InfoLine(label: 'Armação', value: '${lens['frame']}'),
              if (lens.keys.any(
                (k) => ['od_sphere', 'oe_sphere', 'addition'].contains(k),
              )) ...[
                const SizedBox(height: 16),
                const Text(
                  'Receita cadastrada',
                  style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
                ),
                const SizedBox(height: 10),
                for (final eye in const [
                  ('od', 'Olho direito'),
                  ('oe', 'Olho esquerdo'),
                ])
                  _InfoLine(
                    label: eye.$2,
                    value:
                        'Esf. ${sellerValue(lens['${eye.$1}_sphere']) ?? '—'} · Cil. ${sellerValue(lens['${eye.$1}_cylinder']) ?? '—'} · Eixo ${sellerValue(lens['${eye.$1}_axis']) ?? '—'}',
                  ),
                if (sellerValue(lens['addition']) != null)
                  _InfoLine(label: 'Adição', value: '${lens['addition']}'),
              ],
            ],
          ),
        ),
        const SizedBox(height: 10),
        SellerAccordion(
          title: 'Laboratório externo',
          icon: Icons.factory_outlined,
          subtitle: sellerSupplierSubtitle(row),
          child: SellerSupplierInfo(row: row),
        ),
        const SizedBox(height: 10),
        SellerAccordion(
          title: 'Datas e movimentações',
          icon: Icons.route_outlined,
          subtitle: 'Histórico real do acompanhamento',
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              _InfoLine(
                label: 'Entrada no laboratório',
                value: formatWhen(row['entered_at']),
              ),
              _InfoLine(
                label: 'Prazo do cliente',
                value: formatWhen(row['due_at']),
              ),
              _InfoLine(
                label: 'Previsão das lentes',
                value: sellerValue(row['lens_expected_at']) == null
                    ? 'Não informada'
                    : formatWhen(row['lens_expected_at']),
              ),
              if (sellerValue(row['lens_ordered_at']) != null)
                _InfoLine(
                  label: 'Pedido das lentes',
                  value: formatWhen(row['lens_ordered_at']),
                ),
              if (sellerValue(row['lens_arrived_at']) != null)
                _InfoLine(
                  label: 'Lentes recebidas',
                  value: formatWhen(row['lens_arrived_at']),
                ),
              const SizedBox(height: 16),
              if (history.isEmpty)
                Text(
                  'Sem movimentações registradas.',
                  style: TextStyle(color: c.muted, fontSize: 12),
                ),
              for (final item in history.reversed)
                Padding(
                  padding: const EdgeInsets.only(bottom: 16),
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Padding(
                        padding: const EdgeInsets.only(top: 4),
                        child: Icon(Icons.circle, size: 8, color: c.accent),
                      ),
                      const SizedBox(width: 12),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              statusLabel['${item['to_status']}'] ??
                                  'Atualização do serviço',
                              style: const TextStyle(
                                fontSize: 13,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                            const SizedBox(height: 3),
                            Text(
                              formatWhen(item['created_at']),
                              style: TextStyle(fontSize: 11, color: c.muted),
                            ),
                          ],
                        ),
                      ),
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

class SellerJourney extends StatelessWidget {
  const SellerJourney({super.key, required this.status});
  final String status;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final step = sellerJourneyStep(status);
    return Semantics(
      label: 'Etapa atual: ${sellerStageOf(status).label}',
      child: Column(
        children: [
          Row(
            children: [
              for (var i = 0; i < 4; i++)
                Expanded(
                  child: Container(
                    height: 5,
                    margin: EdgeInsets.only(right: i == 3 ? 0 : 5),
                    decoration: BoxDecoration(
                      color: i <= step
                          ? (status == 'pronto' || status == 'entregue'
                                ? c.ok
                                : c.accent)
                          : c.hairline,
                      borderRadius: BorderRadius.circular(3),
                    ),
                  ),
                ),
            ],
          ),
          const SizedBox(height: 9),
          Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            children: [
              Text('Lentes', style: TextStyle(fontSize: 10, color: c.muted)),
              Text('Montagem', style: TextStyle(fontSize: 10, color: c.muted)),
              Text('Entrega', style: TextStyle(fontSize: 10, color: c.muted)),
            ],
          ),
        ],
      ),
    );
  }
}

class _InfoLine extends StatelessWidget {
  const _InfoLine({required this.label, required this.value});
  final String label, value;
  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.only(top: 12),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          label,
          style: TextStyle(fontSize: 11, color: AppColors.of(context).muted),
        ),
        const SizedBox(height: 3),
        Text(value, style: const TextStyle(fontSize: 13, height: 1.5)),
      ],
    ),
  );
}

class _ChatBubble extends StatelessWidget {
  const _ChatBubble({
    required this.label,
    required this.body,
    required this.date,
    required this.lab,
  });
  final String label, body, date;
  final bool lab;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      width: double.infinity,
      margin: EdgeInsets.only(
        bottom: 10,
        left: lab ? 0 : 14,
        right: lab ? 14 : 0,
      ),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: lab ? c.glow : c.canvas,
        borderRadius: BorderRadius.circular(16),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 11,
              fontWeight: FontWeight.w800,
              color: c.accent,
            ),
          ),
          const SizedBox(height: 7),
          Text(body, style: TextStyle(fontSize: 13, color: c.ink, height: 1.5)),
          const SizedBox(height: 7),
          Text(date, style: TextStyle(fontSize: 10, color: c.muted)),
        ],
      ),
    );
  }
}


/// Aviso do acompanhamento (garantia, AR craquelado, atraso…) ou do médico.
class SellerFollowupCard extends StatelessWidget {
  const SellerFollowupCard({super.key, required this.row});
  final Map<String, dynamic> row;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final follow = sellerFollowupLabel(row);
    final note = sellerValueOf(row['followup_note']);
    final origin = sellerValueOf(row['assistance_origin_number']);
    final doctor = sellerAtDoctor(row);
    final color = follow != null ? c.danger : c.accent;
    return Semantics(
      container: true,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: color.withValues(alpha: .08),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: color.withValues(alpha: .45)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(
              follow != null
                  ? Icons.visibility_outlined
                  : Icons.medical_services_outlined,
              color: color,
              size: 22,
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    follow != null
                        ? 'Em acompanhamento · $follow'
                        : 'Pronto, foi para o médico',
                    style: TextStyle(
                      fontSize: 14,
                      fontWeight: FontWeight.w800,
                      color: color,
                    ),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    note ??
                        (follow != null
                            ? 'O laboratório está acompanhando este serviço para resolver o problema.'
                            : 'Assim que voltar liberado pelo médico, fica na gaveta para retirar.'),
                    style: const TextStyle(fontSize: 12.5, height: 1.45),
                  ),
                  if (follow != null && doctor) ...[
                    const SizedBox(height: 5),
                    Text(
                      'Também aguardando o retorno do médico.',
                      style: TextStyle(fontSize: 11.5, color: c.muted),
                    ),
                  ],
                  if (origin != null) ...[
                    const SizedBox(height: 5),
                    Text(
                      'OS original: $origin',
                      style: TextStyle(fontSize: 11.5, color: c.muted),
                    ),
                  ],
                  if (sellerValueOf(row['followup_since']) != null) ...[
                    const SizedBox(height: 5),
                    Text(
                      'Desde ${formatWhen(row['followup_since'])}',
                      style: TextStyle(fontSize: 11, color: c.muted),
                    ),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

String sellerSupplierSubtitle(Map<String, dynamic> row) {
  final supplier = row['supplier'];
  if (supplier is Map && sellerValueOf(supplier['last_stage']) != null) {
    return '${supplier['last_stage']}';
  }
  return 'Etapa, previsão e envio do fornecedor';
}

/// Dados vindos do laboratório externo (integração). Sem dados, explica que chegam aqui.
class SellerSupplierInfo extends StatelessWidget {
  const SellerSupplierInfo({super.key, required this.row});
  final Map<String, dynamic> row;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    final supplier = row['supplier'] is Map
        ? Map<String, dynamic>.from(row['supplier'] as Map)
        : <String, dynamic>{};
    final history = [
      for (final item in supplier['history'] as List? ?? [])
        if (item is Map) Map<String, dynamic>.from(item),
    ];
    final products = [
      for (final item in supplier['products'] as List? ?? [])
        if (sellerValueOf(item) != null) '$item',
    ];
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        if (sellerValueOf(row['laboratory_name']) != null)
          _InfoLine(label: 'Laboratório', value: '${row['laboratory_name']}'),
        if (sellerSupplierRef({...row, 'supplier': supplier}) != null)
          _InfoLine(
            label: 'Pedido no laboratório',
            value: sellerSupplierRef({...row, 'supplier': supplier})!,
          ),
        if (row['lens_expected_at'] != null)
          _InfoLine(label: 'Previsão do laboratório', value: formatWhen(row['lens_expected_at'])),
        if (supplier.isEmpty)
          Padding(
            padding: const EdgeInsets.only(top: 10),
            child: Text(
              'Ainda sem informações do laboratório externo. Quando a integração receber o pedido, a etapa, a previsão e o envio aparecem aqui.',
              style: TextStyle(color: c.muted, fontSize: 12, height: 1.45),
            ),
          )
        else ...[
          for (final item in [
            ('Etapa no laboratório', supplier['last_stage']),
            ('Data do pedido', supplier['ordered_at']),
            ('Previsão de entrega', supplier['expected_delivery']),
            ('Enviado', supplier['dispatched_at']),
            ('Faturado', supplier['invoiced_at']),
            ('Envio', supplier['shipment_number']),
            ('Observação', supplier['observation']),
          ])
            if (sellerValueOf(item.$2) != null)
              _InfoLine(label: item.$1, value: '${item.$2}'),
          if (products.isNotEmpty)
            _InfoLine(label: 'Produto', value: products.join(' · ')),
          if (history.isNotEmpty) ...[
            const SizedBox(height: 12),
            const Text(
              'Últimas movimentações no laboratório',
              style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13),
            ),
            const SizedBox(height: 8),
            for (final h in history)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: Text(
                  [
                    sellerValueOf(h['description']),
                    sellerValueOf(h['local']),
                    [
                      sellerValueOf(h['date']),
                      sellerValueOf(h['time']),
                    ].whereType<String>().join(' '),
                  ].whereType<String>().where((v) => v.isNotEmpty).join(' · '),
                  style: const TextStyle(fontSize: 12, height: 1.4),
                ),
              ),
          ],
          if (sellerValueOf(supplier['collected_at']) != null)
            Text(
              'Consultado em ${formatWhen(supplier['collected_at'])}',
              style: TextStyle(fontSize: 11, color: c.muted),
            ),
        ],
      ],
    );
  }
}


/// Aviso da OS VTA: o cliente precisa trazer a armação para o óculos ser montado.
class SellerFrameCard extends StatelessWidget {
  const SellerFrameCard({super.key, required this.row});
  final Map<String, dynamic> row;
  @override
  Widget build(BuildContext context) {
    const tone = Color(0xFFB7791F);
    final arrived = sellerWaitingFrame(row);
    return Semantics(
      container: true,
      child: Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: tone.withValues(alpha: .10),
          borderRadius: BorderRadius.circular(18),
          border: Border.all(color: tone.withValues(alpha: .55)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Icon(Icons.assignment_return_outlined, color: tone, size: 22),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    arrived ? 'Lente na gaveta · cliente precisa trazer a armação' : 'Cliente vai trazer a armação',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w800, color: tone),
                  ),
                  const SizedBox(height: 5),
                  Text(
                    arrived
                        ? 'A lente já chegou. Avise o cliente para trazer a armação; quando ela chegar ao laboratório, o óculos vai direto para a montagem.'
                        : 'Serviço com armação do cliente (VTA). Lembre o cliente de trazer a armação para o laboratório montar.',
                    style: const TextStyle(fontSize: 12.5, height: 1.45),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
