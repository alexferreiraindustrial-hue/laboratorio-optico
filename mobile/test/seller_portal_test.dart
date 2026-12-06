import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:oticahub_lab/seller_reference.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:oticahub_lab/screens/portal_screen.dart';
import 'package:oticahub_lab/seller_design.dart';
import 'package:oticahub_lab/seller_tracking.dart';
import 'package:oticahub_lab/theme.dart';
import 'package:oticahub_lab/domain.dart';

final demoOrders = <Map<String, dynamic>>[
  {
    'id': 'demo-1',
    'number': 'DEMO 1042',
    'client_name': 'Marina Oliveira',
    'store_name': 'Loja demonstração',
    'status': 'aguardando_lentes',
    'due_at': DateTime.now().add(const Duration(days: 3)).toIso8601String(),
  },
  {
    'id': 'demo-2',
    'number': 'DEMO 1043',
    'client_name': 'Rafael Almeida',
    'store_name': 'Loja demonstração',
    'status': 'em_montagem',
    'due_at': DateTime.now().add(const Duration(days: 1)).toIso8601String(),
  },
  {
    'id': 'demo-3',
    'number': 'DEMO 1044',
    'client_name': 'Beatriz Santos',
    'store_name': 'Loja demonstração',
    'status': 'pronto',
    'due_at': DateTime.now().add(const Duration(days: 2)).toIso8601String(),
  },
];
Map<String, dynamic> demoDetail() => {
  ...demoOrders.first,
  'seller_name': 'Ana',
  'entered_at': '2026-11-26T12:00:00Z',
  'lens_expected_at': '2026-12-01T12:00:00Z',
  'service_description':
      'Lentes multifocais com antirreflexo. Armação do cliente.',
  'laboratory_name': 'Fornecedor demonstração',
  'history': [
    {'to_status': 'aguardando_lentes', 'created_at': '2026-11-26T12:00:00Z'},
  ],
  'messages': [
    {
      'sender_label': 'Ana',
      'body': 'Pode confirmar a previsão das lentes?',
      'created_at': '2026-11-27T12:00:00Z',
      'reply_body': 'Previsão conferida. Avisaremos quando as lentes chegarem.',
      'replied_at': '2026-11-27T13:00:00Z',
      'status': 'respondido',
    },
  ],
};
Future<void> frame(
  WidgetTester tester,
  Widget child,
  Size size,
  bool dark,
  double scale,
) async {
  debugDisableShadows = false;
  tester.view.physicalSize = size;
  tester.view.devicePixelRatio = 1;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
  await tester.pumpWidget(
    MaterialApp(
      theme: SellerDesign.theme(labTheme(dark: dark)),
      builder: (context, child) => MediaQuery(
        data: MediaQuery.of(context)
            .copyWith(textScaler: TextScaler.linear(scale)),
        child: child!,
      ),
      home: RepaintBoundary(
        key: const ValueKey('capture'),
        child: Scaffold(
          appBar: child is SellerDashboard
              ? null
              : AppBar(
                  leading: const Icon(Icons.arrow_back_rounded),
                  title: const Text(
                    'DEMO 1042',
                    style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
                  ),
                  actions: const [
                    Padding(
                      padding: EdgeInsets.all(16),
                      child: Icon(Icons.refresh_rounded),
                    ),
                  ],
                ),
          extendBody: child is SellerDashboard,
          bottomNavigationBar: child is SellerDashboard
              ? SellerBottomBar(selected: 0, onChanged: (_) {})
              : null,
          body: SafeArea(child: child),
        ),
      ),
    ),
  );
  await tester.pumpAndSettle();
  debugDisableShadows = true;
}

