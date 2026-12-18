package integration_test

import (
	"path/filepath"
	"testing"

	pb "github.com/starquake/voidmarch/internal/gen/voidmarch/v1"
	"github.com/starquake/voidmarch/internal/players"
	"github.com/starquake/voidmarch/internal/store"
)

func TestPersistence_ARestartKeepsPlayersAndTheFleet(t *testing.T) {
	t.Parallel()

	dbPath := filepath.Join(t.TempDir(), "voidmarch.db")
	baseURL, stop := runServer(t, map[string]string{"DB_PATH": dbPath, "POOL_START": "6"})
	token := registerPlayer(t, baseURL, "Sanne")
	p, before := joinAs(t, baseURL, token)
	_ = p.conn.CloseNow()
	stop()

	// The saved fleet wins over POOL_START, which only fills a fresh database.
	baseURL = startServer(t, map[string]string{"DB_PATH": dbPath, "POOL_START": "2"})
	_, after := joinAs(t, baseURL, token)

	if got, want := after.GetPlayerId(), before.GetPlayerId(); got != want {
		t.Errorf("player id after a restart = %q, want %q", got, want)
	}
	if got, want := after.GetName(), "Sanne"; got != want {
		t.Errorf("name after a restart = %q, want %q", got, want)
	}
	if got, want := after.GetSquadrons().GetHangar(), uint32(6); got != want {
		t.Errorf("hangar after a restart = %d, want %d", got, want)
	}
}

func TestPersistence_ARestartKeepsRespawnCharges(t *testing.T) {
	t.Parallel()

	dbPath := filepath.Join(t.TempDir(), "voidmarch.db")
	env := map[string]string{"DB_PATH": dbPath}
	baseURL, stop := runServer(t, env)
	token := registerPlayer(t, baseURL, "Sanne")
	p, welcome := joinAs(t, baseURL, token)
	_ = p.conn.CloseNow()
	stop()
	saveCharges(t, dbPath, welcome.GetPlayerId(), 2)

	baseURL, stop = runServer(t, env)
	p, welcome = joinAs(t, baseURL, token)
	if got, want := welcome.GetRespawnCharges(), uint32(2); got != want {
		t.Fatalf("respawn charges saved as 2 = %d, want %d", got, want)
	}
	p.send(
		&pb.ClientMessage{
			Kind: &pb.ClientMessage_RespawnBeside{RespawnBeside: &pb.RespawnBeside{}},
		},
	)
	var used *pb.RespawnCharges
	for used == nil {
		used = p.recv().GetRespawnCharges()
	}
	if got, want := used.GetCharges(), uint32(1); got != want {
		t.Errorf("respawn charges after RespawnBeside = %d, want %d", got, want)
	}
	_ = p.conn.CloseNow()
	stop()

	baseURL = startServer(t, env)
	if _, welcome = joinAs(t, baseURL, token); welcome.GetRespawnCharges() != 1 {
		t.Errorf("respawn charges after using one = %d, want 1", welcome.GetRespawnCharges())
	}
}

// saveCharges saves player's respawn charges in the database at path, with
// no server running.
func saveCharges(t *testing.T, path, player string, charges int) {
	t.Helper()

	db, err := store.Open(t.Context(), path)
	if err != nil {
		t.Fatalf("store.Open() error = %v", err)
	}
	defer func() { _ = db.Close() }()
	if err = players.NewStore(db).SaveRespawnCharges(t.Context(), player, charges); err != nil {
		t.Fatalf("SaveRespawnCharges() error = %v", err)
	}
}
