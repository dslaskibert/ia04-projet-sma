import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { CAR_STATUS_ITEMS } from './components/carStatusMeta';
import { NAV_ITEMS } from './components/navigationItems';
import { StatsPanel } from './components/StatsPanel';
import { minimalResultatBackend } from './mocks/contracts.fixture';
import { ConfigurationPage } from './pages/ConfigurationPage';
import { createConfigFromPreset } from './utils/configPresets';

describe('Structure visuelle, navigation et configuration', () => {
  it('affiche la page Simulation par défaut avec en-tête, barre de contrôles, carte, légende, statistiques et inspection', () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Simulation de véhicules électriques');
    expect(html).not.toContain('IA04 · Systèmes multi-agents · UTC');
    expect(html).toContain('Configuration');
    expect(html).toContain('Simulation');
    expect(html).toContain('Résultats');
    expect(html).toContain('aria-current="page">Simulation<');
    expect(html).not.toContain('Aucune simulation lancée');
    expect(html).not.toContain('Configurer et lancer');
    expect(html).not.toContain('Mode démonstration · moteur non connecté');
    expect(html).not.toContain('Tick —');
    expect(html).toContain('État de la simulation');
    expect(html).toContain('Agent sélectionné');

    for (const item of CAR_STATUS_ITEMS) {
      expect(html).toContain(item.label);
    }
  });

  it('désactive les contrôles pendant le chargement initial avant disponibilité des snapshots', () => {
    const html = renderToStaticMarkup(<App initialPage="simulation" />);

    expect(html).toContain('disabled=""');
    expect(html).toContain('▶ Lire');
    expect(html).toContain('Tick suivant');
    expect(html).toContain('Réinitialiser');
    expect(html).toContain('Vitesse de lecture');
    expect(html).toContain('Historique');
    expect(html).toContain('Dernier tick');
    expect(html).toContain('aria-label="Recentrer la carte"');
    expect(html).toContain('aria-label="Dézoomer"');
    expect(html).toContain('aria-label="Zoomer"');
  });

  it('affiche le formulaire de Configuration avec presets, sections et bouton Lancer actif si valide', () => {
    const html = renderToStaticMarkup(
      <App initialPage="config" initialPresetId="minimal" />,
    );

    expect(html).toContain('aria-current="page">Configuration<');
    expect(html).toContain('Configuration de la simulation');
    expect(html).toContain('Grille simple (configs/minimal.yaml)');
    expect(html).toContain('Compiègne — Centre-ville (configs/experience.yaml)');
    expect(html).toContain('Compiègne — Grande carte (configs/compiegne_large.yaml)');
    expect(html).toContain('Restaurer le scénario');
    expect(html).toContain('Un tick correspond exactement à une minute simulée.');
    expect(html).toContain('Paramètres généraux');
    expect(html).toContain('Paramètres avancés des véhicules');
    expect(html).toContain('Bornes de prix et pannes des bornes');
    expect(html).toContain('Positions des stations sur la grille');
    expect(html).toContain('Stations de recharge');
    expect(html).toContain('Réseau électrique');
    expect(html).toContain('Tableau d’information');
    expect(html).not.toContain('<details');
    expect(html).toContain('Configuration valide selon les règles du moteur Go.');
    expect(html).toContain('Lancer la simulation');
    expect(html).not.toContain('Envoi au backend non encore connecté');
    expect(html).not.toContain('Zone de la carte');
  });

  it('affiche les erreurs de validation près des champs lorsque la configuration est invalide', () => {
    const invalid = createConfigFromPreset('experience');
    invalid.MaxTicks = 0;
    invalid.Cars.InitialBattery = 1.5;

    const html = renderToStaticMarkup(
      <ConfigurationPage
        presetId="experience"
        config={invalid}
        onSelectPreset={() => undefined}
        onResetPreset={() => undefined}
        onChangeConfig={() => undefined}
      />,
    );

    expect(html).toContain('2 erreurs de validation à corriger.');
    expect(html).toContain('La durée doit être un entier strictement supérieur à 0.');
    expect(html).toContain('La batterie initiale doit être comprise entre 0 % et 100 %.');
    expect(html).toContain('Zone de Compiègne');
    expect(html).not.toContain('data/compiegne.json" type="text"');
  });

  it('affiche l’état vide initial de la page Résultats avant chargement des données', () => {
    const html = renderToStaticMarkup(<App initialPage="results" />);

    expect(html).toContain('aria-current="page">Résultats<');
    expect(html).toContain('Résultats et graphiques');
    expect(html).toContain('Aucun résultat enregistré pour le moment.');
    expect(html).not.toContain('Zone de la carte');
  });

  it('expose exactement les trois entrées de navigation prévues par la référence V4', () => {
    expect(NAV_ITEMS.map((item) => item.label)).toEqual([
      'Configuration',
      'Simulation',
      'Résultats',
    ]);
  });

  it('affiche les valeurs du contrat Statistiques au format français sans recalcul côté frontend lorsqu’une fixture est fournie', () => {
    const html = renderToStaticMarkup(
      <StatsPanel
        statistiques={minimalResultatBackend.Statistiques}
        statistiquesCumulees={minimalResultatBackend.StatistiquesCumulees}
      />,
    );

    expect(html).toContain('26,0 kWh');
    expect(html).toContain('12,0 kWh · car-3');
    expect(html).toContain('48,0 kWh · car-1');
    expect(html).toContain('50,0 %');
  });
});
