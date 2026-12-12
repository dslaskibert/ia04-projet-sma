export type AppPage = 'config' | 'simulation' | 'results';

export interface NavItem {
  id: AppPage;
  label: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { id: 'config', label: 'Configuration' },
  { id: 'simulation', label: 'Simulation' },
  { id: 'results', label: 'Résultats' },
] as const;
