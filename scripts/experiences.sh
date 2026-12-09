#!/bin/bash
# version mac / linux de experiences.ps1, à lancer depuis la racine du dépôt :
# bash scripts/experiences.sh
# pour moins de seeds : SEEDS="1 2" bash scripts/experiences.sh
# resultats/resultats.csv : une ligne par simu, resultats/moyennes.csv : moyenne sur les seeds (mêmes colonnes que sous windows)

seeds="${SEEDS:-1 2 3 4 5}"
config="${CONFIG:-configs/experience.yaml}"

mkdir -p resultats
rm -f resultats/resultats.csv
go build -o resultats/sim ./cmd/simulation || exit 1

simus=""
for prix in fixed congestion tatonnement; do
    simus="$simus nearest,perfect,$prix"
    for strategie in shortest_queue cheapest combined; do
        for mode in perfect delayed noisy relayed; do
            simus="$simus $strategie,$mode,$prix"
        done
    done
done

total=$(( $(echo $simus | wc -w) * $(echo $seeds | wc -w) ))
premiere=$(echo $seeds | cut -d' ' -f1)
n=0
for seed in $seeds; do
    for s in $simus; do
        IFS=, read strategie mode prix <<< "$s"
        n=$((n + 1))
        echo "$n / $total : $strategie $mode $prix seed $seed"
        series=""
        # files et prix minute par minute pour les graphes (premiere seed, prix fixe)
        if [ "$seed" = "$premiere" ] && [ "$prix" = fixed ] && [ "$strategie" != cheapest ] && [ "$strategie" != combined ]; then
            series="-series resultats/series_${strategie}_${mode}.csv"
        fi
        ./resultats/sim -config "$config" -strategie $strategie -mode $mode -prix $prix -seed $seed \
            -snapshots=false -resultats resultats/resultats.csv $series > /dev/null || { echo "erreur sur cette simu"; exit 1; }
    done
done

# moyennes sur les seeds, séparées par des ; comme la version windows
LC_ALL=C awk -F, '
BEGIN { nc = split("recharges attente_moy_min en_file_fin file_max ecart_files_moy part_station_max occupation_moy pic_puissance_kw revenus_euros", noms, " ") }
NR == 1 { for (i = 1; i <= NF; i++) col[$i] = i; next }
{
    cle = $col["strategie"] ";" $col["mode"] ";" $col["prix"]
    if (!(cle in nb)) ordre[++k] = cle
    nb[cle]++
    for (j = 1; j <= nc; j++) somme[cle, j] += $col[noms[j]]
}
END {
    printf "strategie;mode;prix"
    for (j = 1; j <= nc; j++) printf ";%s", noms[j]
    printf "\n"
    for (i = 1; i <= k; i++) {
        printf "%s", ordre[i]
        for (j = 1; j <= nc; j++) printf ";%.2f", somme[ordre[i], j] / nb[ordre[i]]
        printf "\n"
    }
}' resultats/resultats.csv > resultats/moyennes.csv

echo
awk -F';' 'NR == 1 || $3 == "fixed" { printf "%-15s %-8s %-10s %-16s %-12s %s\n", $1, $2, $4, $5, $6, $8 }' resultats/moyennes.csv
