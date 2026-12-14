package main

import (
	"flag"
	"log"
	"net/http"
	"os"

	"github.com/dslaskibert/ia04-projet-sma/backend"
)

func main() {
	adresse := flag.String("adresse", ":8080", "adresse d'écoute HTTP")
	logsMoteur := flag.Bool("logs-moteur", false, "afficher les traces détaillées du moteur")
	flag.Parse()
	if !*logsMoteur {
		sortie, err := os.OpenFile(os.DevNull, os.O_WRONLY, 0)
		if err != nil {
			log.Fatal(err)
		}
		defer sortie.Close()
		os.Stdout = sortie
	}
	serveur := backend.NouveauServeur()
	log.Printf("Backend HTTP disponible sur %s", *adresse)
	log.Fatal(http.ListenAndServe(*adresse, serveur.Handler()))
}
