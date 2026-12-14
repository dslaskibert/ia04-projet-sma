import { Navigation } from './Navigation';
import type { AppPage } from './navigationItems';

interface HeaderProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
}

export function Header({ currentPage, onNavigate }: HeaderProps) {
  return (
    <header className="app-header">
      <div className="app-brand">
        <strong>Simulation de véhicules électriques</strong>
      </div>
      <Navigation currentPage={currentPage} onNavigate={onNavigate} />
    </header>
  );
}
