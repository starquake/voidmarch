package wire_test

import (
	"testing"

	"google.golang.org/protobuf/encoding/protowire"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	. "github.com/starquake/voidmarch/internal/wire"
)

// An old client's companion messages read as empty ones, which the hub
// ignores, in both formats (#433).
func TestFormat_OldCompanionMessagesDecodeEmpty(t *testing.T) {
	t.Parallel()

	// Fields 5, 7 and 15 were Summon, Dismiss and RespawnHome.
	binary := func(field protowire.Number, body []byte) []byte {
		data := protowire.AppendTag(nil, field, protowire.BytesType)

		return protowire.AppendBytes(data, body)
	}
	dismiss := protowire.AppendVarint(protowire.AppendTag(nil, 1, protowire.VarintType), 2)
	for _, tc := range []struct {
		name   string
		format Format
		data   []byte
	}{
		{"summon", Binary, binary(5, nil)},
		{"dismiss", Binary, binary(7, dismiss)},
		{"respawn home", Binary, binary(15, nil)},
		{"summon", JSON, []byte(`{"summon":{}}`)},
		{"dismiss", JSON, []byte(`{"dismiss":{"companion":2}}`)},
		{"respawn home", JSON, []byte(`{"respawnHome":{}}`)},
	} {
		t.Run(tc.format.String()+" "+tc.name, func(t *testing.T) {
			t.Parallel()

			var msg pb.ClientMessage
			if err := tc.format.Unmarshal(tc.data, &msg); err != nil {
				t.Fatalf("Unmarshal() error = %v", err)
			}
			if got := msg.GetKind(); got != nil {
				t.Errorf("an old %s's kind = %v, want none, so the hub ignores it", tc.name, got)
			}
		})
	}
}
