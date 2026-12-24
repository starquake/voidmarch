package config_test

import (
	"errors"
	"testing"
	"time"

	. "github.com/starquake/voidmarch/internal/config"
)

func TestParse_NoLagByDefault(t *testing.T) {
	t.Parallel()

	cfg, err := Parse(envFunc(map[string]string{"APP_ENV": "development"}))
	if err != nil {
		t.Fatalf("Parse() error = %v", err)
	}

	if got, want := cfg.Lag, time.Duration(0); got != want {
		t.Errorf("cfg.Lag = %v, want %v", got, want)
	}
	if got, want := cfg.LagJitter, time.Duration(0); got != want {
		t.Errorf("cfg.LagJitter = %v, want %v", got, want)
	}
}

func TestParse_Lag(t *testing.T) {
	t.Parallel()

	cfg, err := Parse(envFunc(map[string]string{
		"APP_ENV":       "development",
		"LAG_MS":        "200",
		"LAG_JITTER_MS": "50",
	}))
	if err != nil {
		t.Fatalf("Parse() error = %v", err)
	}

	if got, want := cfg.Lag, 200*time.Millisecond; got != want {
		t.Errorf("cfg.Lag = %v, want %v", got, want)
	}
	if got, want := cfg.LagJitter, 50*time.Millisecond; got != want {
		t.Errorf("cfg.LagJitter = %v, want %v", got, want)
	}
}

func TestParse_LongestLag(t *testing.T) {
	t.Parallel()

	cfg, err := Parse(envFunc(map[string]string{
		"APP_ENV":       "development",
		"LAG_MS":        "2000",
		"LAG_JITTER_MS": "2000",
	}))
	if err != nil {
		t.Fatalf("Parse() error = %v", err)
	}

	if got, want := cfg.Lag, LagMax; got != want {
		t.Errorf("cfg.Lag = %v, want %v", got, want)
	}
	if got, want := cfg.LagJitter, LagMax; got != want {
		t.Errorf("cfg.LagJitter = %v, want %v", got, want)
	}
}

func TestParse_LagErrors(t *testing.T) {
	t.Parallel()

	tests := []struct {
		name string
		env  map[string]string
		want error
	}{
		{
			name: "lag in production",
			env:  map[string]string{"LAG_MS": "200"},
			want: ErrLagNotAllowed,
		},
		{
			name: "lag in explicit production",
			env:  map[string]string{"APP_ENV": "production", "LAG_MS": "200"},
			want: ErrLagNotAllowed,
		},
		{
			name: "lag not a number",
			env:  map[string]string{"APP_ENV": "development", "LAG_MS": "slow"},
			want: ErrInvalidLag,
		},
		{
			name: "lag negative",
			env:  map[string]string{"APP_ENV": "development", "LAG_MS": "-1"},
			want: ErrInvalidLag,
		},
		{
			name: "lag too long",
			env:  map[string]string{"APP_ENV": "development", "LAG_MS": "2001"},
			want: ErrInvalidLag,
		},
		{
			name: "jitter in production",
			env:  map[string]string{"LAG_JITTER_MS": "50"},
			want: ErrLagJitterNotAllowed,
		},
		{
			name: "jitter not a number",
			env:  map[string]string{"APP_ENV": "development", "LAG_JITTER_MS": "some"},
			want: ErrInvalidLagJitter,
		},
		{
			name: "jitter negative",
			env:  map[string]string{"APP_ENV": "development", "LAG_JITTER_MS": "-5"},
			want: ErrInvalidLagJitter,
		},
		{
			name: "jitter just too long",
			env:  map[string]string{"APP_ENV": "development", "LAG_JITTER_MS": "2001"},
			want: ErrInvalidLagJitter,
		},
		{
			name: "jitter too long",
			env:  map[string]string{"APP_ENV": "development", "LAG_JITTER_MS": "99999999999999"},
			want: ErrInvalidLagJitter,
		},
	}

	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			t.Parallel()

			_, err := Parse(envFunc(tc.env))
			if got, want := err, tc.want; !errors.Is(got, want) {
				t.Errorf("Parse() error = %v, want %v", got, want)
			}
		})
	}
}
