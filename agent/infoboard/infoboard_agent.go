package infoboard

import (
	"context"

	"github.com/dslaskibert/ia04-projet-sma/agent"
	"github.com/dslaskibert/ia04-projet-sma/types"
)

var (
	_ agent.Agent           = (*InfoBoard)(nil)
	_ types.InfoBoardHandle = (*InfoBoard)(nil)
)

func (ib *InfoBoard) Name() string {
	return "infoboard"
}

func (ib *InfoBoard) Type() types.AgentType {
	return types.AgentTypeInfoBoard
}

func (ib *InfoBoard) Inbox() chan<- any {
	return ib.inbox
}

func (ib *InfoBoard) StationInfos() []types.StationInfo {
	ib.mu.RLock()
	defer ib.mu.RUnlock()
	return cloneInfos(ib.published)
}

func (ib *InfoBoard) StationInfo(id types.StationID) (types.StationInfo, bool) {
	ib.mu.RLock()
	defer ib.mu.RUnlock()
	for _, info := range ib.published {
		if info.StationID == id {
			return info, true
		}
	}
	return types.StationInfo{}, false
}

func (ib *InfoBoard) Start(ctx context.Context, tickIn <-chan types.SimTime, doneOut chan<- struct{}) {
	for {
		select {
		case <-ctx.Done():
			return
		case now := <-tickIn:
			ib.Step(now)
			doneOut <- struct{}{}
		}
	}
}
