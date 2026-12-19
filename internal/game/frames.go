package game

import (
	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
)

// nextFrame reads out's messages up to and including the next snapshot: what
// a client gets in one WebSocket message (#242). Every tick sends each member
// a snapshot, so a frame is a tick's worth. open is false once out is closed,
// with msgs what was left in it.
func nextFrame(out <-chan *pb.ServerMessage) (msgs []*pb.ServerMessage, open bool) {
	for msg := range out {
		msgs = append(msgs, msg)
		if msg.GetSnapshot() != nil {
			return msgs, true
		}
	}

	return msgs, false
}

// frame is msgs as one message: a lone message as it is, more in a batch.
func frame(msgs []*pb.ServerMessage) *pb.ServerMessage {
	if len(msgs) == 1 {
		return msgs[0]
	}

	return &pb.ServerMessage{Kind: &pb.ServerMessage_Batch{Batch: &pb.Batch{Messages: msgs}}}
}
