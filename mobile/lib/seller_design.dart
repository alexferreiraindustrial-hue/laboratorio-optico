import 'package:flutter/material.dart';

import 'theme.dart';

// Identidade exclusiva do acompanhamento. Não muda o tema da operação interna.
abstract final class SellerDesign {
  static const gold = Color(0xFF35649A);
  static const cream = Color(0xFFFDF9EE);
  static const ink = Color(0xFF302B1D);
  static ThemeData theme(ThemeData base) {
    final dark = base.brightness == Brightness.dark;
    final c = AppColors(
      ink: dark ? const Color(0xFFF5F0E6) : ink,
      muted: dark ? const Color(0xFFC2BBAE) : const Color(0xFF766748),
      accent: dark ? const Color(0xFF91BFFF) : gold,
      accentStrong: dark ? const Color(0xFFB7D3FF) : const Color(0xFF194B9D),
      glow: dark ? const Color(0xFF20334E) : const Color(0xFFEAF2FF),
      paper: dark ? const Color(0xFF22221F) : Colors.white,
      canvas: dark ? const Color(0xFF181916) : const Color(0xFFF5ECD7),
      hairline: dark ? const Color(0xFF3D3B34) : const Color(0xFFECE6D9),
      danger: dark ? const Color(0xFFFFA5AB) : const Color(0xFFAF3044),
      warn: dark ? const Color(0xFFEBC775) : const Color(0xFF835A10),
      ok: dark ? const Color(0xFF8CDBB1) : const Color(0xFF246D4D),
      warnFill: dark ? const Color(0xFF392F1C) : const Color(0xFFFBF1DB),
      dangerFill: dark ? const Color(0xFF3C2529) : const Color(0xFFFBECEE),
      okFill: dark ? const Color(0xFF1E352A) : const Color(0xFFEAF5EE),
    );
    final scheme = base.colorScheme.copyWith(
      primary: c.accent,
      onPrimary: dark ? ink : Colors.white,
      surface: c.paper,
      onSurface: c.ink,
      onSurfaceVariant: c.muted,
      surfaceContainerHighest: c.canvas,
      outline: c.hairline,
      error: c.danger,
    );
    return base.copyWith(
      colorScheme: scheme,
      scaffoldBackgroundColor: c.canvas,
      extensions: [c],
      textTheme: base.textTheme.apply(bodyColor: c.ink, displayColor: c.ink),
      appBarTheme: AppBarTheme(
        backgroundColor: c.canvas,
        foregroundColor: c.ink,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        centerTitle: false,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: c.paper,
        contentPadding: const EdgeInsets.all(16),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: c.hairline),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: c.hairline),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(16),
          borderSide: BorderSide(color: c.accent, width: 2),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: c.accent,
          foregroundColor: scheme.onPrimary,
          minimumSize: const Size(48, 50),
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(16),
          ),
        ),
      ),
      dividerTheme: DividerThemeData(color: c.hairline, thickness: 1),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: c.paper,
        surfaceTintColor: Colors.transparent,
        indicatorColor: c.glow,
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(
            color: states.contains(WidgetState.selected) ? c.accent : c.muted,
          ),
        ),
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => TextStyle(
            fontFamily: 'PlusJakartaSans',
            fontSize: 11,
            fontWeight: states.contains(WidgetState.selected)
                ? FontWeight.w700
                : FontWeight.w500,
            color: states.contains(WidgetState.selected) ? c.ink : c.muted,
          ),
        ),
        elevation: 0,
      ),
    );
  }
}

class SellerSurface extends StatelessWidget {
  const SellerSurface({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(18),
  });
  final Widget child;
  final EdgeInsetsGeometry padding;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      padding: padding,
      decoration: BoxDecoration(
        color: c.paper,
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: c.hairline),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: .10),
            blurRadius: 18,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: child,
    );
  }
}

class SellerSymbol extends StatelessWidget {
  const SellerSymbol({
    super.key,
    this.size = 44,
    this.icon = Icons.inventory_2_outlined,
    this.color,
  });
  final double size;
  final IconData icon;
  final Color? color;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: (color ?? c.accent).withValues(alpha: .10),
        borderRadius: BorderRadius.circular(size * .3),
      ),
      child: Icon(icon, size: size * .48, color: color ?? c.accent),
    );
  }
}

class SellerAccordion extends StatelessWidget {
  const SellerAccordion({
    super.key,
    required this.title,
    required this.icon,
    required this.child,
    this.subtitle,
    this.initiallyExpanded = false,
  });
  final String title;
  final IconData icon;
  final String? subtitle;
  final Widget child;
  final bool initiallyExpanded;
  @override
  Widget build(BuildContext context) => SellerSurface(
    padding: EdgeInsets.zero,
    child: ExpansionTile(
      key: PageStorageKey(title),
      initiallyExpanded: initiallyExpanded,
      shape: const Border(),
      collapsedShape: const Border(),
      tilePadding: const EdgeInsets.symmetric(horizontal: 18, vertical: 6),
      childrenPadding: const EdgeInsets.fromLTRB(18, 0, 18, 18),
      leading: Icon(icon, color: AppColors.of(context).accent, size: 22),
      title: Text(
        title,
        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700),
      ),
      subtitle: subtitle == null
          ? null
          : Text(
              subtitle!,
              style: TextStyle(
                fontSize: 12,
                color: AppColors.of(context).muted,
              ),
            ),
      children: [SizedBox(width: double.infinity, child: child)],
    ),
  );
}

class SellerBottomBar extends StatelessWidget {
  const SellerBottomBar({
    super.key,
    required this.selected,
    required this.onChanged,
  });
  final int selected;
  final ValueChanged<int> onChanged;
  @override
  Widget build(BuildContext context) {
    final c = AppColors.of(context);
    return SafeArea(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 0, 20, 12),
        child: Container(
          decoration: BoxDecoration(
            color: c.paper,
            borderRadius: BorderRadius.circular(40),
            border: Border.all(color: c.hairline),
            boxShadow: [
              BoxShadow(
                color: Colors.black.withValues(alpha: .06),
                blurRadius: 22,
                offset: const Offset(0, 3),
              ),
            ],
          ),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(40),
            child: NavigationBar(
              height: 68,
              selectedIndex: selected,
              onDestinationSelected: onChanged,
              destinations: const [
                NavigationDestination(
                  icon: Icon(Icons.home_outlined),
                  selectedIcon: Icon(Icons.home_rounded),
                  label: 'Início',
                ),
                NavigationDestination(
                  icon: Icon(Icons.layers_outlined),
                  label: 'Serviços',
                ),
                NavigationDestination(
                  icon: Icon(Icons.chat_bubble_outline_rounded),
                  label: 'Recados',
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
