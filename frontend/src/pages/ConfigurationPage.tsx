export function ConfigurationPage() {
  return (
    <main className="page-panel">
      <h2>Configuration de la simulation</h2>
      <p className="hint">
        Structure réservée à la configuration du scénario. Les formulaires
        complets et la validation des paramètres du moteur seront implémentés à
        l’étape 03.
      </p>

      <div className="placeholder-box">
        <strong>Sections de configuration prévues (contrat config.Config)</strong>
        <ul className="placeholder-list">
          <li>Paramètres généraux (graine, durée en ticks, heure de départ)</li>
          <li>Carte (grille ou Compiègne, emplacements des stations)</li>
          <li>Véhicules (effectif, batterie, consommation, vitesse, stratégie)</li>
          <li>Stations (bornes, puissance, tarification, pannes)</li>
          <li>Réseau électrique (capacité, tranches horaires, prix de gros)</li>
          <li>Tableau d’information (mode, retard, bruit, rafraîchissement)</li>
        </ul>
      </div>

      <div className="page-actions">
        <button
          type="button"
          className="active"
          disabled
          title="Le lancement depuis la configuration sera activé lors des étapes ultérieures"
        >
          Lancer la simulation
        </button>
        <span className="hint">Indisponible à l’étape 02</span>
      </div>
    </main>
  );
}