void main() {
  test('confirmação do pedido e assistência são independentes da gaveta', () {
    final pending = <String, dynamic>{
      'status': 'aguardando_lentes',
      'supplier_order_confirmed': false,
      'assistance_kind': 'garantia',
    };
    expect(sellerMatchesSub(pending, SellerSub.pendingOrder), isTrue);
    expect(sellerMatchesSub(pending, SellerSub.assistance), isTrue);
    expect(sellerInDrawer(pending), isFalse);
    expect(sellerOrderNeedsConfirmation({'status': 'aguardando_lentes'}), isFalse);

    final atDoctor = <String, dynamic>{
      'status': 'em_conferencia',
      'medical_review_required': true,
    };
    expect(sellerInDrawer(atDoctor), isFalse);
    expect(sellerStageLabel(atDoctor), contains('médico'));
    final returned = {...atDoctor,
      'status': 'pronto', 'medical_review_approved_at': '2026-12-02'};
    expect(sellerInDrawer(returned), isTrue);
    expect(sellerStageLabel(returned), contains('gaveta'));
  });
  setUpAll(() async {
    await GoldParcel.prepare();
    for (final entry in const [
      ('PlusJakartaSans', 'fonts/PlusJakartaSans-Variable.ttf'),
      ('MaterialIcons', 'fonts/MaterialIcons-Regular.otf'),
    ]) {
      final loader = FontLoader(entry.$1)..addFont(rootBundle.load(entry.$2));
      await loader.load();
    }
  });
  test(
    'prioridade preserva os registros e usa a data real, sem inventar pedido',
    () {
      final late = {
        ...demoOrders.first,
        'id': 'late',
        'due_at': DateTime.now()
            .subtract(const Duration(days: 1))
            .toIso8601String(),
      };
      final input = [demoOrders.first, late, demoOrders.last];
      final result = sellerPriorityList(input, SellerFilter.all, '');
      expect(result.first['id'], 'late');
      expect(input.first['id'], 'demo-1');
      expect(
        sellerCurrentMessage(demoOrders.first),
        isNot(contains('foi pedida')),
      );
      expect(
        sellerCurrentMessage({...late, 'status': 'em_correcao'}),
        contains('correção'),
      );
      expect(
        sellerCurrentMessage({
          ...late,
          'frame_state': 'vta',
          'lens_arrived_at': '2026-11-28T12:00:00Z',
        }),
        contains('armação'),
      );
      expect(sellerJourneyStep('pronto'), 2);
      expect(sellerJourneyStep('cancelado'), -1);
    },
  );
  test('abas da vendedora: produção, gaveta, médico, acompanhamento', () {
    final rows = <Map<String, dynamic>>[
      {'id': 'a', 'status': 'aguardando_lentes', 'due_at': null},
      {'id': 'b', 'status': 'em_montagem', 'due_at': null},
      {'id': 'c', 'status': 'pronto', 'due_at': null},
      {
        'id': 'd',
        'status': 'em_conferencia',
        'medical_review_required': true,
        'medical_review_approved_at': null,
      },
      {
        'id': 'e',
        'status': 'em_montagem',
        'followup_reason': 'ar_craquelado',
        'followup_note': 'Garantia pedida',
      },
      {'id': 'f', 'status': 'entregue', 'followup_reason': 'atraso'},
    ];
    List<String> ids(SellerFilter f, [SellerSub s = SellerSub.all]) =>
        filterSellerOrders(rows, f, '', s).map((r) => '${r['id']}').toList();
    expect(ids(SellerFilter.production), ['a', 'b', 'e']);
    expect(ids(SellerFilter.production, SellerSub.lenses), ['a']);
    expect(ids(SellerFilter.production, SellerSub.assembly), ['b', 'e']);
    expect(ids(SellerFilter.ready), ['c', 'd']);
    expect(ids(SellerFilter.ready, SellerSub.drawer), ['c']);
    expect(ids(SellerFilter.ready, SellerSub.doctor), ['d']);
    expect(ids(SellerFilter.followup), ['e']);
    expect(ids(SellerFilter.closed), ['f']);
    expect(sellerFollowupLabel(rows[4]), 'Antirreflexo craquelado');
    expect(sellerStageLabel(rows[3]), 'Pronto · no médico');
    expect(sellerJourney(rows[3]).labels, contains('Médico'));
    expect(sellerJourney(rows[3]).step, 3);
    expect(sellerJourney(rows[0]).labels.length, 4);
  });
  test('VTA com lente na gaveta: Prontas, aguardando armação, sem atraso', () {
    final row = <String, dynamic>{
      'id': 'v',
      'status': 'aguardando_lentes',
      'frame_state': 'vta',
      'lens_arrived_at': '2026-11-29T10:00:00Z',
      'due_at': '2020-01-01T00:00:00Z',
    };
    expect(sellerWaitingFrame(row), isTrue);
    expect(sellerInProduction(row), isFalse);
    expect(sellerNeedsAttention(row), isFalse);
    expect(sellerReadyTab(row), isTrue);
    expect(filterSellerOrders([row], SellerFilter.ready, '', SellerSub.frame), hasLength(1));
    expect(sellerStageLabel(row), 'Na gaveta · aguardando armação');
    expect(rowUrgency(row), 'cinza');
    expect(rowUrgency({...row, 'lens_arrived_at': null}), 'vermelho');
    expect(sellerNeedsFrame(row), isTrue);
    expect(sellerNeedsFrame({...row, 'lens_arrived_at': null}), isTrue);
    expect(sellerNeedsFrame({...row, 'frame_state': 'present'}), isFalse);
  });
  test('frente do cartão: prazo do cliente, previsão do lab e pedido', () {
    final row = <String, dynamic>{
      'status': 'aguardando_lentes',
      'due_at': '2026-12-11T12:00:00Z',
      'lens_expected_at': '2026-12-04T12:00:00Z',
      'supplier_ref': '24474427',
    };
    expect(sellerFrontFacts(row), [
      ('Prazo cliente', '11/12'),
      ('Previsão lab', '04/12'),
      ('Pedido lab', '24474427'),
    ]);
    expect(
      sellerFrontFacts({...row, 'lens_arrived_at': '2026-12-02T12:00:00Z'})[1],
      ('Lente chegou', '02/12'),
    );
  });
  for (final dark in [false, true]) {
    test('contraste AA no acompanhamento ${dark ? 'escuro' : 'claro'}', () {
      final theme = SellerDesign.theme(labTheme(dark: dark));
      final c = theme.extension<AppColors>()!;
      double ratio(Color a, Color b) {
        final x = a.computeLuminance(), y = b.computeLuminance();
        return ((x > y ? x : y) + .05) / ((x > y ? y : x) + .05);
      }

      for (final color in [c.ink, c.muted, c.accent, c.ok, c.danger, c.warn]) {
        expect(ratio(color, c.paper), greaterThanOrEqualTo(4.5));
      }
      expect(
        ratio(theme.colorScheme.primary, theme.colorScheme.onPrimary),
        greaterThanOrEqualTo(4.5),
      );
    });
    for (final scenario in [
      (const Size(320, 740), 1.6),
      (const Size(390, 844), 1.0),
      (const Size(1024, 768), 1.3),
    ]) {
      testWidgets(
        'painel sem cortes ${scenario.$1} fonte ${scenario.$2} dark=$dark',
        (tester) async {
          await frame(
            tester,
            SellerDashboard(
              name: 'Ana Silva',
              rows: demoOrders,
              nav: 0,
              onOpen: (_, _) {},
              onLogout: () {},
              onRefresh: () async {},
            ),
            scenario.$1,
            dark,
            scenario.$2,
          );
          expect(tester.takeException(), isNull);
          await tester.scrollUntilVisible(
            find.text('Seus serviços'),
            260,
            scrollable: find.byType(Scrollable).first,
          );
          expect(tester.takeException(), isNull);
        },
      );
    }
    testWidgets('detalhes recolhidos, respostas e recado rápido dark=$dark', (
      tester,
    ) async {
      final controller = TextEditingController();
      addTearDown(controller.dispose);
      var sent = false;
      await frame(
        tester,
        SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: SellerOrderContent(
              row: demoDetail(),
              message: controller,
              pending: false,
              onSend: () {
                sent = true;
              },
            ),
          ),
        ),
        const Size(390, 844),
        dark,
        1,
      );
      expect(find.text('Fornecedor demonstração'), findsNothing);
      await tester.ensureVisible(find.text('Conversa com o laboratório'));
      await tester.tap(find.text('Conversa com o laboratório'));
      await tester.pumpAndSettle();
      expect(
        find.text('Previsão conferida. Avisaremos quando as lentes chegarem.'),
        findsOneWidget,
      );
      await tester.ensureVisible(find.text('Qual a previsão deste serviço?'));
      await tester.tap(find.text('Qual a previsão deste serviço?'));
      await tester.pumpAndSettle();
      expect(controller.text, 'Qual a previsão deste serviço?');
      expect(sent, isFalse);
      await tester.ensureVisible(find.text('Enviar ao laboratório'));
      await tester.tap(find.text('Enviar ao laboratório'));
      expect(sent, isTrue);
      expect(tester.takeException(), isNull);
    });
    testWidgets('captura do painel $dark', (tester) async {
      await frame(
        tester,
        SellerDashboard(
          name: 'Ana Silva',
          rows: demoOrders,
          nav: 0,
          onOpen: (_, _) {},
          onLogout: () {},
          onRefresh: () async {},
        ),
        const Size(390, 844),
        dark,
        1,
      );
      if (const bool.fromEnvironment('SELLER_PREVIEWS'))
        await expectLater(
          find.byKey(const ValueKey('capture')),
          matchesGoldenFile(
            '../build/seller-preview/home-${dark ? 'dark' : 'light'}.png',
          ),
        );
    });
    testWidgets('captura dos detalhes $dark', (tester) async {
      final controller = TextEditingController();
      addTearDown(controller.dispose);
      await frame(
        tester,
        SingleChildScrollView(
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: SellerOrderContent(
              row: demoDetail(),
              message: controller,
              pending: false,
              onSend: () {},
            ),
          ),
        ),
        const Size(390, 844),
        dark,
        1,
      );
      if (const bool.fromEnvironment('SELLER_PREVIEWS'))
        await expectLater(
          find.byKey(const ValueKey('capture')),
          matchesGoldenFile(
            '../build/seller-preview/detail-${dark ? 'dark' : 'light'}.png',
          ),
        );
    });
  }
}
