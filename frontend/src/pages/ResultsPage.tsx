export function ResultsPage() {
  return (
    <main className="page-panel">
      <h2>Résultats par tick</h2>
      <p className="hint">
        Structure réservée à l’historique et à l’analyse des résultats. La
        collecte des snapshots (étape 07) et les graphiques d’évolution
        (étape 09) seront ajoutés ultérieurement.
      </p>

      <div className="chart-placeholder" aria-label="Zone réservée aux graphiques">
        <p>
          <strong>Espace réservé aux graphiques d’évolution</strong>
        </p>
        <p className="hint">
          L’affichage des courbes par tick sera implémenté à l’étape 09.
        </p>
      </div>

      <table className="results-table">
        <thead>
          <tr>
            <th>Tick</th>
            <th>Véhicules</th>
            <th>Batterie moyenne (kWh)</th>
            <th>Arrivés</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td colSpan={4} className="results-empty">
              Aucun résultat enregistré pour le moment.
            </td>
          </tr>
        </tbody>
      </table>
    </main>
  );
}
