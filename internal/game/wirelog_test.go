package game_test

import (
	"strings"
	"testing"

	"github.com/starquake/voidmarch/internal/wire"
)

func TestHandleWS_TheWireLogLeavesOutThePlayersToken(t *testing.T) {
	t.Parallel()

	for _, format := range []wire.Format{wire.Binary, wire.JSON} {
		t.Run(format.String(), func(t *testing.T) {
			t.Parallel()

			s := newWSServer(t)
			token := s.register(t, "Sanne")
			c := dialWS(t, s.url, format)
			c.send(hello(token))
			// The hub still gets the token itself: the log has a copy.
			if c.must().GetWelcome() == nil {
				t.Fatal("the first message is not a welcome")
			}

			logs := s.logs.String()
			if strings.Contains(logs, token) {
				t.Errorf("the wire log holds the player's token:\n%s", logs)
			}
			if got, want := logs, "hello"; !strings.Contains(got, want) {
				t.Errorf("the wire log should contain %q, the hello itself", want)
			}
		})
	}
}
