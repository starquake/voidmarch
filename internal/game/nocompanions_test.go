package game_test

import (
	"testing"

	"github.com/coder/websocket"
	"google.golang.org/protobuf/encoding/protowire"

	"github.com/starquake/voidmarch/internal/wire"
)

// An old client asking for a companion (#433) stays connected, and the hub
// carries on with its next message.
func TestHandleWS_AnOldSummonIsIgnored(t *testing.T) {
	t.Parallel()

	// Field 5 of ClientMessage was Summon.
	binary := protowire.AppendBytes(protowire.AppendTag(nil, 5, protowire.BytesType), nil)
	for _, tc := range []struct {
		format wire.Format
		typ    websocket.MessageType
		data   []byte
	}{
		{wire.Binary, websocket.MessageBinary, binary},
		{wire.JSON, websocket.MessageText, []byte(`{"summon":{}}`)},
	} {
		t.Run(tc.format.String(), func(t *testing.T) {
			t.Parallel()

			s := newWSServer(t)
			c, _ := joinWS(t, s, "Mo", tc.format)
			if err := c.conn.Write(t.Context(), tc.typ, tc.data); err != nil {
				t.Fatalf("Write() error = %v", err)
			}
			c.send(chooseSquadron(""))
			for range 200 {
				s.tick(1)
				msgs, err := c.frame()
				if err != nil {
					t.Fatalf("frame() error = %v; want the connection kept", err)
				}
				for _, msg := range msgs {
					if msg.GetSquadronJoined() != nil {
						return
					}
				}
			}
			t.Fatal("no squadron joined after an old Summon")
		})
	}
}
