package station

import "github.com/dslaskibert/ia04-projet-sma/types"

// Le prix est recalculé à la fin de chaque tour et s'applique à partir du tour suivant.
// Chaque minute de recharge est payée au prix du moment (voir step dans station.go).

type PricingPolicy string

const (
	// PricingFixed : prix fixe, celui de la config
	PricingFixed PricingPolicy = "fixed"

	// PricingCongestion péage de congestion (Naor)
	PricingCongestion PricingPolicy = "congestion"

	// PricingTatonnement tâtonnement de Walras.
	PricingTatonnement PricingPolicy = "tatonnement"
)

type PricingParams struct {
	Policy          PricingPolicy
	ValueOfTimeHour float64

	AdjustSpeed     float64
	TargetOccupancy float64

	MinPrice types.Price
	MaxPrice types.Price
}

// station démarre au prix de bas et le prix change à la fin de chaque tour selon le modèle
func (s *Station) SetPricing(p PricingParams) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if p.Policy == "" {
		p.Policy = PricingFixed
	}
	s.pricing = p
	s.price = s.basePrice
	s.priceFactor = 1
}

// updatePrice : prix du tour suivant (appelé à la fin du tour now)
func (s *Station) updatePrice(now types.SimTime) {
	if s.grid != nil {
		// avec le réseau, le prix de base suit le prix de gros du tour suivant
		s.basePrice = s.grid.WholesalePrice(now+1) + s.margin
	}
	switch s.pricing.Policy {
	case PricingCongestion:
		s.price = s.clampPrice(s.congestionPrice())
	case PricingTatonnement:
		s.price = s.clampPrice(s.tatonnementPrice())
		if s.basePrice > 0 {
			s.priceFactor = float64(s.price / s.basePrice)
		}
	default:
		// prix fixe : le prix de base (qui suit le prix de gros s'il y a un réseau)
		s.price = s.basePrice
	}
}

// congestionPrice : prix de base + péage de congestion.
func (s *Station) congestionPrice() types.Price {
	totalPower := 0.0
	for _, p := range s.pumps {
		if !p.Broken {
			totalPower += p.PowerKW
		}
	}
	if totalPower == 0 {
		// plus aucune borne ne marche : on garde le dernier péage (le prix de base peut changer avec le réseau)
		return s.basePrice + s.toll
	}
	s.toll = types.Price(s.pricing.ValueOfTimeHour * float64(len(s.queue)) / totalPower)
	return s.basePrice + s.toll
}

// tatonnementPrice : nouveau prix = ancien prix x (1 + vitesse x (charge - occupation visée)),
// avec le réseau c'est le rapport prix / prix de base qui s'ajuste, pour que le prix suive le prix de gros
func (s *Station) tatonnementPrice() types.Price {
	previous := float64(s.basePrice) * s.priceFactor
	working, busy := 0, 0
	for _, p := range s.pumps {
		if !p.Broken {
			working++
			if p.Car != nil {
				busy++
			}
		}
	}
	if working == 0 {
		return types.Price(previous) // plus aucune borne ne marche : on garde le dernier prix
	}
	load := float64(busy+len(s.queue)) / float64(working)
	return types.Price(previous * (1 + s.pricing.AdjustSpeed*(load-s.pricing.TargetOccupancy)))
}

// clampPrice : garde le prix entre le minimum et le maximum (et jamais négatif)
func (s *Station) clampPrice(p types.Price) types.Price {
	if s.pricing.MinPrice > 0 && p < s.pricing.MinPrice {
		p = s.pricing.MinPrice
	}
	if s.pricing.MaxPrice > 0 && p > s.pricing.MaxPrice {
		p = s.pricing.MaxPrice
	}
	if p < 0 {
		p = 0
	}
	return p
}
