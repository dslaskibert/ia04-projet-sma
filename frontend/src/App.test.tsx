import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it("affiche l'écran minimal de démarrage en français", () => {
    const html = renderToStaticMarkup(<App />);

    expect(html).toContain('Simulation de véhicules électriques');
    expect(html).toContain('IA04');
    expect(html).toContain('Application frontend initialisée');
  });
});
