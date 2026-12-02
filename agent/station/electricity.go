package station

import (
	"github.com/dslaskibert/ia04-projet-sma/agent/powergrid"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

// Lien avec le réseau électrique (agent/powergrid) :
// au début du tour la station demande sa part de puissance, à la fin elle déclare ce qu'elle a consommé.
// Avec un réseau, prix de base = prix de gros + marge.

// SetGrid branche la station sur le réseau, margin en €/kWh
func (s *Station) SetGrid(g *powergrid.Grid, margin types.Price) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.grid = g
	s.margin = margin
	if g != nil {
		s.basePrice = g.WholesalePrice(1) + margin
	}
	s.price = s.basePrice
	s.priceFactor = 1
}

// startTurn : début du tour, la station demande au réseau sa part de puissance
func (s *Station) startTurn(now types.SimTime) {
	s.tick = now
	s.powerRatio = 1
	if s.grid != nil {
		s.powerRatio = s.grid.PowerRatio(now)
	}
}

// reportToGrid : fin du tour, la station déclare sa consommation au réseau
func (s *Station) reportToGrid(now types.SimTime, requestedKW, usedKW float64) {
	if s.grid == nil {
		return
	}
	nextKW := 0.0 // les bornes occupées maintenant chargeront au tour suivant
	for _, p := range s.pumps {
		if !p.Broken && p.Car != nil {
			nextKW += p.PowerKW
		}
	}
	s.grid.Report(now, s.id, powergrid.Report{
		RequestedKW:  requestedKW,
		UsedKW:       usedKW,
		NextDemandKW: nextKW,
	})
}
