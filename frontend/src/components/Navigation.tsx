import { NAV_ITEMS } from './navigationItems';
import type { AppPage } from './navigationItems';

interface NavigationProps {
  currentPage: AppPage;
  onNavigate: (page: AppPage) => void;
}

export function Navigation({ currentPage, onNavigate }: NavigationProps) {
  return (
    <nav className="app-nav" aria-label="Navigation principale">
      {NAV_ITEMS.map((item) => {
        const isActive = item.id === currentPage;

        return (
          <button
            key={item.id}
            type="button"
            className={isActive ? 'active' : undefined}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => onNavigate(item.id)}
          >
            {item.label}
          </button>
        );
      })}
    </nav>
  );
}
