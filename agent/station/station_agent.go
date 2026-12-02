package station

import (
	"context"
	"fmt"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

var _ agent.Agent = (*Station)(nil)
var _ types.StationInfoProvider = (*Station)(nil)

func (s *Station) Name() string {
	return fmt.Sprintf("station-%d", s.id)
}

func (s *Station) Type() types.AgentType {
	return types.AgentTypeStation
}

func (s *Station) Start(ctx context.Context, tickIn <-chan types.SimTime, doneOut chan<- struct{}) {
	for {
		select {
		case <-ctx.Done(): // la simulation est finie on stop
			return
		case now := <-tickIn: // un nouveau tour commence
			s.mu.Lock()
			s.startTurn(now)
			s.receiveMessages(now)
			finished := s.step(now)
			free, queued, price, ratio := s.freePumps(), len(s.queue), s.price, s.powerRatio
			s.mu.Unlock()

			for _, d := range finished {
				fmt.Printf("[%s] tour %d : voiture %d rechargée (%.1f kWh, %.2f €)\n",
					s.Name(), now, d.CarID, d.EnergyGiven, float64(d.Cost))
			}
			reseau := ""
			if ratio < 1 {
				reseau = fmt.Sprintf(", réseau saturé : bornes à %.0f %%", ratio*100)
			}
			fmt.Printf("[%s] tour %d : %d/%d bornes libres, %d en file, prix %.2f €/kWh%s\n",
				s.Name(), now, free, len(s.pumps), queued, float64(price), reseau)
			doneOut <- struct{}{} // "j'ai fini mon tour"
		}
	}
}
func (s *Station) StationInfo() types.StationInfo {
	snap := s.Snapshot()
	return types.StationInfo{
		StationID:   snap.ID,
		NodeID:      snap.Node,
		Price:       snap.Price,
		QueueLength: snap.QueueLength,
		FreePumps:   snap.FreePumps,
		NbPumps:     snap.NbPumps,
		Available:   snap.Status == StationOperational,
		Timestamp:   snap.Tick,
	}
}
