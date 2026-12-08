# lance toutes les expériences (depuis la racine du dépôt) :
# powershell -ExecutionPolicy Bypass -File scripts\experiences.ps1
# resultats\resultats.csv : une ligne par simu, resultats\moyennes.csv : moyenne sur les seeds
# nearest ne regarde pas le tableau d'info, ça sert de comparaison "sans info"

param(
    [int[]]$Seeds = @(1, 2, 3, 4, 5),
    [string]$Config = "configs\experience.yaml"
)

New-Item -ItemType Directory -Force -Path resultats | Out-Null
Remove-Item -ErrorAction SilentlyContinue resultats\resultats.csv

go build -o resultats\sim.exe ./cmd/simulation
if ($LASTEXITCODE -ne 0) { exit 1 }

$simus = @()
foreach ($prix in "fixed", "congestion", "tatonnement") {
    $simus += , @("nearest", "perfect", $prix)
    foreach ($strategie in "shortest_queue", "cheapest", "combined") {
        foreach ($mode in "perfect", "delayed", "noisy", "relayed") {
            $simus += , @($strategie, $mode, $prix)
        }
    }
}

$n = 0
foreach ($seed in $Seeds) {
    foreach ($s in $simus) {
        $n++
        Write-Host "$n / $($simus.Count * $Seeds.Count) : $($s[0]) $($s[1]) $($s[2]) seed $seed"
        $options = @("-config", $Config, "-strategie", $s[0], "-mode", $s[1], "-prix", $s[2], "-seed", $seed, "-snapshots=false", "-resultats", "resultats\resultats.csv")
        # files et prix minute par minute pour faire les graphes (premiere seed, prix fixe)
        if ($seed -eq $Seeds[0] -and $s[2] -eq "fixed" -and $s[0] -ne "cheapest" -and $s[0] -ne "combined") {
            $options += @("-series", "resultats\series_$($s[0])_$($s[1]).csv")
        }
        & .\resultats\sim.exe @options > $null
        if ($LASTEXITCODE -ne 0) { Write-Host "erreur sur cette simu"; exit 1 }
    }
}

# moyennes sur les seeds
$colonnes = "recharges", "attente_moy_min", "en_file_fin", "file_max", "ecart_files_moy", "part_station_max", "occupation_moy", "pic_puissance_kw", "revenus_euros"
$moyennes = Import-Csv resultats\resultats.csv | Group-Object strategie, mode, prix | ForEach-Object {
    $ligne = [pscustomobject]@{ strategie = $_.Group[0].strategie; mode = $_.Group[0].mode; prix = $_.Group[0].prix }
    foreach ($c in $colonnes) {
        $moy = ($_.Group | ForEach-Object { [double]$_.$c } | Measure-Object -Average).Average
        $ligne | Add-Member -NotePropertyName $c -NotePropertyValue ([math]::Round($moy, 2))
    }
    $ligne
}
$moyennes | Export-Csv resultats\moyennes.csv -NoTypeInformation -Delimiter ";" -Encoding UTF8
$moyennes | Where-Object { $_.prix -eq "fixed" } | Format-Table strategie, mode, recharges, attente_moy_min, en_file_fin, ecart_files_moy
