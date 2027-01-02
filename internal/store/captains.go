package store

import (
	"context"
	"database/sql"
	"fmt"

	queries "github.com/starquake/voidmarch/internal/db"
	"github.com/starquake/voidmarch/internal/game/captains"
)

// Captains returns what is saved about the bosses' captains (#417), none
// before the first season with them.
func Captains(ctx context.Context, conn *sql.DB) ([]captains.Record, error) {
	rows, err := queries.New(conn).Captains(ctx)
	if err != nil {
		return nil, fmt.Errorf("error reading the captains: %w", err)
	}
	out := make([]captains.Record, 0, len(rows))
	for _, row := range rows {
		out = append(out, captains.Record{
			ID:      captains.ID(row.ID),
			Post:    captains.Post(row.Post),
			HadTurn: row.HadTurn != 0,
			Downs:   int(row.Downs),
		})
	}

	return out, nil
}

// SaveCaptains saves records, all or none of them.
func SaveCaptains(ctx context.Context, conn *sql.DB, records []captains.Record) error {
	tx, err := conn.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("error starting to save the captains: %w", err)
	}
	defer func() { _ = tx.Rollback() }()

	q := queries.New(conn).WithTx(tx)
	for _, r := range records {
		params := queries.SaveCaptainParams{
			ID:    int64(r.ID),
			Post:  string(r.Post),
			Downs: int64(r.Downs),
		}
		if r.HadTurn {
			params.HadTurn = 1
		}
		if err = q.SaveCaptain(ctx, params); err != nil {
			return fmt.Errorf("error saving captain %d: %w", r.ID, err)
		}
	}
	if err = tx.Commit(); err != nil {
		return fmt.Errorf("error committing the captains: %w", err)
	}

	return nil
}
