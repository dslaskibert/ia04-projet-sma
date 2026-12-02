# Données OSM de Compiègne

## Source

Les données brutes (`compiegne_raw.json`) proviennent d'OpenStreetMap via [Overpass Turbo](https://overpass-turbo.eu/).

## Requête Overpass utilisée

```overpassql
[out:json][timeout:30];
(
  way["highway"~"^(primary|secondary|tertiary|residential|unclassified|primary_link|secondary_link|tertiary_link|living_street)$"]
    (49.410, 2.815, 49.425, 2.840);
);
(._;>;);
out body;
```

## Ce que ça extrait

- **Zone** : rectangle (49.410, 2.815) / (49.425, 2.840), à peu près le centre-ville de Compiègne autour de la mairie (1.7 km × 1.7 km)
- **Résultat** : 2100 noeuds, 2270 arêtes

## Régénérer les données

1. Ouvrir https://overpass-turbo.eu/
2. Coller la requête ci-dessus, lancer, exporter en JSON → `data/compiegne_raw.json`
3. Convertir en format interne via :
   ```
   go run ./cmd/osm2map data/compiegne_raw.json data/compiegne.json
   ```

## Notes

- Les arêtes sont actuellement toutes considérées bidirectionnelles ; le tag `oneway` d'OSM n'est pas encore exploité (follow-up)
- L'ordre des noeuds dans `compiegne.json` dépend de l'ordre d'itération des maps Go (non déterministe) : régénérer peut produire un énorme diff git même pour les mêmes données brutes (TODO : trier avant écriture)